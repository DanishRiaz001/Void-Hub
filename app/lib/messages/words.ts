import type { ReplyLabel } from "@/lib/ai";

export type Words = { subject: string; body: string };
export type MessageKind = "outreach" | "reply";
export type MessageStatus = "draft" | "approved" | "sending" | "sent" | "failed" | "needs_check" | "cancelled";

export const maxSubject = 200;
export const maxBody = 10_000;

export const cleanWords = ({ subject, body }: Words): Words => ({
  subject: subject.replace(/\s+/g, " ").trim(),
  body: body.replace(/\r\n?/g, "\n").trim(),
});

export function sameWords(one: Words, other: Words): boolean {
  const [a, b] = [cleanWords(one), cleanWords(other)];
  return a.subject === b.subject && a.body === b.body;
}

// The same pattern as guard_message_steps in the database.
export const placeholdersIn = ({ subject, body }: Words): string[] => [
  ...new Set(`${subject} ${body}`.match(/\[[^\]]+\]/g) ?? []),
];

export function placeholderText(found: string[]): string {
  return `Fill in ${found.join(" and ")} first. This is a value we do not know, and we never guess it.`;
}

export function stepName(kind: MessageKind, step: number): string {
  if (kind === "reply") return "Answer";
  return { 1: "First message", 2: "Follow-up, day 3", 3: "Follow-up, day 7" }[step] ?? "Message";
}

export const labelNames: Record<ReplyLabel, string> = {
  interested: "Interested",
  question: "Question",
  later: "Later",
  not_interested: "Not interested",
  stop: "Asked to stop",
  auto_reply: "Automatic reply",
};
export const replyLabels = Object.keys(labelNames) as ReplyLabel[];
export const labelName = (label: ReplyLabel | null) => (label ? labelNames[label] : "Not sorted");

export const isRealReply = (label: ReplyLabel | null) => label !== null && label !== "auto_reply";
