export type ThreadRef = { threadId: string; inReplyTo: string; references: string[] };

export type OutgoingEmail = {
  to: string;
  fromName: string;
  subject: string;
  text: string;
  thread: ThreadRef | null;
  unsubscribeUrl: string | null;
};

export type SentEmail = { messageId: string; threadId: string };

export interface MailTransport {
  /** Fails when the mailbox cannot be used. Called before a message is claimed. */
  check(): Promise<{ address: string }>;
  /** Everything that must happen before sending. `replyTo` is the mailbox id of the email being continued. */
  prepare(replyTo: string | null): Promise<ThreadRef | null>;
  /** Tries once. MailRefusedError means it was certainly not sent. Any other error means nobody knows. */
  send(email: OutgoingEmail): Promise<SentEmail>;
}

export type MailRef = { id: string; threadId: string };

export type IncomingEmail = MailRef & {
  from: string;
  subject: string;
  text: string;
  receivedAt: Date;
  isOurs: boolean;
  isAutomatic: boolean;
  /** Written by a mail server: a returned email, a delay notice or a read receipt. */
  isReport: boolean;
  /** The message/delivery-status part of a real delivery report. */
  deliveryStatus: string | null;
};

export interface Inbox {
  list(since: Date): Promise<MailRef[]>;
  read(id: string): Promise<IncomingEmail | null>;
}

export type Mailbox = { transport: MailTransport; inbox: Inbox };

export class MailRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailRefusedError";
  }
}

export class MailUncertainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailUncertainError";
  }
}
