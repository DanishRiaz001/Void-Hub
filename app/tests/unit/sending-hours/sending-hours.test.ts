// @vitest-environment node
import { expect, test } from "vitest";
import { buyerTimeZone, followUpTimes, isWithinSendingHours, nextSendingTime } from "@/lib/sending-hours";

const next = (from: string, zone?: string | null) => nextSendingTime(new Date(from), zone).toISOString();

test.each([
  ["2026-01-05T13:59:59.999Z", false],
  ["2026-01-05T14:00:00Z", true],
  ["2026-01-05T20:59:59.999Z", true],
  ["2026-01-05T21:00:00Z", false],
  ["2026-01-10T15:00:00Z", false],
  ["2026-01-11T15:00:00Z", false],
])("New York, used when the zone is unknown: %s is %s", (at, open) => {
  expect(isWithinSendingHours(new Date(at))).toBe(open);
  expect(isWithinSendingHours(new Date(at), null)).toBe(open);
  expect(isWithinSendingHours(new Date(at), "Not/AZone")).toBe(open);
});

test("uses the buyer's weekday, not ours", () => {
  expect(isWithinSendingHours(new Date("2026-01-04T23:30:00Z"), "Asia/Tokyo")).toBe(false);
  expect(isWithinSendingHours(new Date("2026-01-05T00:30:00Z"), "Asia/Tokyo")).toBe(true);
  expect(isWithinSendingHours(new Date("2026-01-10T00:30:00Z"), "Pacific/Honolulu")).toBe(true);
});

test("finds the next allowed moment", () => {
  expect(next("2026-01-05T15:00:00Z")).toBe("2026-01-05T15:00:00.000Z");
  expect(next("2026-01-05T08:00:00Z")).toBe("2026-01-05T14:00:00.000Z");
  expect(next("2026-01-05T21:00:00Z")).toBe("2026-01-06T14:00:00.000Z");
  expect(next("2026-01-09T21:00:00Z")).toBe("2026-01-12T14:00:00.000Z");
});

test("stays at 9:00 on the buyer's clock when the clocks change", () => {
  expect(next("2026-03-06T22:00:00Z", "America/New_York")).toBe("2026-03-09T13:00:00.000Z");
  expect(next("2026-10-30T21:00:00Z", "America/New_York")).toBe("2026-11-02T14:00:00.000Z");
  expect(next("2026-03-27T17:00:00Z", "Europe/London")).toBe("2026-03-30T08:00:00.000Z");
  expect(isWithinSendingHours(new Date("2026-03-09T13:30:00Z"))).toBe(true);
  expect(isWithinSendingHours(new Date("2026-03-06T13:30:00Z"))).toBe(false);
});

test("every hour of a year leads to an allowed moment that is not in the past", () => {
  for (const zone of ["America/New_York", "Europe/London", "Australia/Sydney", "Asia/Kolkata"]) {
    for (let hour = 0; hour < 365 * 24; hour += 5) {
      const from = new Date(Date.UTC(2026, 0, 1, hour, 17));
      const found = nextSendingTime(from, zone);
      if (found < from || !isWithinSendingHours(found, zone)) throw new Error(`${zone} ${from.toISOString()}`);
    }
  }
});

test("follow-ups are due on day 3 and day 7, moved off weekends", () => {
  const due = (sentAt: string) => followUpTimes(new Date(sentAt)).map(({ step, day, sendAfter }) => [step, day, sendAfter.toISOString()]);
  expect(due("2026-01-05T15:30:00Z")).toEqual([[2, 3, "2026-01-08T15:30:00.000Z"], [3, 7, "2026-01-12T15:30:00.000Z"]]);
  expect(due("2026-01-07T15:30:00Z")).toEqual([[2, 3, "2026-01-12T14:00:00.000Z"], [3, 7, "2026-01-14T15:30:00.000Z"]]);
  expect(due("2026-03-05T15:30:00Z")).toEqual([[2, 3, "2026-03-09T13:00:00.000Z"], [3, 7, "2026-03-12T14:30:00.000Z"]]);
});

test.each([
  [{ country: "GB" }, "Europe/London"],
  [{ country: "de" }, "Europe/Berlin"],
  [{ country: "US", city: "Los Angeles" }, "America/Los_Angeles"],
  [{ country: "US", city: "Los Angeles, CA 90015" }, "America/Los_Angeles"],
  [{ country: "US", city: "Los Angeles, USA" }, "America/Los_Angeles"],
  [{ country: "US", city: "Fresno", state: "California" }, "America/Los_Angeles"],
  [{ country: "US", city: "Portland, Oregon" }, "America/Los_Angeles"],
  [{ country: "US", city: "Austin, TX" }, "America/Chicago"],
  [{ country: "CA", city: "Montréal" }, "America/Toronto"],
  [{ country: "CA", state: "AB" }, "America/Edmonton"],
  [{ country: "AU", city: "Perth" }, "Australia/Perth"],
  [{ country: "ES", city: "Barcelona, Catalonia" }, "Europe/Madrid"],
])("knows the time zone of %j", (place, zone) => expect(buyerTimeZone(place)).toBe(zone));

test.each([
  {}, { country: null, city: null }, { country: "US" }, { country: "US", city: "Portland" }, { country: "US", state: "TX" },
  { country: "US", city: "Washington" }, { country: "US", city: "Denver, NC" }, { country: "ES" }, { country: "RU", city: "Moscow" },
  { city: "Los Angeles" }, { country: "constructor" }, { country: "US", city: "constructor", state: "constructor" },
])("uses New York when unsure: %j", (place) => expect(buyerTimeZone(place)).toBe("America/New_York"));
