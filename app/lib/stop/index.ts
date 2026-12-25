import "server-only";
import { logActivity } from "@/lib/activity";
import { readStopToken, type StopTarget } from "@/lib/stop-link";
import { createAdminClient } from "@/lib/supabase/admin";

export type StopState = "open" | "stopped" | "gone" | "refused";

type Admin = ReturnType<typeof createAdminClient>;
type Contact = {
  id: string;
  company_id: string;
  email: string | null;
  past_values: string[];
  companies: { status: string };
};

const emailShape = /^[^@\s/]+@[^@\s/]+$/;

function must<Data>({ data, error }: { data: Data; error: { message: string } | null }): Data {
  if (error) throw new Error(`The stop link could not use the database: ${error.message}`);
  return data;
}

async function findContact(admin: Admin, { kind, id, workspaceId }: StopTarget): Promise<Contact | null> {
  let contactId = id;
  if (kind === "message") {
    const message = must(
      await admin.from("messages").select("contact_id").eq("id", id).eq("workspace_id", workspaceId).maybeSingle<{ contact_id: string }>(),
    );
    if (!message) return null;
    contactId = message.contact_id;
  }
  return must(
    await admin
      .from("contacts")
      .select("id, company_id, email, past_values, companies!contacts_same_ws(status)")
      .eq("id", contactId)
      .eq("workspace_id", workspaceId)
      .maybeSingle<Contact>(),
  );
}

// An older address counts too, because the email may have gone there.
function addressesOf({ email, past_values }: Contact): string[] {
  const all = [email, ...past_values].filter((value): value is string => value !== null && emailShape.test(value));
  return [...new Set(all.map((value) => value.toLowerCase()))];
}

// Only reads. Opening the page must never stop anyone.
export async function readStop(token: string): Promise<StopState> {
  const target = readStopToken(token);
  if (!target) return "refused";
  const admin = createAdminClient();
  const contact = await findContact(admin, target);
  if (!contact) return "gone";
  if (contact.companies.status !== "stopped") return "open";
  const addresses = addressesOf(contact);
  if (addresses.length === 0) return "stopped";
  const blocked = must(await admin.from("suppressions").select("email").eq("workspace_id", target.workspaceId).in("email", addresses));
  return blocked!.length === addresses.length ? "stopped" : "open";
}

export async function stop(token: string): Promise<Exclude<StopState, "open">> {
  const target = readStopToken(token);
  if (!target) return "refused";
  const { workspaceId } = target;
  const admin = createAdminClient();
  const contact = await findContact(admin, target);
  if (!contact) return "gone";

  const addresses = addressesOf(contact);
  const added = addresses.length
    ? must(
        await admin
          .from("suppressions")
          .upsert(
            addresses.map((email) => ({ workspace_id: workspaceId, email, reason: "pressed the stop link" })),
            { onConflict: "workspace_id,email", ignoreDuplicates: true },
          )
          .select("email"),
      )!
    : [];
  // Also needed when there is no address, or when it was already blocked for another reason.
  const changed = must(
    await admin
      .from("companies")
      .update({ status: "stopped" })
      .eq("id", contact.company_id)
      .eq("workspace_id", workspaceId)
      .neq("status", "stopped")
      .select("id"),
  )!;

  if (added.length > 0 || changed.length > 0) {
    try {
      await logActivity({ workspaceId, companyId: contact.company_id, action: "Pressed the stop link", detail: "We will not write to them again." });
    } catch {
      console.error("The stop was saved, but its history entry was not.");
    }
  }
  return "stopped";
}
