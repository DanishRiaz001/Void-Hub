import { expect, test, vi } from "vitest";
import { countryNote, foundText } from "@/lib/find-buyers/view";

vi.mock("server-only", () => ({}));
const rules = { US: "allowed", CA: "check", DE: "blocked" } as const;

test("what was found is said in short words", () => {
  const nobody = { full_name: null, email: null, phone: null };
  expect(foundText([])).toBe("No contact details");
  expect(foundText([{ ...nobody, phone: "1" }])).toBe("Phone only");
  expect(foundText([{ ...nobody, full_name: "Dana" }, { ...nobody, email: "a@b.example", phone: "1" }])).toBe("Name, email, phone");
});

test("the finding says when email is blocked, waits or needs a country", () => {
  expect(countryNote("US", rules)).toBeNull();
  expect(countryNote("DE", rules)).toMatch(/^Email is blocked in Germany\./);
  expect(countryNote("CA", rules)).toMatch(/^Confirm permission/);
  expect(countryNote(null, rules)).toMatch(/^The country is not clear/);
});
