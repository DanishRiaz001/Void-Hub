// @vitest-environment node
import { expect, test } from "vitest";
import { dailyJobs, lastTimeInPakistan, regularJobs, scoutJobs } from "@/lib/jobs/schedule";

const keys = (at: string) => dailyJobs(new Date(at)).map(({ dedupe_key }) => dedupe_key);

test("09:00 in Pakistan is 04:00 UTC", () => {
  expect(lastTimeInPakistan(new Date("2026-12-24T04:00:00Z"), 9).toISOString()).toBe("2026-12-24T04:00:00.000Z");
  expect(lastTimeInPakistan(new Date("2026-12-24T03:59:59Z"), 9).toISOString()).toBe("2026-12-23T04:00:00.000Z");
});

test("the day changes at midnight in Pakistan, not in London", () => {
  expect(lastTimeInPakistan(new Date("2026-12-24T20:00:00Z"), 0, 30).toISOString()).toBe("2026-12-24T19:30:00.000Z");
});

test("follow-ups come at 08:00 and order reminders at 08:30, once a day", () => {
  expect(keys("2026-12-24T02:59:00Z")).toEqual(["prepare_follow_ups:2026-12-23", "remind_orders:2026-12-23"]);
  expect(keys("2026-12-24T03:00:00Z")).toEqual(["prepare_follow_ups:2026-12-24", "remind_orders:2026-12-23"]);
  expect(keys("2026-12-24T03:30:00Z")).toEqual(["prepare_follow_ups:2026-12-24", "remind_orders:2026-12-24"]);
  expect(keys("2026-12-24T15:00:00Z")).toEqual(keys("2026-12-24T03:30:00Z"));
});

test("sending is planned only when it is switched on", () => {
  expect(regularJobs("off").map(({ type }) => type)).toEqual(["read_inbox"]);
  expect(regularJobs("test").map(({ type }) => type)).toEqual(["send_messages", "read_inbox"]);
});

test("the scout looks once every hour, counted in Pakistan time", () => {
  const key = (at: string) => scoutJobs(new Date(at))[0].dedupe_key;
  expect(key("2026-12-24T18:59:59Z")).toBe("scout:2026-12-24T23");
  expect(key("2026-12-24T19:00:00Z")).toBe("scout:2026-12-25T00");
  expect(key("2026-12-24T19:59:00Z")).toBe(key("2026-12-24T19:00:00Z"));
});
