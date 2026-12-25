import { showDay } from "./show";
import type { Order, Stage } from "./types";

export const steps: { stage: Stage; label: string }[] = [
  { stage: "quote", label: "Quote" },
  { stage: "sample", label: "Sample" },
  { stage: "deposit", label: "Deposit" },
  { stage: "making", label: "Making" },
  { stage: "shipped", label: "Shipped" },
];

export type Progress = {
  step: number;
  title: string;
  waitingFor: string;
  next: string;
  ownerMustAct: boolean;
};

type StepFacts = Pick<
  Order,
  | "stage"
  | "delivery_date"
  | "quote_approved_at"
  | "sample_sent_at"
  | "sample_due_date"
  | "sample_accepted_at"
  | "sample_skipped_at"
  | "deposit_received_at"
  | "quality_photo_paths"
  | "quality_approved_at"
  | "balance_received_at"
>;

export const sampleIsSettled = (order: Pick<Order, "sample_accepted_at" | "sample_skipped_at">) =>
  Boolean(order.sample_accepted_at || order.sample_skipped_at);

function waiting(order: StepFacts, today: string): [waitingFor: string, next: string, ownerMustAct: boolean] {
  switch (order.stage) {
    case "quote":
      if (!order.quote_approved_at) return ["You, to set the price", "Confirm quote", true];
      return ["Buyer, to accept the quote", sampleIsSettled(order) ? "Go to deposit" : "Start sample", false];
    case "sample":
      if (!order.sample_sent_at) return ["You, to send the sample", "Send sample", true];
      if (order.sample_due_date && order.sample_due_date >= today) {
        return [`Courier, due ${showDay(order.sample_due_date)}`, "Track sample", false];
      }
      return ["Buyer, to check the sample", "Track sample", false];
    case "deposit":
      if (order.deposit_received_at) return ["You, to start making", "Start making", true];
      return ["Buyer, to pay the deposit", "Mark deposit", false];
    case "making":
      if (order.quality_photo_paths.length === 0) {
        const due = order.delivery_date ? `, delivery due ${showDay(order.delivery_date)}` : "";
        return [`Factory${due}`, "Add photos", false];
      }
      if (!order.quality_approved_at) return ["You, to check the photos", "Approve photos", true];
      if (!order.balance_received_at) return ["Buyer, to pay the balance", "Mark balance", false];
      return ["You, to ship the goods", "Add tracking", true];
    case "shipped":
      return [`Courier${order.delivery_date ? `, due ${showDay(order.delivery_date)}` : ""}`, "Track order", false];
    case "done":
      return ["Nobody, it is finished", "See order", false];
  }
}

export function progressOf(order: StepFacts, today: string): Progress {
  const [waitingFor, next, ownerMustAct] = waiting(order, today);
  const index = steps.findIndex(({ stage }) => stage === order.stage);
  const step = index === -1 ? steps.length + 1 : index + 1;
  const title = index === -1 ? "Done" : `${steps[index].label}, step ${step} of ${steps.length}`;
  return { step, title, waitingFor, next, ownerMustAct };
}
