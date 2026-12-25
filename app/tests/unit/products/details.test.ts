import { describe, expect, test } from "vitest";
import { certificateMissing, parseProduct, type ProductForm } from "@/lib/products/details";

const form = (change: Partial<ProductForm> = {}): ProductForm => ({
  name: "Hoodie",
  category: "clothing",
  description: "",
  fabric: "",
  sizes: "",
  minimumOrder: "",
  samplePrice: "",
  currency: "USD",
  leadTimeDays: "",
  certificateNeeded: false,
  levels: [],
  ...change,
});
const errorsOf = (change: Partial<ProductForm>) => {
  const result = parseProduct(form(change));
  return result.ok ? {} : result.errors;
};

describe("product details", () => {
  test("a name and a category are enough", () => {
    expect(parseProduct(form())).toEqual({
      ok: true,
      levels: [],
      details: {
        name: "Hoodie", category: "clothing", description: "", fabric: null, sizes: [], minimum_order: null,
        sample_price: null, currency: "USD", lead_time_days: null, certificate_needed: false,
      },
    });
  });

  test("prices stay exact text, and levels are put in order", () => {
    const result = parseProduct(form({
      samplePrice: "9999999999.99",
      levels: [{ quantity: "300", price: "0.1" }, { quantity: "", price: "" }, { quantity: " 50 ", price: "18.29" }],
    }));
    expect(result).toMatchObject({
      ok: true,
      details: { sample_price: "9999999999.99" },
      levels: [{ min_quantity: 50, unit_price: "18.29" }, { min_quantity: 300, unit_price: "0.10" }],
    });
  });

  test("the same quantity twice is refused on the second row", () => {
    expect(errorsOf({ levels: [{ quantity: "50", price: "18" }, { quantity: "050", price: "17" }] })).toEqual({
      "levels.1.quantity": "There is already a price for 50 pieces.",
    });
  });

  test.each(["0", "-5", "1.5", "abc", "1e3"])("a quantity of %s is refused", (quantity) => {
    expect(errorsOf({ levels: [{ quantity, price: "10" }] })).toHaveProperty(["levels.0.quantity"]);
    expect(errorsOf({ minimumOrder: quantity })).toHaveProperty("minimumOrder");
    expect(errorsOf({ leadTimeDays: quantity })).toHaveProperty("leadTimeDays");
  });

  test.each(["0", "-5", "1.555", "abc", "1e3", "12,50"])("a level price of %s is refused", (price) => {
    expect(errorsOf({ levels: [{ quantity: "10", price }] })).toHaveProperty(["levels.0.price"]);
  });

  test("a half-filled level is refused, and every problem is listed at once", () => {
    expect(Object.keys(errorsOf({
      name: " ", category: "", currency: "XXX", samplePrice: "x",
      levels: [{ quantity: "10", price: "" }, { quantity: "", price: "5" }],
    })).sort()).toEqual(["category", "currency", "levels.0.price", "levels.1.quantity", "name", "samplePrice"]);
  });

  test("sizes are split and repeats dropped", () => {
    expect(parseProduct(form({ sizes: " S, M,,M , L" }))).toMatchObject({ details: { sizes: ["S", "M", "L"] } });
  });

  test("input of the wrong shape is refused", () => {
    expect(parseProduct(null).ok).toBe(false);
    expect(parseProduct({ ...form(), levels: "x" }).ok).toBe(false);
  });
});

describe("safety rule 13", () => {
  test.each(["motorbike", "medical"])("%s always needs a certificate, whatever the form says", (category) => {
    expect(parseProduct(form({ category, certificateNeeded: false }))).toMatchObject({ details: { certificate_needed: true } });
    expect(certificateMissing({ category, certificate_needed: false, certificate_path: null })).toBe(true);
    expect(certificateMissing({ category, certificate_needed: true, certificate_path: "x" })).toBe(false);
  });
  test("clothing needs one only when the owner says so", () => {
    expect(certificateMissing({ category: "clothing", certificate_needed: false, certificate_path: null })).toBe(false);
    expect(certificateMissing({ category: "clothing", certificate_needed: true, certificate_path: null })).toBe(true);
  });
});
