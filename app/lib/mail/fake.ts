import { randomUUID } from "node:crypto";
import { buildMime } from "./mime";
import {
  MailRefusedError, MailUncertainError, type IncomingEmail, type Mailbox, type OutgoingEmail, type SentEmail,
} from "./types";

export const fakeMailboxAddress = "sales@void-hub.example";

export type FakeSent = OutgoingEmail & SentEmail & { mime: string };
export type FakeMailbox = Mailbox & {
  sent: FakeSent[];
  attempts: number;
  mail: IncomingEmail[];
  /** "timeout" keeps the email, as a real server may: it went out, but no answer came back. */
  problem: "refuse" | "timeout" | null;
  /** Runs after a message is claimed and before the last checks. */
  beforeSend: (() => Promise<void>) | null;
  receive: (email: Partial<IncomingEmail> & { from: string; text: string }) => IncomingEmail;
};

export function createFakeMailbox(): FakeMailbox {
  const box: FakeMailbox = {
    sent: [],
    attempts: 0,
    mail: [],
    problem: null,
    beforeSend: null,
    receive(email) {
      const received: IncomingEmail = {
        id: `in-${randomUUID()}`,
        threadId: `thread-${randomUUID()}`,
        subject: "",
        receivedAt: new Date(),
        isOurs: email.from === fakeMailboxAddress,
        isAutomatic: false,
        isReport: false,
        deliveryStatus: null,
        ...email,
      };
      box.mail.push(received);
      return received;
    },
    transport: {
      check: async () => ({ address: fakeMailboxAddress }),
      async prepare(replyTo) {
        await box.beforeSend?.();
        if (replyTo === null) return null;
        const earlier =
          box.sent.find(({ messageId }) => messageId === replyTo)?.threadId ?? box.mail.find(({ id }) => id === replyTo)?.threadId;
        if (!earlier) throw new MailRefusedError("The earlier email is not in the mailbox, so this one cannot join it.");
        return { threadId: earlier, inReplyTo: `<${replyTo}@fake.example>`, references: [] };
      },
      async send(email) {
        box.attempts += 1;
        const mime = buildMime({ ...email, fromAddress: fakeMailboxAddress });
        if (box.problem === "refuse") throw new MailRefusedError("Gmail refused the email (400).");
        const result = { messageId: `out-${randomUUID()}`, threadId: email.thread?.threadId ?? `thread-${randomUUID()}` };
        box.sent.push({ ...email, ...result, mime });
        if (box.problem === "timeout") throw new MailUncertainError("The connection to Gmail broke while sending.");
        return result;
      },
    },
    inbox: {
      list: async (since) => box.mail.filter(({ receivedAt }) => receivedAt >= since).map(({ id, threadId }) => ({ id, threadId })),
      read: async (id) => box.mail.find((email) => email.id === id) ?? null,
    },
  };
  return box;
}

const shared = globalThis as typeof globalThis & { voidHubFakeMailbox?: FakeMailbox };

export function fakeMailbox(): FakeMailbox {
  return (shared.voidHubFakeMailbox ??= createFakeMailbox());
}
