type Kind = "leads" | "messages" | "sent" | "replies" | "quotes";

export type TodayNumbers = {
  replies: number;
  reply_labels: Record<string, number>;
  drafts: number;
  quotes: number;
  quote_items: { quantity: number; product: string | null }[];
  stages: Record<string, number>;
  done: { kind: Kind; total: number; last_at: string }[];
  unknown_sends: number;
  failed_sends: number;
  failed_jobs: Record<string, number>;
};

export type Job = { key: string; total: number; title: string; detail: string; href: string; button: string };
export type Problem = { key: string; text: string; href: string; button: string };

const small = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const number = new Intl.NumberFormat("en-US");

export const showNumber = (value: number) => number.format(value);
export const amount = (value: number, one: string, many = `${one}s`) => `${showNumber(value)} ${value === 1 ? one : many}`;

export function joinWords(words: string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

export function headline(jobs: number): string {
  return `${small[jobs] ?? showNumber(jobs)} ${jobs === 1 ? "job needs" : "jobs need"} you today`;
}

const labelWords: [string, string, string][] = [
  ["interested", "is interested", "are interested"],
  ["question", "has a question", "have a question"],
  ["later", "says later", "say later"],
  ["not_interested", "says no", "say no"],
  ["unsorted", "is not sorted yet", "are not sorted yet"],
];

function replyDetail(labels: Record<string, number>): string {
  return labelWords
    .filter(([label]) => labels[label])
    .map(([label, one, many]) => `${small[labels[label]] ?? showNumber(labels[label])} ${labels[label] === 1 ? one : many}.`)
    .join(" ");
}

function quoteDetail({ quotes, quote_items }: TodayNumbers): string {
  const items = quote_items.map(({ quantity, product }) => `${showNumber(quantity)} × ${product ?? "no product yet"}`);
  const more = quotes - quote_items.length;
  return `${joinWords(more > 0 ? [...items, `${showNumber(more)} more`] : items)}.`;
}

export function listJobs(numbers: TodayNumbers): Job[] {
  const { replies, drafts, quotes } = numbers;
  return [
    {
      key: "replies",
      total: replies,
      title: replies === 1 ? "Buyer has replied" : "Buyers have replied",
      detail: replies ? replyDetail(numbers.reply_labels) : "No reply is waiting for you.",
      href: "/messages?tab=replies",
      button: "Answer replies",
    },
    {
      key: "drafts",
      total: drafts,
      title: drafts === 1 ? "Message is ready to check" : "Messages are ready to check",
      detail: "Nothing is sent until you approve it.",
      href: "/messages",
      button: "Check messages",
    },
    {
      key: "quotes",
      total: quotes,
      title: quotes === 1 ? "Quote needs your price" : "Quotes need your price",
      detail: quotes ? quoteDetail(numbers) : "No quote is waiting for a price.",
      href: "/orders",
      button: "Confirm quotes",
    },
  ];
}

const doneWords: Record<Kind, (total: number) => string> = {
  leads: (total) => `Added ${amount(total, "lead")}`,
  messages: (total) => `Wrote ${amount(total, "message")}`,
  sent: (total) => `Sent ${amount(total, "email")}`,
  replies: (total) => `Got ${amount(total, "reply", "replies")}`,
  quotes: (total) => `Confirmed ${amount(total, "quote")}`,
};

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });

export const listDone = ({ done }: TodayNumbers) =>
  done.map(({ kind, total, last_at }) => ({ kind, time: clock.format(new Date(last_at)), text: doneWords[kind](total) }));

const jobProblems: Record<string, [one: string, many: string, href: string, button: string]> = {
  run_search: ["search failed", "searches failed", "/find-buyers", "Open Find buyers"],
  read_website: ["website could not be read", "websites could not be read", "/find-buyers", "Open Find buyers"],
  score_company: ["company could not be scored", "companies could not be scored", "/find-buyers", "Open Find buyers"],
  write_draft: ["message could not be written", "messages could not be written", "/messages", "Open Messages"],
  read_inbox: ["check of the inbox failed", "checks of the inbox failed", "/settings", "Open Settings"],
  send_messages: ["round of sending failed", "rounds of sending failed", "/messages", "Open Messages"],
  prepare_follow_ups: ["round of follow-ups could not be written", "rounds of follow-ups could not be written", "/messages", "Open Messages"],
  remind_orders: ["check of your orders failed", "checks of your orders failed", "/orders", "Open Orders"],
};

type Setup = { hasSender: boolean; practice: boolean; missing: string[] };

export function listProblems(numbers: TodayNumbers, { hasSender, practice, missing }: Setup): Problem[] {
  const problems: Problem[] = [];
  const toMessages = { href: "/messages", button: "Open Messages" };
  const toSettings = { href: "/settings", button: "Open Settings" };
  if (numbers.unknown_sends) {
    problems.push({
      key: "unknown_sends",
      text: `${amount(numbers.unknown_sends, "email")} may or may not have left. Look in the mailbox.`,
      ...toMessages,
    });
  }
  if (numbers.failed_sends) {
    problems.push({ key: "failed_sends", text: `${amount(numbers.failed_sends, "email")} could not be sent.`, ...toMessages });
  }
  for (const [type, total] of Object.entries(numbers.failed_jobs)) {
    const [one, many, href, button] = jobProblems[type] ?? ["task failed", "tasks failed", "/settings", "Open Settings"];
    problems.push({ key: type, text: `${amount(total, one, many)}.`, href, button });
  }
  if (!hasSender) {
    problems.push({ key: "sender", text: "The sender name or postal address is missing. Nothing can be sent.", ...toSettings });
  }
  if (practice) {
    problems.push({ key: "practice", text: "Practice services are on. Search results and AI texts are made up.", ...toSettings });
  } else if (missing.length) {
    problems.push({ key: "services", text: `Not connected: ${joinWords(missing.map((name) => name.toLowerCase().replace("ai ", "AI ")))}.`, ...toSettings });
  }
  return problems;
}
