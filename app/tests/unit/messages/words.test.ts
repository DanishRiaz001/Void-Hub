import { describe, expect, it } from "vitest";
import { footerPreview } from "@/lib/messages/footer";
import { plainError, tryAgain } from "@/lib/messages/problems";
import { whatsAppLink } from "@/lib/messages/whatsapp";
import { cleanWords, placeholdersIn, sameWords, stepName } from "@/lib/messages/words";
import { addFooter } from "@/lib/stop-link/email-parts";

describe("words", () => {
  it("finds every kind of placeholder that the database refuses", () => {
    expect(placeholdersIn({ subject: "Price [YOUR PRICE]", body: "From [your minimum] and [YOUR PRICE]" })).toEqual(["[YOUR PRICE]", "[your minimum]"]);
    expect(placeholdersIn({ subject: "Hi", body: "No gaps [] here" })).toEqual([]);
  });
  it("ignores line-ending differences, but no real change", () => {
    expect(sameWords({ subject: "Hi ", body: "a\r\nb" }, { subject: "Hi", body: "a\nb\n" })).toBe(true);
    expect(sameWords({ subject: "Hi", body: "10 pieces" }, { subject: "Hi", body: "100 pieces" })).toBe(false);
  });
  it("keeps a subject on one line", () => {
    expect(cleanWords({ subject: "Hello\r\nBcc: x", body: "b" }).subject).toBe("Hello Bcc: x");
  });
  it("names the steps", () => {
    expect([stepName("outreach", 1), stepName("outreach", 2), stepName("outreach", 3), stepName("reply", 1)]).toEqual([
      "First message", "Follow-up, day 3", "Follow-up, day 7", "Answer",
    ]);
  });
});

describe("footer", () => {
  it("shows what the real email gets", () => {
    const real = addFooter("Body", { senderName: "Sam", postalAddress: "1 Road\nTown", stopLink: "https://x.example/stop" });
    expect(footerPreview("Sam", "1 Road\nTown")).toBe(
      real.slice(4).trim().replace("https://x.example/stop", "(a stop link made for this buyer)"),
    );
  });
  it("shows nothing while the name or address is missing", () => {
    expect(footerPreview(" ", "1 Road")).toBeNull();
    expect(footerPreview("Sam", null)).toBeNull();
  });
});

describe("WhatsApp", () => {
  const facts = { phone: "+1 (503) 555-0142", country: "US", stopped: false, labels: ["question" as const] };
  it("needs a real reply, a phone and no stop", () => {
    expect(whatsAppLink(facts)).toBe("https://wa.me/15035550142");
    expect(whatsAppLink({ ...facts, labels: [] })).toBeNull();
    expect(whatsAppLink({ ...facts, labels: ["auto_reply", null] })).toBeNull();
    expect(whatsAppLink({ ...facts, labels: ["question", "stop"] })).toBeNull();
    expect(whatsAppLink({ ...facts, stopped: true })).toBeNull();
    expect(whatsAppLink({ ...facts, phone: null })).toBeNull();
  });
  it("never guesses a country code", () => {
    expect(whatsAppLink({ ...facts, phone: "503 555 0142" })).toBe("https://wa.me/15035550142");
    expect(whatsAppLink({ ...facts, phone: "0044 20 7946 0000", country: "GB" })).toBe("https://wa.me/442079460000");
    expect(whatsAppLink({ ...facts, phone: "020 7946 0000", country: "GB" })).toBeNull();
  });
});

it("turns database refusals into plain words", () => {
  expect(plainError("do not contact: this company or address is stopped")).toContain("do-not-contact list");
  expect(plainError("something odd")).toBe(tryAgain);
});
