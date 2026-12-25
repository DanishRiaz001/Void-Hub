import { describe, expect, test } from "vitest";
import { confirmQuoteForm, firstProblem, newQuoteForm, readForm } from "@/lib/orders/forms";
import { pdfProblems, plainError } from "@/lib/orders/problems";
import { today } from "@/lib/orders/show";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const problem = (result: ReturnType<typeof readForm>) => (result.success ? null : firstProblem(result.error));

describe("forms", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  test.each(["0", "-5", "1.5", "", "abc", "1000001"])("quantity %j is refused", (quantity) => {
    expect(problem(readForm(newQuoteForm, form({ company: id, product: id, quantity })))).toMatch(/quantity/);
  });

  const good = { price: "18.50", currency: "USD", delivery: "2027-03-01", terms: "", validUntil: "" };
  test("a price keeps its exact text, and empty terms stay empty", () => {
    expect(readForm(confirmQuoteForm, form(good)).data).toMatchObject({ price: "18.50", terms: null, validUntil: null });
  });
  test.each(["", "0", "0.00", "18.555", "-1", "1e3", "18,50", "99999999"])("price %j is refused", (price) => {
    expect(problem(readForm(confirmQuoteForm, form({ ...good, price })))).toMatch(/price/);
  });
  test.each(["", "2027-02-30"])("delivery date %j is refused", (delivery) => {
    expect(problem(readForm(confirmQuoteForm, form({ ...good, delivery })))).toBe("Choose a delivery date.");
  });
});

describe("when the PDF is ready", () => {
  const order = {
    stage: "quote" as const, quote_approved_at: "2027-01-01T00:00:00Z", unit_price: 18, delivery_date: "2027-03-01",
    payment_terms: "Half first", valid_until: "2027-01-31", quoted_product_name: "Hoodie",
    companies: { name: "Søren & Co" },
    products: { name: "Hoodie", certificate_needed: false, certificate_path: null },
  };
  const sender = { name: "VOID SUPPLY CO.", sender_name: "Test Sender", postal_address: "1 Sample Street" };
  const check = (change: object, from: object = {}, day = "2027-01-31") => pdfProblems({ ...order, ...change }, { ...sender, ...from }, day);

  test("a full, confirmed quote has no problems", () => expect(check({})).toEqual([]));
  test("nothing before confirmation", () => expect(check({ quote_approved_at: null })).toEqual(["Confirm the quote first."]));
  test("empty terms, validity, sender and address each say what is missing", () => {
    expect(check({ payment_terms: " ", valid_until: null }, { sender_name: null, postal_address: "" })).toEqual([
      "Enter the payment terms.",
      "Choose the last day this quote is valid.",
      "Add the sender name in Settings.",
      "Add the postal address in Settings.",
    ]);
  });
  test("an old quote is refused until the order has moved on", () => {
    expect(check({}, {}, "2027-02-01")).toEqual(["This quote was valid until 31 January 2027. Choose a new last day."]);
    expect(check({ stage: "sample" }, {}, "2027-02-01")).toEqual([]);
  });
  test("a missing certificate blocks it", () => {
    expect(check({ products: { ...order.products, certificate_needed: true } })).toEqual(["Upload the certificate for this product in Products."]);
  });
  test("letters the PDF cannot print are named", () => {
    expect(check({ companies: { name: "Łódź" } })[0]).toContain("Ł ź");
  });
});

describe("plain messages", () => {
  test.each([
    ["making_needs_deposit", /deposit as received first/],
    ["shipping_needs_checks", /photos and mark the balance/],
  ])("%s", (name, message) => {
    expect(plainError({ code: "23514", message: `violates check constraint "${name}"` })).toMatch(message);
  });
  test("an unknown error shows no database words", () => {
    expect(plainError({ code: "XX000", message: "relation secret" })).toBe("This could not be saved. Wait a minute and try again.");
  });
  test("the day follows Pakistan time", () => expect(today(new Date("2027-01-01T20:00:00Z"))).toBe("2027-01-02"));
});
