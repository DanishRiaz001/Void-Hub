// @vitest-environment node
import { expect, test } from "vitest";
import {
  addDays, centsToDecimal, formatMoney, isQuoteOpen, isRealDate, quoteDateProblems, suggestPrice, toCents, totalCents,
} from "@/lib/quote";

const levels = [
  { min_quantity: 300, unit_price: "15.10" },
  { min_quantity: 50, unit_price: "19.99" },
  { min_quantity: 100, unit_price: 17.35 },
];

test("150 pieces with levels at 50, 100 and 300 picks the 100 level and the exact total", () => {
  const price = suggestPrice(levels, 150);
  expect(price).toEqual({ ok: true, quantity: 150, levelQuantity: 100, unitCents: 1735, totalCents: 260250 });
  expect(formatMoney(260250, "USD")).toBe("USD 2,602.50");
});

test.each([[50, 50], [99, 50], [100, 100], [299, 100], [300, 300], [100000, 300]])("%i pieces uses the %i level", (quantity, level) => {
  expect(suggestPrice(levels, quantity)).toMatchObject({ ok: true, levelQuantity: level });
});

test("never makes up a price", () => {
  expect(suggestPrice(levels, 49)).toEqual({
    ok: false, reason: "below_smallest_level", message: "No price for this quantity. The smallest priced quantity is 50 pieces.",
  });
  expect(suggestPrice([], 100)).toMatchObject({ ok: false, reason: "no_levels" });
  expect(suggestPrice([{ min_quantity: 50, unit_price: 0 }], 100)).toMatchObject({ ok: false, reason: "price_missing" });
  for (const quantity of [0, -1, 1.5, NaN, Infinity]) expect(suggestPrice(levels, quantity)).toMatchObject({ ok: false, reason: "bad_quantity" });
});

test("money is exact", () => {
  expect(toCents("1.1") * 3).toBe(330);
  expect(toCents(0.29)).toBe(29);
  expect(toCents(4.35)).toBe(435);
  expect(totalCents(toCents("0.07"), 1_000_000)).toBe(7_000_000);
  expect(centsToDecimal(5)).toBe("0.05");
  expect(centsToDecimal(123456)).toBe("1234.56");
  expect(formatMoney(123456789, "EUR")).toBe("EUR 1,234,567.89");
  for (let cents = 0; cents <= 100_000; cents++) {
    if (toCents(cents / 100) !== cents || toCents(centsToDecimal(cents)) !== cents) throw new Error(String(cents));
  }
});

test("refuses amounts that are not exact prices", () => {
  for (const bad of ["", "12,50", "1.234", "-1", "$5", "1e3", NaN, 0.1 + 0.2, "[YOUR PRICE]"]) expect(() => toCents(bad)).toThrow("is not a price");
  expect(() => totalCents(999_999_999_999, 2_000_000_000)).toThrow("too large");
  expect(() => totalCents(10.5, 2)).toThrow("whole number of cents");
  expect(() => totalCents(1050, 1.5)).toThrow("quantity");
});

test("checks quote dates", () => {
  const dates = { today: "2026-06-01", validUntil: "2026-06-15", deliveryDate: "2026-07-15", leadTimeDays: 30 };
  expect(quoteDateProblems(dates)).toEqual([]);
  expect(quoteDateProblems({ ...dates, validUntil: "2026-05-31" })).toEqual(["The last valid day is in the past."]);
  expect(quoteDateProblems({ ...dates, deliveryDate: "2026-06-30" })).toEqual([
    "Making this product takes 30 days, so delivery cannot be before 2026-07-01.",
  ]);
  expect(quoteDateProblems({ ...dates, deliveryDate: "2026-06-01", leadTimeDays: null })).toEqual(["The delivery date must be after today."]);
  expect(quoteDateProblems({ ...dates, validUntil: "2026-02-30", deliveryDate: "" })).toHaveLength(2);
});

test("a quote is open up to and including its last day", () => {
  expect(isQuoteOpen("2026-06-15", "2026-06-15")).toBe(true);
  expect(isQuoteOpen("2026-06-15", "2026-06-16")).toBe(false);
  expect(isQuoteOpen("", "2026-06-16")).toBe(false);
  expect(isRealDate("2028-02-29")).toBe(true);
  expect(isRealDate("2026-02-29")).toBe(false);
  expect(addDays("2026-02-27", 3)).toBe("2026-03-02");
});
