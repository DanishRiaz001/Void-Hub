import { expect, test } from "vitest";
import { firstName } from "@/lib/find-buyers/first-name";
import { certificateNeed, offersFor } from "@/lib/find-buyers/typed-product";

test.each([
  ["surgical scissors", "medical"], ["Forceps", "medical"], ["medical instruments", "medical"], ["motorbike suit", "motorbike"],
  ["leather racing gloves", "motorbike"], ["racing suit", "motorbike"], ["medical scrubs", undefined], ["compression socks", undefined],
  ["velour tracksuit", undefined], ["", undefined],
])("%s needs a certificate of the kind %s", (typed, category) => {
  expect(certificateNeed(typed)?.category).toBe(category);
});

test("an offer for medical tools needs a medical product with its certificate", () => {
  const hoodie = { category: "clothing", certificate_path: null } as const;
  const scissors = { category: "medical", certificate_path: "a/b.pdf" } as const;
  expect(offersFor("velour tracksuit", [hoodie, scissors])).toHaveLength(2);
  expect(offersFor("surgical scissors", [hoodie])).toEqual([]);
  expect(offersFor("surgical scissors", [hoodie, { ...scissors, certificate_path: null }])).toEqual([]);
  expect(offersFor("surgical scissors", [hoodie, scissors])).toEqual([scissors]);
});

test("the title of a product page does not become the name of the company", () => {
  expect(firstName("Velour Tracksuit | Hollow Pine", "hollowpine.example", "https://hollowpine.example/products/velour")).toBe("Hollow Pine");
  expect(firstName("Velour Tracksuit in Moss", "hollowpine.example", "https://hollowpine.example/products/velour")).toBe("hollowpine.example");
  expect(firstName("Moss Goods: heavy basics", "mg-shop.example", "https://mg-shop.example/")).toBe("Moss Goods");
  expect(firstName("", "a.example", "https://a.example/")).toBe("a.example");
});

test("an unknown country is said in words", async () => {
  const { placeInText } = await import("@/lib/find-buyers/choices");
  expect(placeInText("ZZ")).toBe("any country");
  expect(placeInText("US")).toBe("the United States");
});
