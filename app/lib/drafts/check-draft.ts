import "server-only";
import { createHash } from "node:crypto";
import { AiError, writeMessage, type AiProvider, type ProductRecord } from "@/lib/ai";
import type { MessageStep } from "@/lib/ai/write-message";
import { withAi } from "@/lib/find-buyers/problems";
import { JobInterrupted, type AdminClient, type JobHandler } from "@/lib/jobs/types";
import { loadProduct, note } from "@/lib/mail/records";
import { cleanWords, stepName } from "@/lib/messages/words";
import type { Words } from "./rules";
import { goodScore, scoreDraft, type DraftScore } from "./score";

type Draft = Words & {
  id: string;
  kind: "outreach" | "reply";
  step: MessageStep;
  status: string;
  text_hash: string;
  check_hash: string | null;
  check_improved: boolean;
  touched_by_person: boolean;
  product_id: string | null;
  contact: {
    full_name: string | null;
    company: {
      id: string; name: string; country: string | null; city: string | null; buyer_type: string | null;
      what_they_sell: string | null; offer_product_id: string | null;
    };
  };
};

export type CheckResult = "checked" | "improved" | "already_checked" | "not_a_draft" | "no_product" | "changed";
type Options = { mayImprove: boolean; ai?: AiProvider; signal?: AbortSignal };

const columns = `id, kind, step, status, subject, body, text_hash, check_hash, check_improved, touched_by_person, product_id,
  contact:contacts!messages_contact_id_fkey!inner(full_name,
    company:companies!contacts_company_id_fkey!inner(id, name, country, city, buyer_type, what_they_sell, offer_product_id))`;

/** Tips with a value in brackets are for the owner. AI may not fill these in. */
export const guidanceFrom = (tips: string[]) => tips.filter((tip) => !tip.includes("["));

/** Scores one draft. It never approves, and it saves only while the words are still the ones it read. */
export async function checkDraft(db: AdminClient, workspaceId: string, messageId: string, options: Options): Promise<CheckResult> {
  const [found, workspace] = await Promise.all([
    db.from("messages").select(columns).eq("workspace_id", workspaceId).eq("id", messageId).maybeSingle<Draft>(),
    db.from("workspaces").select("sender_name").eq("id", workspaceId).single<{ sender_name: string | null }>(),
  ]);
  if (found.error || workspace.error) throw new Error("Could not load the message to check.");
  const draft = found.data;
  if (!draft || draft.kind !== "outreach" || draft.status !== "draft") return "not_a_draft";
  if (draft.check_hash === draft.text_hash) return "already_checked";

  const { company, full_name } = draft.contact;
  const product = await loadProduct(db, workspaceId, draft.product_id ?? company.offer_product_id);
  if (!product) return "no_product";
  const senderName = workspace.data.sender_name?.trim() ?? "";
  const score = ({ subject, body }: Words) =>
    withAi(() =>
      scoreDraft(
        {
          subject, body, step: draft.step, product, senderName, buyerType: company.buyer_type,
          buyer: { company: company.name, person: full_name, whatTheySell: company.what_they_sell },
        },
        options.ai,
      ),
    );

  const first = await score(draft);
  if (options.signal?.aborted) throw new JobInterrupted();
  const mayImprove = options.mayImprove && !draft.touched_by_person && !draft.check_improved && first.wording < goodScore;
  const better = mayImprove ? await writeBetter(draft, product, senderName, first, score, options.ai) : null;
  if (options.signal?.aborted) throw new JobInterrupted();
  if (better && (await save(db, workspaceId, draft, better.score, better.words))) {
    await note(workspaceId, company.id, "Message improved once by the email checker", stepName(draft.kind, draft.step));
    return "improved";
  }
  return (await save(db, workspaceId, draft, first)) ? "checked" : "changed";
}

/** Writes the message once more with the tips. Null when that does not help, and then the first version stays. */
async function writeBetter(
  draft: Draft, product: ProductRecord, senderName: string, first: DraftScore, score: (words: Words) => Promise<DraftScore>, ai?: AiProvider,
): Promise<{ words: Words; score: DraftScore } | null> {
  const { name, country, city, buyer_type, what_they_sell } = draft.contact.company;
  try {
    const written = await writeMessage(
      {
        company: { company_name: name, country, city, buyer_type, what_they_sell },
        contactName: draft.contact.full_name, product, step: draft.step, senderName, guidance: guidanceFrom(first.tips),
      },
      ai,
    );
    // A follow-up stays in the same conversation, so it keeps its subject.
    const words = cleanWords({ body: written.body, subject: draft.step > 1 ? draft.subject : written.subject });
    const second = await score(words);
    return second.wording > first.wording && second.score >= first.score ? { words, score: second } : null;
  } catch (error) {
    // The first check is good without a second version. withAi turns AI trouble into a JobProblem.
    if (error instanceof AiError || (error instanceof Error && error.name === "JobProblem")) return null;
    throw error;
  }
}

/** The same fingerprint as message_hash in the database. */
const hashOf = ({ subject, body }: Words) => createHash("sha256").update(`${subject}\n${body}`, "utf8").digest("hex");

async function save(db: AdminClient, workspaceId: string, draft: Draft, { score, tips }: DraftScore, words?: Words): Promise<boolean> {
  const values = { check_score: score, check_tips: tips, checked_at: new Date().toISOString() };
  let change = db
    .from("messages")
    .update(words ? { ...values, ...words, check_hash: hashOf(words), check_improved: true } : { ...values, check_hash: draft.text_hash })
    .eq("workspace_id", workspaceId)
    .eq("id", draft.id)
    .eq("status", "draft")
    .eq("text_hash", draft.text_hash);
  if (words) change = change.eq("touched_by_person", false);
  const { data, error } = await change.select("id");
  if (error) throw new Error("Could not save the check of a message.");
  return data.length > 0;
}

export const checkDraftJob: JobHandler<"check_draft"> = async (job, { db, signal }) => {
  await checkDraft(db, job.workspace_id, job.payload.message_id, { mayImprove: true, signal });
};
