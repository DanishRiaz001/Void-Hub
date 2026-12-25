import { describe, expect, test } from "vitest";
import { AiError, REPLY_LABELS, sortReply } from "@/lib/ai";
import { fakeAiProvider } from "@/lib/ai/fake";
import { asksToStop, splitReply } from "@/lib/ai/stop-words";
import { scripted } from "./helpers";

const footer = "If you do not want more emails, use this stop link to unsubscribe.";
const question = { label: "question", summary: "The buyer asks about sizes.", asks_for: "other" };

const oneReplyPerLabel = {
  interested: "Sounds good. Please send me a sample.",
  question: "Which sizes do you make?",
  later: "Not right now, please come back in a few months.",
  not_interested: "No thanks, we already have a supplier.",
  stop: "Please remove me from your list.",
  auto_reply: "I am out of office until Monday.",
};

test.each(REPLY_LABELS)("a sample reply is sorted as %s", async (label) => {
  expect((await sortReply({ text: oneReplyPerLabel[label] }, fakeAiProvider)).label).toBe(label);
});

test("what the buyer asks for is returned", async () => {
  expect((await sortReply({ text: "Sounds good, what is the price?" }, fakeAiProvider)).asks_for).toBe("price");
});

describe("the buyer's words", () => {
  test.each([
    "stop", "STOP.", "Please stop", "Stop emailing me", "stop it now", "Unsubscribe", "un-subscribe me please",
    "Remove me", "please remove our address", "Take me off your list", "I want to opt out", "Don't contact me again",
    "Do not email us any more", "Don’t send me these messages", "No more emails please", "Leave us alone",
    "Delete my data", "How do I unsubscribe?", "This is spam", "Please stop, in future use the form",
    "Why don't you stop writing to me", "If you don't stop I will report you", "not interested stop emailing",
    "We can't stop selling these, but please stop writing to us", "Stop everything", "Stop selling to us",
    "You did not unsubscribe me", "I'd like to be removed", "Please remove from list", "We don't want any more of these",
    "Quit emailing me", "No more please", "Bitte abmelden", "Désinscrire",
  ])("mean stop: %s", (text) => expect(asksToStop(text)).toBe(true));

  test.each([
    "We can't stop selling these", "We cannot stop ordering your hoodies", "Our customers never stop asking, and we love that",
    "Stop by our shop in Denver", "We are a one-stop shop", "We had to stop using our old factory",
    "Please don't remove me from the list", "Don't unsubscribe me", "Not interested, thanks", "We'll take this to our team",
    "Can you remove the logo from the sleeve", "We chose two colours from your list", "Please send me a sample",
  ])("do not mean stop: %s", (text) => expect(asksToStop(text)).toBe(false));

  test("unclear cases count as stop on purpose", () => {
    expect(asksToStop("Production had to come to a stop last month")).toBe(true);
    expect(asksToStop("The zipper has a stop at the top")).toBe(true);
  });

  test("our own stop link, quoted back without > marks, is never read as the buyer's own stop", () => {
    const ourLink = "https://void-hub-test.example/stop/v1.m.11111111-1111-1111-1111-111111111111.22222222-2222-2222-2222-222222222222.abc123";
    expect(asksToStop(`Thanks, this looks good. Also saw this at the bottom: ${ourLink}`)).toBe(false);
    const { newText } = splitReply(`On Monday we wrote:\n${ourLink}\n\nThanks, this looks good, please proceed.`);
    expect(asksToStop(newText)).toBe(false);
  });
});

describe("code and AI together", () => {
  test("code says stop, the AI is not needed", async () => {
    const provider = scripted(question);
    expect((await sortReply({ text: "Which sizes? Actually, stop." }, provider)).label).toBe("stop");
    expect(provider.requests).toHaveLength(0);
  });

  test("code says stop while the AI is down or missing", async () => {
    const broken = scripted(new AiError("provider_failed", "down"));
    expect((await sortReply({ text: "Unsubscribe" }, broken)).label).toBe("stop");
  });

  test("the AI says stop in words the code does not know", async () => {
    const answer = { ...question, label: "stop" };
    expect((await sortReply({ text: "Kindly refrain from any further correspondence." }, scripted(answer))).label).toBe("stop");
  });

  test("the AI fails and the code sees no stop: a typed error, not a guess", async () => {
    await expect(sortReply({ text: "Which sizes?" }, scripted({ label: "maybe" }))).rejects.toMatchObject({ code: "invalid_output", task: "sortReply" });
  });

  test("a subject that only says unsubscribe is enough", async () => {
    expect((await sortReply({ subject: "Re: STOP please", text: "" }, scripted(question))).label).toBe("stop");
    expect((await sortReply({ subject: "Re: Hoodies for you", text: "Sizes?" }, scripted(question))).label).toBe("question");
  });
});

describe("quoted mail and our own footer do not count", () => {
  test.each([
    ["marked quote", `Which sizes?\n\nOn Mon, 3 Mar 2025 at 10:00, Sam Carter <sam@maker.example> wrote:\n> Hello\n> ${footer}`],
    ["header on two lines", `Which sizes?\n\nOn Mon, 3 Mar 2025 at 10:00, Sam Carter\n<sam@maker.example> wrote:\n\n> ${footer}`],
    ["Outlook", `Which sizes?\n\nFrom: Sam Carter\nSent: Monday\nTo: Lena\nSubject: Hoodies\n\nHello\n${footer}\n\n> older mail`],
    ["original message line", `Which sizes?\n-----Original Message-----\n${footer}`],
  ])("%s", async (_, text) => {
    const provider = scripted(question);
    expect((await sortReply({ text }, provider)).label).toBe("question");
    expect(provider.requests[0].prompt).toContain('"new_text": "Which sizes?"');
  });

  test("our unmarked footer is recognised when our earlier mail is given", async () => {
    const text = `Which sizes?\n\n${footer}`;
    expect((await sortReply({ text, ourEarlierText: `Hello\n${footer}` }, scripted(question))).label).toBe("question");
    expect((await sortReply({ text }, scripted(question))).label).toBe("stop");
  });

  test("a stop written below a marked quote is still seen", () => {
    const { newText } = splitReply(`On Monday Sam wrote:\n> Hello\n> ${footer}\n\nPlease stop.`);
    expect(newText).toBe("Please stop.");
    expect(asksToStop(newText)).toBe(true);
  });

  test("a line that starts with From: is not taken for quoted mail", () => {
    expect(splitReply("From: our side it is a no\nPlease stop").newText).toContain("Please stop");
  });
});
