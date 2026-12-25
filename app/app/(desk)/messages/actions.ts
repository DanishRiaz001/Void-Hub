"use server";

import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { checkDraft, type CheckResult } from "@/lib/drafts/check-draft";
import { writeDraftJob } from "@/lib/drafts/write-draft";
import { JobProblem } from "@/lib/jobs/types";
import { answerIdFor } from "@/lib/mail/answers";
import { replySubject } from "@/lib/mail/records";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getMessage, getOpenAnswer, getReply, isStopped, mayWriteFirst, type Desk, type MessageRow,
} from "@/lib/messages/load";
import { alreadyLeft, changed, notFound, plainError, reload, tryAgain } from "@/lib/messages/problems";
import {
  cleanWords, labelName, maxBody, maxSubject, placeholdersIn, placeholderText, replyLabels, stepName, type MessageStatus,
} from "@/lib/messages/words";
import { rewriteWords, writeAnswerWords } from "@/lib/messages/write";
import { requireWorkspace } from "@/lib/workspace";

export type ActionResult = { ok: boolean; text: string };

const id = z.uuid();
const seen = z.object({ id, seen: z.string().regex(/^[0-9a-f]{64}$/) });
const edit = seen
  .extend({ subject: z.string().max(5000), body: z.string().max(100_000) })
  .transform(({ subject, body, ...rest }) => ({ ...rest, words: cleanWords({ subject, body }) }));

const refuse = (text: string): ActionResult => ({ ok: false, text });
const done = (text: string): ActionResult => ({ ok: true, text });
const editable: MessageStatus[] = ["draft", "approved"];

async function record(desk: Desk, companyId: string, action: string, detail: string) {
  try {
    await logActivity({ workspaceId: desk.workspace.id, companyId, action, detail });
  } catch (error) {
    console.error(error);
  }
}

const recordMessage = (desk: Desk, message: MessageRow, action: string) =>
  record(desk, message.contact.company.id, action, stepName(message.kind, message.step));

type Change = { from: MessageStatus[]; seen?: string; values: Record<string, unknown> };

// The change happens only if the message is still what the person saw, checked in the same database step.
async function change(desk: Desk, messageId: string, { from, seen, values }: Change): Promise<ActionResult | null> {
  let query = desk.supabase.from("messages").update(values).eq("workspace_id", desk.workspace.id).eq("id", messageId).in("status", from);
  if (seen) query = query.eq("text_hash", seen);
  const { data, error } = await query.select("id");
  if (error) {
    const text = plainError(error.message);
    if (text === tryAgain) console.error("Could not change a message.", error.code);
    return refuse(text);
  }
  if (data.length > 0) return null;
  const now = await getMessage(desk, messageId);
  if (!now) return refuse(notFound);
  if (seen && now.text_hash !== seen) return refuse(changed);
  if (["sending", "sent", "needs_check"].includes(now.status)) return refuse(alreadyLeft);
  return refuse("This message changed since you opened it. Look at it again.");
}

async function open(input: unknown) {
  const desk = await requireWorkspace();
  const parsed = seen.safeParse(input);
  return { desk, parsed, message: parsed.success ? await getMessage(desk, parsed.data.id) : null };
}

export async function saveWords(input: z.input<typeof edit>): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = edit.safeParse(input);
  if (!parsed.success) return refuse(reload);
  const { words } = parsed.data;
  if (!words.subject || !words.body) return refuse("Write a subject and a message first.");
  if (words.subject.length > maxSubject) return refuse(`The subject is too long. Use ${maxSubject} letters or fewer.`);
  if (words.body.length > maxBody) return refuse(`The message is too long. Use ${maxBody} letters or fewer.`);
  const message = await getMessage(desk, parsed.data.id);
  if (!message) return refuse(notFound);
  const problem = await change(desk, message.id, {
    from: editable, seen: parsed.data.seen, values: { ...words, status: "draft" },
  });
  if (problem) return problem;
  const wasApproved = message.status === "approved";
  await recordMessage(desk, message, wasApproved ? "Message changed, approval removed" : "Message changed");
  return done(wasApproved ? "Saved. The words changed, so please approve them again." : "Saved.");
}

export async function approve(input: z.input<typeof seen>): Promise<ActionResult> {
  const { desk, parsed, message } = await open(input);
  if (!parsed.success) return refuse(reload);
  if (!message) return refuse(notFound);
  if (message.text_hash !== parsed.data.seen) return refuse(changed);
  if (message.status === "approved") return done("This message is already approved.");
  const missing = placeholdersIn(message);
  if (missing.length) return refuse(placeholderText(missing));
  const problem = await change(desk, message.id, {
    from: ["draft"], seen: parsed.data.seen, values: { status: "approved", approved_by: desk.user.id },
  });
  if (problem) return problem;
  await recordMessage(desk, message, "Message approved");
  return done("Approved.");
}

