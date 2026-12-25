import { test } from "node:test";
import assert from "node:assert/strict";
import { EnquirySchema } from "../lib/enquiry.ts";

const quote = { kind: "quote", need: "Both", name: "Sam", company: "North Studio", email: "sam@example.com", country: "Canada" };

test("a complete quote passes and fills defaults", () => {
  const r = EnquirySchema.safeParse(quote);
  assert.ok(r.success);
  if (r.success && r.data.kind === "quote") {
    assert.deepEqual(r.data.styles, []);
    assert.equal(r.data.marketing, false);
  }
});

test("missing name, bad email and unknown country are refused with plain messages", () => {
  const r = EnquirySchema.safeParse({ ...quote, name: " ", email: "nope", country: "Mars" });
  assert.ok(!r.success);
  const msgs = r.error.issues.map((i) => i.message);
  assert.ok(msgs.includes("Please add your name."));
  assert.ok(msgs.includes("Please add an email we can reply to."));
  assert.ok(msgs.includes("Please choose your country."));
});

test("a message needs text", () => {
  assert.ok(!EnquirySchema.safeParse({ kind: "message", name: "A", email: "a@example.com", message: "" }).success);
  assert.ok(EnquirySchema.safeParse({ kind: "message", name: "A", email: "a@example.com", message: "Hello" }).success);
});

test("too many files are refused", () => {
  const files = Array.from({ length: 6 }, (_, i) => ({ path: `p${i}`, name: `f${i}.pdf`, size: 1 }));
  assert.ok(!EnquirySchema.safeParse({ ...quote, files }).success);
});
