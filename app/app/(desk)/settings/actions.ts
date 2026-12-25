"use server";

import { refresh } from "next/cache";
import { logActivity } from "@/lib/activity";
import { sendTestEmail } from "@/lib/mail/mailbox";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireWorkspace } from "@/lib/workspace";
import { listBlocked, type BlockedList } from "@/lib/workspace-settings/blocked";
import {
  blockForm,
  limitForm,
  modeForm,
  readForm,
  searchForm,
  senderForm,
  type FormState,
} from "@/lib/workspace-settings/forms";
import { liveProblems } from "@/lib/workspace-settings/live";
import { hasTestInbox, mailboxIsConnected, practiceIsOn, stopLinkIsReady } from "@/lib/workspace-settings/services";

type Desk = Awaited<ReturnType<typeof requireWorkspace>>;

const notSaved = "This was not saved. Wait a minute and try again.";
const noHistory = "It is saved, but the history could not be written.";

async function record({ workspace }: Desk, action: string, detail?: string): Promise<boolean> {
  try {
    await logActivity({ workspaceId: workspace.id, action, detail });
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

async function change({ supabase, workspace }: Desk, values: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await supabase.from("workspaces").update(values).eq("id", workspace.id).select("id");
  if (error) console.error("Could not save the settings.", error.code);
  return !error && data.length === 1;
}

export async function saveSender(_previous: FormState, form: FormData): Promise<FormState> {
  const desk = await requireWorkspace();
  const read = readForm(senderForm, form);
  if (!read.ok) return read.state;
  if (!(await change(desk, read.data))) return { error: notSaved, values: read.data };
  const logged = await record(desk, "Sender name and address changed");
  refresh();
  return logged ? { done: "Saved." } : { error: noHistory };
}

export async function saveLimit(_previous: FormState, form: FormData): Promise<FormState> {
  const desk = await requireWorkspace();
  const read = readForm(limitForm, form);
  if (!read.ok) return read.state;
  const { daily_cap } = read.data;
  if (daily_cap === desk.workspace.daily_cap) return { done: "Saved." };
  if (!(await change(desk, read.data))) return { error: notSaved, values: { daily_cap: String(daily_cap) } };
  const logged = await record(desk, "Daily limit changed", `From ${desk.workspace.daily_cap} to ${daily_cap} emails a day.`);
  refresh();
  return logged ? { done: "Saved." } : { error: noHistory };
}

export async function stopSending(): Promise<FormState> {
  const desk = await requireWorkspace();
  if (!(await change(desk, { send_mode: "off" }))) {
    return { error: "Sending could NOT be stopped. Press the button again now." };
  }
  const before = desk.workspace.send_mode;
  const logged = before === "off" || (await record(desk, "Sending stopped", `Sending was on ${before}. Now it is off.`));
  refresh();
  return { done: logged ? "All sending is stopped." : "All sending is stopped, but the history could not be written." };
}

const refusals: Record<string, string> = {
  wrong_word: "Type LIVE in capital letters, with nothing before or after it.",
  test_workspace: "This is a test workspace. It can never send to real buyers.",
  no_sender: "Add the sender name and postal address first.",
  not_a_member: "You cannot change this workspace.",
};

export async function changeMode(_previous: FormState, form: FormData): Promise<FormState> {
  const desk = await requireWorkspace();
  const read = readForm(modeForm, form);
  if (!read.ok) return { error: form.get("mode") === "live" ? refusals.wrong_word : notSaved };
  const { mode } = read.data;
  if (mode === "off") return stopSending();

  const before = desk.workspace.send_mode;
  if (mode === "test") {
    if (!hasTestInbox()) return { error: "The test inbox is not set, so test sending cannot start." };
    if (!(await change(desk, { send_mode: "test" }))) return { error: notSaved };
    const logged = before === "test" || (await record(desk, "Test sending turned on", `Sending was ${before}.`));
    refresh();
    return logged ? { done: "Test sending is on." } : { error: noHistory };
  }

  const problems = liveProblems(desk.workspace, {
    mailbox: mailboxIsConnected(),
    stopLink: stopLinkIsReady(),
    practice: practiceIsOn(),
  });
  if (problems.length) return { error: problems.join(" ") };
  const { data, error } = await createAdminClient().rpc("go_live", {
    p_workspace: desk.workspace.id,
    p_user: desk.user.id,
    p_word: read.data.word,
  });
  if (error) return { error: notSaved };
  if (data !== "live") return { error: refusals[data] ?? notSaved };
  if (before !== "live" && !(await record(desk, "Live sending turned on", `Sending was ${before}.`))) {
    const undone = await change(desk, { send_mode: "off" });
    refresh();
    return {
      error: undone
        ? "The history could not be written, so sending is off. Try again."
        : "Live sending is on, but the history could not be written. Press Stop all sending.",
    };
  }
  refresh();
  return { done: "Live sending is on." };
}

export async function sendTest(): Promise<FormState> {
  const desk = await requireWorkspace();
  if (!hasTestInbox()) return { error: "The test inbox is not set." };
  if (!practiceIsOn() && !mailboxIsConnected()) return { error: "The mailbox is not connected." };
  const result = await sendTestEmail(desk.workspace.sender_name ?? "");
  if (result.outcome !== "sent") return { error: result.reason };
  const logged = await record(desk, practiceIsOn() ? "Practice test email made" : "Test email sent to the test inbox");
  if (!logged) return { error: "The test email was sent, but the history could not be written." };
  return { done: practiceIsOn() ? "This works, but practice services are on, so no real email was sent." : "Sent. Look in the test inbox." };
}

export type BlockState = FormState & { list: BlockedList };

export async function searchBlocked(_previous: BlockState, form: FormData): Promise<BlockState> {
  const { supabase, workspace } = await requireWorkspace();
  const { search } = searchForm.parse({ search: form.get("search") });
  return { list: await listBlocked(supabase, workspace.id, search) };
}

export async function blockEmail(_previous: FormState, form: FormData): Promise<FormState> {
  const desk = await requireWorkspace();
  const read = readForm(blockForm, form);
  if (!read.ok) return read.state;
  const { email } = read.data;
  const { error } = await desk.supabase
    .from("suppressions")
    .insert({ workspace_id: desk.workspace.id, email, reason: "you blocked this email" });
  if (error?.code === "23505") return { done: "This email was already blocked." };
  if (error) return { error: "This email is NOT blocked. Wait a minute and try again.", values: { email } };
  const logged = await record(desk, "Email blocked", "Added by hand in Settings.");
  refresh();
  return logged ? { done: "Blocked for good." } : { error: "It is blocked, but the history could not be written." };
}
