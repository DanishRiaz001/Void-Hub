export const tryAgain = "That did not work. Wait a minute and try again.";
export const reload = "Something on this page is out of date. Reload the page and try again.";
export const changed = "The words changed since you opened this message. The new words are shown now. Read them, then approve.";
export const alreadyLeft = "This message has already left, so it cannot change.";
export const notFound = "This message was not found. It may have been removed.";

const databaseMessages: [string, string][] = [
  ["fill in the placeholders", "Fill in the words in square brackets first."],
  ["do not contact", "This buyer is on the do-not-contact list, so this cannot be approved."],
  ["an answer needs a reply", "This does not fit anymore. A first message or follow-up needs a buyer who has not replied, and an answer needs a reply."],
  ["this message has already left", alreadyLeft],
  ["a message cannot go from", alreadyLeft],
  ["approval needs a member", "Only a person who works in this workspace can approve."],
];

export const plainError = (message: string): string =>
  databaseMessages.find(([part]) => message.includes(part))?.[1] ?? tryAgain;
