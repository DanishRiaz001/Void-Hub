export { answerIdFor, draftAnswers } from "./answers";
export { createFakeMailbox, fakeMailbox, type FakeMailbox } from "./fake";
export { dropLateFollowUps, followUpPlan, prepareFollowUps, type FollowUpResult } from "./follow-ups";
export { createGmailMailbox, gmailScopes, type GmailSettings } from "./gmail";
export { getMailbox, mailboxStatus, sendTestEmail, type MailboxStatus, type TestEmailResult } from "./mailbox";
export { readInbox, type InboxResult } from "./read-inbox";
export { chooseRecipient, cleanAddress, type Recipient } from "./recipient";
export type { MailOptions } from "./records";
export { holdUntilBuyersAreOpen, markStuckMessages, sendNext, type SendResult } from "./send";
export {
  MailRefusedError, MailUncertainError,
  type Inbox, type IncomingEmail, type Mailbox, type MailRef, type MailTransport, type OutgoingEmail, type SentEmail, type ThreadRef,
} from "./types";