export async function takeBack(input: z.input<typeof seen>): Promise<ActionResult> {
  const { desk, parsed, message } = await open(input);
  if (!parsed.success) return refuse(reload);
  if (!message) return refuse(notFound);
  const problem = await change(desk, message.id, { from: ["approved", "failed"], values: { status: "draft", error: null } });
  if (problem) return problem;
  await recordMessage(desk, message, "Message put back to draft");
  return done("This is a draft again. Nothing is sent until you approve it.");
}

export async function skip(input: z.input<typeof seen>): Promise<ActionResult> {
  const { desk, parsed, message } = await open(input);
  if (!parsed.success) return refuse(reload);
  if (!message) return refuse(notFound);
  const problem = await change(desk, message.id, { from: editable, values: { status: "cancelled" } });
  if (problem) return problem;
  await recordMessage(desk, message, "Message skipped");
  return done("Skipped. This message will not be sent.");
}

export async function rewrite(input: z.input<typeof seen>): Promise<ActionResult> {
  const { desk, parsed, message } = await open(input);
  if (!parsed.success) return refuse(reload);
  if (!message) return refuse(notFound);
  if (message.text_hash !== parsed.data.seen) return refuse(changed);
  if (!editable.includes(message.status)) return refuse(alreadyLeft);

  // The approval goes first, so the old words cannot leave while AI is writing.
  if (message.status === "approved") {
    const problem = await change(desk, message.id, { from: ["approved"], seen: parsed.data.seen, values: { status: "draft" } });
    if (problem) return problem;
  }
  const written = await rewriteWords(desk, message);
  if ("problem" in written) return refuse(`${written.problem} The words did not change.`);
  const problem = await change(desk, message.id, {
    from: ["draft"], seen: parsed.data.seen,
    // An answer or a follow-up stays in the same conversation, so it keeps its subject.
    values: {
      ...cleanWords({ ...written.words, ...(message.kind === "reply" || message.step > 1 ? { subject: message.subject } : {}) }),
      product_id: written.productId,
    },
  });
  if (problem) return problem;
  await recordMessage(desk, message, "Message rewritten with AI");
  return done("AI wrote a new version. Read it, then approve.");
}

const checkAnswers: Record<CheckResult, ActionResult> = {
  checked: done("Checked. The score is shown above the message."),
  improved: done("Checked. The score is shown above the message."),
  already_checked: done("These words are already checked."),
  not_a_draft: refuse("Only a first message or follow-up that waits for you can be checked."),
  no_product: refuse("Choose a product for this lead first. Without it the message cannot be checked."),
  changed: refuse(changed),
};

// The owner is reading these words, so this only scores them. It never rewrites and never approves.
export async function checkAgain(input: z.input<typeof seen>): Promise<ActionResult> {
  const { desk, parsed, message } = await open(input);
  if (!parsed.success) return refuse(reload);
  if (!message) return refuse(notFound);
  if (message.text_hash !== parsed.data.seen) return refuse(changed);
  try {
    return checkAnswers[await checkDraft(createAdminClient(), desk.workspace.id, message.id, { mayImprove: false })];
  } catch (error) {
    if (!(error instanceof JobProblem)) console.error("Could not check a message.");
    return refuse("The check did not work right now. Wait a minute and try again. You can still approve the message yourself.");
  }
}

export async function answerSentCheck(input: { id: string; wasSent: boolean }): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = z.object({ id, wasSent: z.boolean() }).safeParse(input);
  if (!parsed.success) return refuse(reload);
  const message = await getMessage(desk, parsed.data.id);
  if (!message) return refuse(notFound);
  const { wasSent } = parsed.data;
  const { error } = await desk.supabase.rpc("confirm_uncertain_send", {
    p_workspace: desk.workspace.id,
    p_message: message.id,
    p_sent: wasSent,
  });
  if (error) return error.code === "P0002" ? refuse(reload) : refuse(plainError(error.message));
  await recordMessage(desk, message, wasSent ? "You confirmed the message was sent" : "You confirmed the message was not sent");
  return done(wasSent ? "Saved as sent." : "Saved as not sent. You can put it back to draft.");
}

