import type { MessageKind, MessageStatus } from "./words";

export type CheckColumns = {
  check_score: number | null;
  check_tips: string[];
  check_hash: string | null;
  check_improved: boolean;
};
export type Check =
  | { state: "never" }
  /** The words changed after the check. */
  | { state: "old" }
  | { state: "done"; score: number; tips: string[]; improved: boolean };

type Checkable = CheckColumns & { kind: MessageKind; status: MessageStatus; text_hash: string };

/** Only first messages and follow-ups that still wait for the owner have a check. */
export function checkOf(message: Checkable): Check | null {
  if (message.kind !== "outreach" || message.status !== "draft") return null;
  const { check_score, check_tips, check_hash, check_improved, text_hash } = message;
  if (check_score === null || !check_hash) return { state: "never" };
  if (check_hash !== text_hash) return { state: "old" };
  return { state: "done", score: check_score, tips: check_tips, improved: check_improved };
}

export const isWeak = (score: number) => score < 7;

export function scoreWord(score: number): string {
  if (score >= 8) return "Strong";
  if (score >= 7) return "Good";
  return score >= 5 ? "Could be better" : "Weak";
}
export const scoreText = (score: number) => `${scoreWord(score)}, ${score} of 10`;
