import type { LeadStatus } from "@/components/ui/status-badge";
import { shortDate } from "./dates";
import type { Permission } from "./permission";

export type StepMessage = { status: string; kind: string; step: number; send_after: string };
export type StepReply = { label: string | null; handled_at: string | null };
export type StepOrder = {
  stage: string;
  unit_price: number | null;
  quote_approved_at: string | null;
  deposit_received_at: string | null;
  quality_approved_at: string | null;
  balance_received_at: string | null;
  created_at: string;
};
export type StepFacts = {
  status: LeadStatus;
  contacts: { email: string | null; addressBlocked: boolean; permission: Permission }[];
  messages: StepMessage[];
  replies: StepReply[];
  orders: StepOrder[];
};

function orderStep(order: StepOrder): string {
  switch (order.stage) {
    case "quote":
      if (order.unit_price === null) return "Price the quote";
      return order.quote_approved_at ? "Send the sample" : "Confirm the quote";
    case "sample":
      return "Follow the sample";
    case "deposit":
      return order.deposit_received_at ? "Start making" : "Wait for the deposit";
    case "making":
      if (!order.quality_approved_at) return "Check the quality";
      return order.balance_received_at ? "Ship the order" : "Wait for the balance";
    default:
      return "Track the courier";
  }
}

function messageStep(messages: StepMessage[], now: Date): string | null {
  const has = (status: string) => messages.some((message) => message.status === status);
  if (has("needs_check")) return "Check if the email was sent";
  if (has("failed")) return "Check the failed message";
  if (has("sending")) return "Email is being sent";

  const waiting = messages
    .filter(({ status }) => status === "draft" || status === "approved")
    .sort((a, b) => a.send_after.localeCompare(b.send_after))[0];
  if (!waiting) return null;
  if (waiting.step > 1 && new Date(waiting.send_after) > now) return `Follow up ${shortDate(waiting.send_after, now)}`;
  return waiting.status === "draft" ? "Check message" : "Approved, waiting to send";
}

export function nextStep({ status, contacts, messages, replies, orders }: StepFacts, now: Date): string {
  const withEmail = contacts.filter((contact) => contact.email);
  if (status === "stopped" || (withEmail.length > 0 && withEmail.every((contact) => contact.addressBlocked))) {
    return "Do not contact";
  }
  if (replies.some((reply) => !reply.handled_at && reply.label !== "auto_reply")) return "Answer the reply";

  const open = orders.filter((order) => order.stage !== "done").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (open) return orderStep(open);

  const message = messageStep(messages, now);
  if (message) return message;

  if (status === "won" || status === "lost") return "Nothing to do";
  if (status === "contacted" || status === "replied") return "Wait for a reply";
  if (status === "sample") return "Follow the sample";
  if (contacts.length === 0) return "Add a contact";
  if (withEmail.length === 0) return "Find an email address";
  if (withEmail.some((contact) => contact.permission.mayEmail)) return "Write a message";
  return withEmail.some((contact) => contact.permission.canConfirm) ? "Confirm permission" : "Do not email";
}
