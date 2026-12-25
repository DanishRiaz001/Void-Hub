import { checkMessage, type Mark, type MessageMarks } from "@/lib/ai/check-message";
import type { AiProvider } from "@/lib/ai/provider";
import { codeFindings, tips, type CodeFindings, type RuleInput } from "./rules";

export type DraftScore = {
  /** 1 to 10, shown to the owner. */
  score: number;
  /** The same, but without the cap for a value that only the owner can fill in. */
  wording: number;
  /** At most 3. */
  tips: string[];
};

type Point = "detail" | "fit" | "question" | "subject" | "natural" | "oneWriter";

export const goodScore = 7;
const weights: Record<Point, number> = { detail: 3, fit: 2, question: 1.5, subject: 1.5, natural: 1.5, oneWriter: 0.5 };
const worth: Record<Mark, number> = { yes: 1, partly: 0.5, no: 0 };
const lowest = (one: Mark, other: Mark) => (worth[one] < worth[other] ? one : other);
const highest = (one: Mark, other: Mark = "no") => (worth[one] > worth[other] ? one : other);
const points = Object.keys(weights) as Point[];

/** Marks from the AI and findings from the code become one score. Where the code is sure, the code decides. */
export function blend(marks: MessageMarks, { hard, placeholders, weak, sure }: CodeFindings): DraftScore {
  const all: Record<Point, Mark> = {
    detail: highest(marks.names_true_detail, sure.detail),
    fit: highest(lowest(marks.buyer_would_use_it, marks.explains_fit), sure.fit),
    question: highest(marks.easy_question, sure.question),
    subject: highest(marks.clear_subject, sure.subject),
    natural: marks.sounds_natural,
    oneWriter: marks.one_writer,
  };
  const reasons: Partial<Record<Point, string>> = marks.buyer_would_use_it === "no" && !sure.fit ? { fit: tips.otherProduct } : {};
  for (const { point, mark, tip } of weak) {
    reasons[point] ??= tip;
    all[point] = lowest(mark, all[point]);
  }
  const lost = points.reduce((sum, point) => sum + weights[point] * (1 - worth[all[point]]), 0);
  let wording = Math.round(10 - 0.9 * lost);
  if (points.some((point) => all[point] === "no" && point !== "oneWriter")) wording = Math.min(wording, goodScore - 1);
  if (hard.length) wording = Math.min(wording, Math.max(1, 5 - hard.length));

  const weakest = points
    .filter((point) => all[point] !== "yes")
    .sort((a, b) => weights[b] * (1 - worth[all[b]]) - weights[a] * (1 - worth[all[a]]))
    .map((point) => reasons[point] ?? tips[point]);
  const fill = placeholders.length ? [`Fill in ${placeholders.slice(0, 3).join(" and ")}. Only you know this value.`] : [];
  return {
    score: fill.length ? Math.min(wording, 4) : wording,
    wording,
    tips: [...new Set([...fill, ...hard, ...weakest])].slice(0, 3),
  };
}

export async function scoreDraft(input: RuleInput & { buyerType: string | null }, ai?: AiProvider): Promise<DraftScore> {
  const { subject, body, step, buyer, buyerType, product, senderName } = input;
  const marks = await checkMessage(
    {
      subject, body, step, senderName,
      company: { company_name: buyer.company, buyer_type: buyerType, what_they_sell: buyer.whatTheySell },
      product: { name: product.name, category: product.category, description: product.description },
    },
    ai,
  );
  return blend(marks, codeFindings(input));
}
