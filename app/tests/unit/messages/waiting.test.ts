import { describe, expect, it } from "vitest";
import { waitingReasons, type SendingFacts } from "@/lib/messages/waiting";

const tuesdayNoon = new Date("2026-12-22T17:00:00Z");
const saturday = new Date("2026-12-26T17:00:00Z");
const ready: SendingFacts = {
  mode: "live", senderName: "Sam", postalAddress: "1 Road", dailyCap: 10, usedToday: 0, kind: "outreach",
  sendAfter: "2026-12-21T17:00:00Z", email: "buyer@shop.example", stopped: false, country: "US", city: null,
  rule: "allowed", permissionOk: false, certificateMissing: false, mailboxConnected: true, testInboxReady: true, earlierMode: undefined,
};
const keys = (change: Partial<SendingFacts> = {}, now = tuesdayNoon) => waitingReasons({ ...ready, ...change }, now).map(({ key }) => key);

describe("why an approved message is waiting", () => {
  it("gives no reason when it can leave", () => expect(keys()).toEqual([]));

  it.each<[string, Partial<SendingFacts>]>([
    ["off", { mode: "off" }],
    ["test_mode", { mode: "test" }],
    ["sender", { senderName: null }],
    ["sender", { postalAddress: " " }],
    ["country_blocked", { country: "DE", rule: "blocked", city: "Berlin", permissionOk: true }],
    ["permission", { rule: "check" }],
    ["permission", { country: null, rule: undefined }],
    ["certificate", { certificateMissing: true }],
    ["no_email", { email: null }],
    ["limit", { usedToday: 10 }],
    ["limit", { dailyCap: 0 }],
    ["mailbox", { mailboxConnected: false }],
    ["planned", { sendAfter: "2026-12-29T17:00:00Z" }],
    ["other_mode", { earlierMode: "test" }],
    ["other_mode", { earlierMode: null }],
  ])("says %s for %o", (key, change) => {
    expect(keys(change)).toContain(key);
  });

  it("says when the buyer's working hours start again, in Pakistan time", () => {
    expect(waitingReasons(ready, saturday)).toEqual([
      { key: "hours", text: "It is outside the buyer's working hours. The next time is Mon 28 Dec, 19:00, Pakistan time." },
    ]);
  });
  it("still says working hours after the sender moved the message to the next opening", () => {
    expect(keys({ sendAfter: "2026-12-28T14:00:00Z" }, saturday)).toEqual(["hours"]);
  });
  it("says only that the buyer is stopped, because nothing else matters then", () => {
    expect(keys({ stopped: true, mode: "off", senderName: null })).toEqual(["stopped"]);
  });
  it("lets an answer go to a buyer in any country, as the database does", () => {
    expect(keys({ kind: "reply", rule: "blocked", country: "US" })).toEqual([]);
    expect(keys({ kind: "reply", rule: "check" })).toEqual([]);
  });
  it("accepts a country that needs permission once it is given", () => expect(keys({ rule: "check", permissionOk: true })).toEqual([]));
  it("lists every reason at once", () => {
    expect(keys({ mode: "off", senderName: null, rule: "check", usedToday: 10 }, saturday)).toEqual(["permission", "sender", "off", "limit", "hours"]);
  });
  it("tells when the test inbox is missing", () => {
    expect(keys({ mode: "test", testInboxReady: false })).toEqual(["test_inbox", "test_mode"]);
  });
});
