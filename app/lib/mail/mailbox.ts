import "server-only";
import { fakesAreOn } from "@/lib/search/use-fakes";
import { deliver } from "./deliver";
import { fakeMailbox } from "./fake";
import { createGmailMailbox } from "./gmail";
import { MailRefusedError, type Mailbox } from "./types";

let gmail: { key: string; mailbox: Mailbox } | null = null;

export function getMailbox(): Mailbox {
  if (fakesAreOn()) return fakeMailbox();
  const names = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] as const;
  const [clientId, clientSecret, refreshToken] = names.map((name) => {
    const value = process.env[name]?.trim();
    if (!value) throw new MailRefusedError(`Missing setting: ${name}`);
    return value;
  });
  const key = JSON.stringify([clientId, clientSecret, refreshToken]);
  if (gmail?.key !== key) gmail = { key, mailbox: createGmailMailbox({ clientId, clientSecret, refreshToken }) };
  return gmail.mailbox;
}

export type MailboxStatus = { connected: true; address: string } | { connected: false; reason: string };

export async function mailboxStatus(mailbox?: Mailbox): Promise<MailboxStatus> {
  try {
    const { address } = await (mailbox ?? getMailbox()).transport.check();
    return { connected: true, address };
  } catch (error) {
    return { connected: false, reason: error instanceof MailRefusedError ? error.message : "The mailbox cannot be used." };
  }
}

export type TestEmailResult = { outcome: "sent" } | { outcome: "failed" | "needs_check"; reason: string };

/** The button in Settings. It always goes to TEST_INBOX, whatever the sending mode is. */
export async function sendTestEmail(senderName: string, mailbox?: Mailbox): Promise<TestEmailResult> {
  try {
    const { transport } = mailbox ?? getMailbox();
    await transport.check();
    await deliver(transport, {
      mode: "test",
      buyer: null,
      fromName: senderName.trim() || "VOID HUB",
      subject: "VOID HUB test email",
      text: "This is a test email from VOID HUB. Your mailbox is connected and can send.\n",
      thread: null,
      unsubscribeUrl: null,
    });
    return { outcome: "sent" };
  } catch (error) {
    if (error instanceof MailRefusedError) return { outcome: "failed", reason: error.message };
    return { outcome: "needs_check", reason: "It is not known whether the test email was sent. Look in the test inbox." };
  }
}
