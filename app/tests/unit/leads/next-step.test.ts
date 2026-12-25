import { describe, expect, test } from "vitest";
import { nextStep, type StepFacts, type StepOrder } from "@/lib/leads/next-step";
import { permissionFor } from "@/lib/leads/permission";

const now = new Date("2026-12-24T10:00:00Z");
const usa = { stopped: false, addressBlocked: false, country: "US", rule: "allowed", permissionOk: false } as const;
const contact = (extra: Partial<Parameters<typeof permissionFor>[0]> = {}, email: string | null = "a@b.example") => ({
  email,
  addressBlocked: extra.addressBlocked ?? false,
  permission: permissionFor({ ...usa, ...extra }),
});
const step = (facts: Partial<StepFacts>) =>
  nextStep({ status: "new", contacts: [contact()], messages: [], replies: [], orders: [], ...facts }, now);
const message = (status: string, stepNumber = 1, send_after = "2026-12-20T00:00:00Z") => ({ status, kind: "outreach", step: stepNumber, send_after });
const order = (extra: Partial<StepOrder>): StepOrder => ({
  stage: "quote", unit_price: null, quote_approved_at: null, deposit_received_at: null, quality_approved_at: null,
  balance_received_at: null, created_at: "2026-12-01T00:00:00Z", ...extra,
});

describe("next step", () => {
  test("a stop comes before everything else", () => {
    expect(step({ status: "stopped", replies: [{ label: "question", handled_at: null }], orders: [order({})] })).toBe("Do not contact");
    expect(step({ contacts: [contact({ addressBlocked: true })], messages: [message("draft")] })).toBe("Do not contact");
    expect(step({ contacts: [contact({ addressBlocked: true }), contact()] })).toBe("Write a message");
  });

  test("an open reply comes before orders and messages, but an auto-reply does not count", () => {
    expect(step({ replies: [{ label: null, handled_at: null }], orders: [order({})] })).toBe("Answer the reply");
    expect(step({ status: "replied", replies: [{ label: "question", handled_at: "2026-12-23" }] })).toBe("Wait for a reply");
    expect(step({ status: "contacted", replies: [{ label: "auto_reply", handled_at: null }] })).toBe("Wait for a reply");
  });

  test.each([
    [{}, "Price the quote"],
    [{ unit_price: 0 }, "Confirm the quote"],
    [{ unit_price: 9, quote_approved_at: "x" }, "Send the sample"],
    [{ stage: "sample" }, "Follow the sample"],
    [{ stage: "deposit" }, "Wait for the deposit"],
    [{ stage: "deposit", deposit_received_at: "x" }, "Start making"],
    [{ stage: "making" }, "Check the quality"],
    [{ stage: "making", quality_approved_at: "x" }, "Wait for the balance"],
    [{ stage: "making", quality_approved_at: "x", balance_received_at: "x" }, "Ship the order"],
    [{ stage: "shipped" }, "Track the courier"],
  ])("order %j: %s", (extra, text) => expect(step({ status: "won", orders: [order(extra)] })).toBe(text));

  test("a finished order leaves nothing to do", () => {
    expect(step({ status: "won", orders: [order({ stage: "done" })] })).toBe("Nothing to do");
  });

  test.each([
    [[message("draft")], "Check message"],
    [[message("approved")], "Approved, waiting to send"],
    [[message("sending")], "Email is being sent"],
    [[message("needs_check"), message("draft", 2)], "Check if the email was sent"],
    [[message("failed")], "Check the failed message"],
    [[message("sent"), message("draft", 3, "2027-01-04T00:00:00Z"), message("draft", 2, "2026-12-31T00:00:00Z")], "Follow up 31 Dec"],
    [[message("sent"), message("draft", 2, "2026-12-23T00:00:00Z")], "Check message"],
    [[message("sent")], "Wait for a reply"],
  ])("messages %#: %s", (messages, text) => expect(step({ status: "contacted", messages })).toBe(text));

  test("a new lead says what is missing", () => {
    expect(step({ contacts: [] })).toBe("Add a contact");
    expect(step({ contacts: [contact({}, null)] })).toBe("Find an email address");
    expect(step({ contacts: [contact({ country: "CA", rule: "check" })] })).toBe("Confirm permission");
    expect(step({ contacts: [contact({ country: "DE", rule: "blocked" })] })).toBe("Do not email");
    expect(step({})).toBe("Write a message");
  });
});

describe("permission", () => {
  test.each([
    [{}, true, "Yes, United States"],
    [{ country: "CA", rule: "check" }, false, "Not yet. Canada needs permission first"],
    [{ country: "CA", rule: "check", permissionOk: true }, true, "Yes, permission given"],
    [{ country: "FR", rule: undefined }, false, "Not yet. France needs permission first"],
    [{ country: null, rule: undefined }, false, "Not yet. The country is missing"],
    [{ country: "DE", rule: "blocked", permissionOk: true }, false, "No. We do not email Germany"],
    [{ country: "AT", rule: "blocked", permissionOk: true }, false, "No. We do not email Austria"],
    [{ addressBlocked: true, permissionOk: true }, false, "No. This email address is blocked"],
    [{ stopped: true, permissionOk: true }, false, "No. Do not contact"],
  ] as const)("%j", (extra, mayEmail, text) => {
    expect(permissionFor({ ...usa, ...extra })).toMatchObject({ mayEmail, text });
  });
});