export async function setHandled(input: { id: string; handled: boolean }): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = z.object({ id, handled: z.boolean() }).safeParse(input);
  if (!parsed.success) return refuse(reload);
  const reply = await getReply(desk, parsed.data.id);
  if (!reply) return refuse("This reply was not found.");
  const { error } = await desk.supabase
    .from("replies")
    .update({ handled_at: parsed.data.handled ? new Date().toISOString() : null })
    .eq("workspace_id", desk.workspace.id)
    .eq("id", reply.id);
  if (error) return refuse(tryAgain);
  await record(desk, reply.contact.company.id, parsed.data.handled ? "Reply handled" : "Reply opened again", labelName(reply.label));
  return done(parsed.data.handled ? "Marked as handled." : "This reply is open again.");
}

export async function changeLabel(input: { id: string; label: string }): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = z.object({ id, label: z.enum(replyLabels) }).safeParse(input);
  if (!parsed.success) return refuse(reload);
  const { label } = parsed.data;
  const reply = await getReply(desk, parsed.data.id);
  if (!reply) return refuse("This reply was not found.");
  const forGood = "A stop is for good. It cannot be changed.";
  if (reply.label === "stop") return label === "stop" ? done("This is already a stop.") : refuse(forGood);
  if (reply.label === label) return done("The label is the same.");
  const { data, error } = await desk.supabase
    .from("replies")
    .update({ label })
    .eq("workspace_id", desk.workspace.id)
    .eq("id", reply.id)
    .or("label.is.null,label.neq.stop")
    .select("id");
  if (error) return refuse(tryAgain);
  if (data.length === 0) return refuse(forGood);
  await record(desk, reply.contact.company.id, "Reply label changed", `From ${labelName(reply.label)} to ${labelName(label)}`);
  return done(label === "stop" ? "Saved. We will never write to this buyer again." : `The label is now ${labelName(label)}.`);
}

export async function writeAnswer(input: { id: string }): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return refuse(reload);
  const reply = await getReply(desk, parsed.data.id);
  if (!reply) return refuse("This reply was not found.");
  const { contact } = reply;
  if (await isStopped(desk, contact)) return refuse("This buyer is on the do-not-contact list, so no answer is written.");
  if (await getOpenAnswer(desk, contact.id)) return done("There is already an answer.");

  const { supabase, workspace } = desk;
  const { data: last, error: lastError } = await supabase
    .from("messages")
    .select("product_id, subject")
    .eq("workspace_id", workspace.id)
    .eq("contact_id", contact.id)
    .eq("status", "sent")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ product_id: string | null; subject: string }>();
  if (lastError) return refuse(tryAgain);
  const written = await writeAnswerWords(desk, contact, last?.product_id ?? null);
  if ("problem" in written) return refuse(written.problem);
  const answer = {
    workspace_id: workspace.id,
    contact_id: contact.id,
    product_id: written.productId,
    kind: "reply",
    ...cleanWords({ ...written.words, subject: replySubject(last?.subject ?? written.words.subject) }),
  };
  // The inbox reader uses the same id, so the two can never write two answers at once.
  let { error } = await supabase.from("messages").insert({ ...answer, id: answerIdFor(reply.id) });
  if (error?.code === "23505") {
    if (await getOpenAnswer(desk, contact.id)) return done("There is already an answer.");
    ({ error } = await supabase.from("messages").insert(answer));
  }
  if (error) return refuse(plainError(error.message));
  await record(desk, contact.company.id, "Answer written with AI", "It waits for your approval");
  return done("AI wrote an answer. Read it, then approve.");
}

export async function writeFirstMessage(input: { companyId: string }): Promise<ActionResult> {
  const desk = await requireWorkspace();
  const parsed = z.object({ companyId: id }).safeParse(input);
  if (!parsed.success) return refuse(reload);
  const { companyId } = parsed.data;
  if (!(await mayWriteFirst(desk, companyId))) return refuse("The rules for a first message do not allow this lead right now.");
  try {
    await writeDraftJob(
      { id: 0, workspace_id: desk.workspace.id, type: "write_draft", payload: { company_id: companyId }, dedupe_key: "", attempts: 1, claim_id: "" },
      { db: createAdminClient(), signal: AbortSignal.timeout(60_000), lastTry: true },
    );
  } catch (error) {
    if (error instanceof JobProblem) return refuse(error.message);
    console.error("Could not write a first message.");
    return refuse(tryAgain);
  }
  return done("AI wrote a first message. Read it, then approve.");
}

export async function stopAllSending(): Promise<ActionResult> {
  const { supabase, workspace } = await requireWorkspace();
  const { data, error } = await supabase.from("workspaces").update({ send_mode: "off" }).eq("id", workspace.id).select("id");
  if (error || data.length === 0) return refuse("Sending was not stopped. Try again now.");
  try {
    await logActivity({ workspaceId: workspace.id, action: "All sending stopped", detail: "From the Messages screen" });
  } catch (failure) {
    console.error(failure);
  }
  return done("All sending is stopped.");
}
