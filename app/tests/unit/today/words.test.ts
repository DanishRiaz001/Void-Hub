import { expect, test } from "vitest";
import { headline, joinWords, listDone, listJobs, listProblems, type TodayNumbers } from "@/lib/today/words";

const empty: TodayNumbers = {
  replies: 0, reply_labels: {}, drafts: 0, quotes: 0, quote_items: [], stages: {}, done: [],
  unknown_sends: 0, failed_sends: 0, failed_jobs: {},
};
const ready = { hasSender: true, practice: false, missing: [] };

test.each([
  [0, "No jobs need you today"],
  [1, "One job needs you today"],
  [2, "Two jobs need you today"],
  [3, "Three jobs need you today"],
  [12, "12 jobs need you today"],
])("the headline for %i", (jobs, words) => expect(headline(jobs)).toBe(words));

test("words are joined with commas and one 'and'", () => {
  expect([[], ["a"], ["a", "b"], ["a", "b", "c"]].map(joinWords)).toEqual(["", "a", "a and b", "a, b and c"]);
});

test("jobs use the right words for none, one and many", () => {
  expect(listJobs(empty).map(({ detail }) => detail)).toEqual([
    "No reply is waiting for you.",
    "Nothing is sent until you approve it.",
    "No quote is waiting for a price.",
  ]);
  const one = { ...empty, replies: 1, reply_labels: { question: 1 }, drafts: 1, quotes: 1, quote_items: [{ quantity: 150, product: "Hoodie" }] };
  expect(listJobs(one)).toMatchObject([
    { title: "Buyer has replied", detail: "One has a question." },
    { title: "Message is ready to check" },
    { title: "Quote needs your price", detail: "150 × Hoodie." },
  ]);
  const many = {
    ...empty, replies: 14, reply_labels: { interested: 2, unsorted: 12 }, drafts: 1200, quotes: 4,
    quote_items: [{ quantity: 1500, product: "Hoodie" }, { quantity: 80, product: null }],
  };
  expect(listJobs(many)).toMatchObject([
    { title: "Buyers have replied", detail: "Two are interested. 12 are not sorted yet.", href: "/messages?tab=replies" },
    { title: "Messages are ready to check", total: 1200, href: "/messages" },
    { title: "Quotes need your price", detail: "1,500 × Hoodie, 80 × no product yet and 2 more.", href: "/orders" },
  ]);
});

test("work done shows Pakistan time", () => {
  const done = [
    { kind: "sent" as const, total: 1, last_at: "2026-12-24T04:05:00Z" },
    { kind: "replies" as const, total: 2, last_at: "2026-12-24T05:00:00Z" },
  ];
  expect(listDone({ ...empty, done })).toEqual([
    { kind: "sent", time: "09:05", text: "Sent 1 email" },
    { kind: "replies", time: "10:00", text: "Got 2 replies" },
  ]);
});

test("problems open the right screen, and a clean workspace has none", () => {
  expect(listProblems(empty, ready)).toEqual([]);
  const numbers = { ...empty, unknown_sends: 1, failed_sends: 2, failed_jobs: { run_search: 1, write_draft: 3, new_kind: 1 } };
  expect(listProblems(numbers, { hasSender: false, practice: false, missing: ["Mailbox", "AI writer"] })).toMatchObject([
    { text: "1 email may or may not have left. Look in the mailbox.", href: "/messages" },
    { text: "2 emails could not be sent.", href: "/messages" },
    { text: "1 search failed.", href: "/find-buyers" },
    { text: "3 messages could not be written.", href: "/messages" },
    { text: "1 task failed.", href: "/settings" },
    { text: "The sender name or postal address is missing. Nothing can be sent.", href: "/settings" },
    { text: "Not connected: mailbox and AI writer.", href: "/settings" },
  ]);
  expect(listProblems(empty, { ...ready, practice: true, missing: ["Mailbox"] }).map(({ key }) => key)).toEqual(["practice"]);
});
