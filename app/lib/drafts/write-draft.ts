import { writeMessage } from "@/lib/ai";
import { loadOfferable } from "@/lib/find-buyers/load";
import { withAi } from "@/lib/find-buyers/problems";
import type { JobHandler } from "@/lib/jobs/types";
import { buyerTimeZone, nextSendingTime } from "@/lib/sending-hours";

type LeadToWrite = { company_id: string; contact_id: string; product_id: string };

/** Writes one first message as a draft. It never approves anything and never touches a message that exists. */
export const writeDraftJob: JobHandler<"write_draft"> = async (job, { db }) => {
  const workspaceId = job.workspace_id;
  const allowed = await db.rpc("leads_to_write", { p_workspace: workspaceId, p_company: job.payload.company_id });
  if (allowed.error) throw new Error("Could not check who may get a message.");
  const [lead] = allowed.data as LeadToWrite[];
  if (!lead) return;

  const [company, contact, workspace, [product]] = await Promise.all([
    db
      .from("companies")
      .select("name, country, city, buyer_type, what_they_sell")
      .eq("workspace_id", workspaceId)
      .eq("id", lead.company_id)
      .single<{ name: string; country: string | null; city: string | null; buyer_type: string | null; what_they_sell: string }>(),
    db.from("contacts").select("full_name").eq("workspace_id", workspaceId).eq("id", lead.contact_id).single<{ full_name: string | null }>(),
    db.from("workspaces").select("sender_name").eq("id", workspaceId).single<{ sender_name: string }>(),
    loadOfferable(db, workspaceId, lead.product_id),
  ]);
  if (company.error || contact.error || workspace.error) throw new Error("Could not load the lead.");
  if (!product) return;

  const { name, ...facts } = company.data;
  const draft = await withAi(() =>
    writeMessage({
      company: { company_name: name, ...facts },
      contactName: contact.data.full_name,
      product,
      step: 1,
      senderName: workspace.data.sender_name,
    }),
  );
  const saved = await db.rpc("save_first_draft", {
    p_workspace: workspaceId,
    p_company: lead.company_id,
    p_contact: lead.contact_id,
    p_product: lead.product_id,
    p_subject: draft.subject,
    p_body: draft.body,
    p_send_after: nextSendingTime(new Date(), buyerTimeZone(company.data)).toISOString(),
  });
  if (saved.error) throw new Error("Could not save the draft.");
  if (saved.data) {
    await db.from("activity").insert({ workspace_id: workspaceId, company_id: lead.company_id, action: "First message written", detail: "It waits for your check in Messages." });
  }
};
