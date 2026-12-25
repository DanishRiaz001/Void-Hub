import { describe, expect, test } from "vitest";
import { progressOf, sampleIsSettled } from "@/lib/orders/steps";
import type { Order } from "@/lib/orders/types";

const at = "2027-01-01T00:00:00Z";
const day = "2027-01-02";
const quote: Order = {
  id: "o", company_id: "c", product_id: "p", quantity: 150, unit_price: null, currency: "USD", delivery_date: null,
  payment_terms: null, valid_until: null, stage: "quote", version: 1, quoted_product_name: null, quote_approved_at: null,
  sample_courier: null, sample_tracking_number: null, sample_due_date: null, sample_sent_at: null, sample_accepted_at: null,
  sample_skipped_at: null, deposit_received_at: null, quality_photo_paths: [], quality_approved_at: null,
  balance_received_at: null, courier: null, tracking_number: null, created_at: at,
};
const confirmed: Order = { ...quote, quote_approved_at: at, delivery_date: "2027-01-18" };
const making: Order = { ...confirmed, stage: "making", deposit_received_at: at };
const photos: Order = { ...making, quality_photo_paths: ["a"] };

describe("who an order waits for", () => {
  test.each<[string, Order, string, string, string, boolean]>([
    ["a new quote", quote, "Quote, step 1 of 5", "You, to set the price", "Confirm quote", true],
    ["a confirmed quote", confirmed, "Quote, step 1 of 5", "Buyer, to accept the quote", "Start sample", false],
    ["a changed quote after a sample", { ...confirmed, sample_accepted_at: at }, "Quote, step 1 of 5", "Buyer, to accept the quote", "Go to deposit", false],
    ["a sample to send", { ...confirmed, stage: "sample" }, "Sample, step 2 of 5", "You, to send the sample", "Send sample", true],
    ["a sample on its way", { ...confirmed, stage: "sample", sample_sent_at: at, sample_due_date: "2027-01-04" }, "Sample, step 2 of 5", "Courier, due 4 January", "Track sample", false],
    ["a sample past its day", { ...confirmed, stage: "sample", sample_sent_at: at, sample_due_date: "2027-01-01" }, "Sample, step 2 of 5", "Buyer, to check the sample", "Track sample", false],
    ["a deposit to come", { ...confirmed, stage: "deposit" }, "Deposit, step 3 of 5", "Buyer, to pay the deposit", "Mark deposit", false],
    ["a deposit that came", { ...confirmed, stage: "deposit", deposit_received_at: at }, "Deposit, step 3 of 5", "You, to start making", "Start making", true],
    ["making", making, "Making, step 4 of 5", "Factory, delivery due 18 January", "Add photos", false],
    ["photos to check", photos, "Making, step 4 of 5", "You, to check the photos", "Approve photos", true],
    ["a balance to come", { ...photos, quality_approved_at: at }, "Making, step 4 of 5", "Buyer, to pay the balance", "Mark balance", false],
    ["ready to ship", { ...photos, quality_approved_at: at, balance_received_at: at }, "Making, step 4 of 5", "You, to ship the goods", "Add tracking", true],
    ["shipped", { ...photos, stage: "shipped" }, "Shipped, step 5 of 5", "Courier, due 18 January", "Track order", false],
    ["done", { ...photos, stage: "done" }, "Done", "Nobody, it is finished", "See order", false],
  ])("%s", (_name, order, title, waitingFor, next, ownerMustAct) => {
    expect(progressOf(order, day)).toMatchObject({ title, waitingFor, next, ownerMustAct });
  });

  test("a sample is settled when it is accepted or skipped", () => {
    expect(sampleIsSettled(quote)).toBe(false);
    expect(sampleIsSettled({ ...quote, sample_skipped_at: at })).toBe(true);
  });
});
