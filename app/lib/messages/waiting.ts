import { countryName } from "@/lib/leads/countries";
import type { CountryRule } from "@/lib/leads/permission";
import { buyerTimeZone, isWithinSendingHours, nextSendingTime } from "@/lib/sending-hours";
import type { MessageKind } from "./words";

export type SendingFacts = {
  mode: "off" | "test" | "live";
  senderName: string | null;
  postalAddress: string | null;
  dailyCap: number;
  usedToday: number;
  kind: MessageKind;
  sendAfter: string;
  email: string | null;
  stopped: boolean;
  country: string | null;
  city: string | null;
  rule: CountryRule | undefined;
  permissionOk: boolean;
  certificateMissing: boolean;
  mailboxConnected: boolean;
  testInboxReady: boolean;
  /** The mode of the last email to this buyer. Undefined when there is none. */
  earlierMode: string | null | undefined;
};

export type WaitingReason = {
  key:
    | "stopped" | "no_email" | "country_blocked" | "permission" | "certificate"
    | "other_mode" | "sender" | "mailbox" | "off" | "test_inbox" | "limit" | "planned" | "hours" | "test_mode";
  text: string;
};

const pakistanTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi",
});

// Mirrors claim_next_message in the database and the checks in lib/mail/send.ts. An empty list means it can leave now.
export function waitingReasons(facts: SendingFacts, now: Date): WaitingReason[] {
  if (facts.stopped) return [{ key: "stopped", text: "This buyer is on the do-not-contact list, so this is never sent." }];

  const reasons: WaitingReason[] = [];
  const add = (key: WaitingReason["key"], text: string) => reasons.push({ key, text });
  const place = facts.country ? countryName(facts.country) : null;
  const rule = facts.rule ?? "check";

  if (!facts.email) add("no_email", "This buyer has no email address yet.");
  if (facts.kind === "outreach" && rule === "blocked") add("country_blocked", `We do not write first to buyers in ${place}, so this is never sent.`);
  if (facts.kind === "outreach" && rule === "check" && !facts.permissionOk) {
    add("permission", place
      ? `${place} needs permission first. Add it on the page of this lead.`
      : "The country is missing, so permission is needed first. Add it on the page of this lead.");
  }
  if (facts.certificateMissing) add("certificate", "The product needs a certificate. Upload it in Products.");

  if (facts.mode !== "off" && facts.earlierMode !== undefined && facts.earlierMode !== facts.mode) {
    add("other_mode", "The earlier email to this buyer did not go out in the sending mode that is on now, so this one is held back.");
  }

  const missing = [!facts.senderName?.trim() && "sender name", !facts.postalAddress?.trim() && "postal address"].filter(Boolean);
  if (missing.length) add("sender", `Your ${missing.join(" and ")} ${missing.length > 1 ? "are" : "is"} missing. Add it in Settings.`);
  if (!facts.mailboxConnected) add("mailbox", "Your mailbox is not connected yet. See Settings.");
  if (facts.mode === "off") add("off", "Sending is off. Nothing leaves until it is on again.");
  if (facts.mode === "test" && !facts.testInboxReady) add("test_inbox", "The test inbox is not set up, so test emails cannot leave.");
  if (facts.usedToday >= facts.dailyCap) add("limit", `The limit of ${facts.dailyCap} emails in 24 hours is reached.`);

  const zone = buyerTimeZone({ country: facts.country, city: facts.city });
  const planned = new Date(facts.sendAfter);
  const opening = nextSendingTime(now, zone);
  if (planned > opening) {
    add("planned", `It is planned for ${pakistanTime.format(nextSendingTime(planned, zone))}, Pakistan time.`);
  } else if (!isWithinSendingHours(now, zone)) {
    add("hours", `It is outside the buyer's working hours. The next time is ${pakistanTime.format(opening)}, Pakistan time.`);
  }
  if (facts.mode === "test") add("test_mode", "Test mode is on. It goes to your test inbox only, never to the buyer.");
  return reasons;
}
