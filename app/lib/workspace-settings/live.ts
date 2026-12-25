import type { Workspace } from "@/lib/workspace";
import { realText } from "./forms";

type Sender = Pick<Workspace, "is_test" | "sender_name" | "postal_address">;
type Ready = { mailbox: boolean; stopLink: boolean; practice: boolean };

export function liveProblems(workspace: Sender, ready: Ready): string[] {
  const problems: string[] = [];
  if (workspace.is_test) problems.push("This is a test workspace. It can never send to real buyers.");
  if (!realText(workspace.sender_name)) problems.push("Add the sender name.");
  if (!realText(workspace.postal_address)) problems.push("Add the postal address.");
  if (ready.practice) problems.push("Practice services are on.");
  else if (!ready.mailbox) problems.push("The mailbox is not connected.");
  if (!ready.stopLink) problems.push("The stop link is not set up.");
  return problems;
}
