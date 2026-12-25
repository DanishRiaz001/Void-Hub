import { chooseRecipient } from "./recipient";
import { MailRefusedError, type MailTransport, type OutgoingEmail, type SentEmail } from "./types";

export type Delivery = Omit<OutgoingEmail, "to"> & { mode: unknown; buyer: string | null };

/** The only caller of transport.send. */
export async function deliver(transport: MailTransport, { mode, buyer, ...email }: Delivery): Promise<SentEmail> {
  const recipient = chooseRecipient({ mode, buyer, testInbox: process.env.TEST_INBOX });
  if (!recipient.ok) throw new MailRefusedError(recipient.reason);
  return transport.send({ ...email, to: recipient.to });
}
