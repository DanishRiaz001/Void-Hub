import { z } from "zod";
import { readHtml } from "@/lib/reader/html";
import { findDeliveryStatus } from "./delivery-status";
import { buildMime } from "./mime";
import { cleanAddress } from "./recipient";
import { MailRefusedError, MailUncertainError, type IncomingEmail, type Mailbox, type MailRef } from "./types";

export const gmailScopes = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
] as const;

export type GmailSettings = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetch?: typeof fetch;
  now?: () => number;
};

const tokenUrl = "https://oauth2.googleapis.com/token";
const base = "https://gmail.googleapis.com/gmail/v1/users/me";
const timeoutMs = 20_000;
const certainRefusals = new Set([400, 401, 403, 404, 413, 429]);

const tokenAnswer = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const refAnswer = z.object({ id: z.string().min(1), threadId: z.string().min(1) });
const listAnswer = z.object({ messages: z.array(refAnswer).optional(), nextPageToken: z.string().optional() });
const headerList = z.array(z.object({ name: z.string(), value: z.string() }));

type Part = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: Part[];
};
const partShape: z.ZodType<Part> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    filename: z.string().optional(),
    headers: headerList.optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(partShape).optional(),
  }),
);
const messageAnswer = refAnswer.extend({
  labelIds: z.array(z.string()).optional(),
  internalDate: z.string().regex(/^\d+$/),
  payload: partShape,
});

const headerOf = (part: Part, name: string) => part.headers?.find((item) => item.name.toLowerCase() === name)?.value ?? "";

function partText(part: Part): string {
  const bytes = Buffer.from(part.body?.data ?? "", "base64url");
  const charset = /charset="?([\w.:-]+)/i.exec(headerOf(part, "content-type"))?.[1] ?? "windows-1252";
  for (const [name, fatal] of [["utf-8", true], [charset, false]] as const) {
    try {
      return new TextDecoder(name, { fatal }).decode(bytes);
    } catch {
      continue;
    }
  }
  return bytes.toString("latin1");
}

function findText(part: Part, type: string): string | null {
  const own = part.mimeType?.toLowerCase() ?? "";
  if (part.filename || own.startsWith("message/")) return null;
  if (own === type && part.body?.data) return partText(part);
  for (const child of part.parts ?? []) {
    const text = findText(child, type);
    if (text !== null) return text;
  }
  return null;
}

export function addressIn(from: string): string {
  return cleanAddress(/<([^<>]*)>\s*$/.exec(from)?.[1] ?? from) ?? "";
}

function isAutomatic(headers: (name: string) => string): boolean {
  const submitted = headers("auto-submitted").trim().toLowerCase();
  return (
    (submitted !== "" && !submitted.startsWith("no")) ||
    headers("x-autoreply") !== "" ||
    headers("x-autorespond") !== "" ||
    /^\s*auto_reply\b/i.test(headers("precedence"))
  );
}

export function createGmailMailbox(settings: GmailSettings): Mailbox {
  const call = settings.fetch ?? fetch;
  const now = settings.now ?? Date.now;
  let token: { value: string; until: number } | null = null;
  let address: string | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.until > now()) return token.value;
    token = null;
    let response: Response;
    try {
      response = await call(tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: settings.clientId,
          client_secret: settings.clientSecret,
          refresh_token: settings.refreshToken,
          grant_type: "refresh_token",
        }),
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new MailRefusedError("Google sign-in could not be reached.");
    }
    if (!response.ok) {
      throw new MailRefusedError(`Google refused the mailbox sign-in (${response.status}). Connect the mailbox again.`);
    }
    const answer = tokenAnswer.safeParse(await response.json().catch(() => null));
    if (!answer.success) throw new MailRefusedError("Google gave an unusable sign-in answer.");
    token = { value: answer.data.access_token, until: now() + (answer.data.expires_in - 120) * 1000 };
    return token.value;
  }

  async function get<T>(path: string, shape: z.ZodType<T>): Promise<T | null> {
    const authorization = `Bearer ${await accessToken()}`;
    let response: Response;
    try {
      response = await call(`${base}${path}`, {
        headers: { Authorization: authorization },
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new MailRefusedError("Gmail could not be reached.");
    }
    if (response.status === 401) token = null;
    if (response.status === 404) return null;
    if (!response.ok) throw new MailRefusedError(`Gmail could not be read (${response.status}).`);
    const answer = shape.safeParse(await response.json().catch(() => null));
    if (!answer.success) throw new MailRefusedError("Gmail gave an unusable answer.");
    return answer.data;
  }

  async function ownAddress(): Promise<string> {
    if (address) return address;
    const profile = await get("/profile", z.object({ emailAddress: z.string() }));
    address = cleanAddress(profile?.emailAddress);
    if (!address) throw new MailRefusedError("Gmail did not say which mailbox this is.");
    return address;
  }

  return {
    transport: {
      async check() {
        await accessToken();
        return { address: await ownAddress() };
      },

      async prepare(replyTo) {
        await accessToken();
        await ownAddress();
        if (replyTo === null) return null;
        const query = new URLSearchParams([
          ["format", "metadata"], ["metadataHeaders", "Message-ID"], ["metadataHeaders", "References"],
        ]);
        const earlier = await get(
          `/messages/${encodeURIComponent(replyTo)}?${query}`,
          refAnswer.extend({ payload: z.object({ headers: headerList.optional() }) }),
        );
        const inReplyTo = earlier ? headerOf(earlier.payload, "message-id").trim() : "";
        if (!earlier || !inReplyTo) {
          throw new MailRefusedError("The earlier email is not in the mailbox, so this one cannot join it.");
        }
        const references = (headerOf(earlier.payload, "references").match(/<[^<>\s]+>/g) ?? []).slice(-20);
        return { threadId: earlier.threadId, inReplyTo, references };
      },

      async send(email) {
        const raw = Buffer.from(buildMime({ ...email, fromAddress: await ownAddress() })).toString("base64url");
        const authorization = `Bearer ${await accessToken()}`;
        let response: Response;
        try {
          response = await call(`${base}/messages/send`, {
            method: "POST",
            headers: { Authorization: authorization, "Content-Type": "application/json" },
            body: JSON.stringify(email.thread ? { raw, threadId: email.thread.threadId } : { raw }),
            redirect: "error",
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch {
          throw new MailUncertainError("The connection to Gmail broke while sending.");
        }
        if (response.status === 401) token = null;
        if (certainRefusals.has(response.status)) throw new MailRefusedError(`Gmail refused the email (${response.status}).`);
        if (!response.ok) throw new MailUncertainError(`Gmail had a problem while sending (${response.status}).`);
        const answer = refAnswer.safeParse(await response.json().catch(() => null));
        if (!answer.success) throw new MailUncertainError("Gmail answered, but did not confirm the email.");
        return { messageId: answer.data.id, threadId: answer.data.threadId };
      },
    },

    inbox: {
      async list(since) {
        const found: MailRef[] = [];
        let page: string | undefined;
        do {
          // Spam is read too: a "stop" that lands there still counts.
          const query = new URLSearchParams({
            q: `after:${Math.floor(since.getTime() / 1000)} -in:sent -in:drafts -in:trash`,
            includeSpamTrash: "true",
            maxResults: "500",
          });
          if (page) query.set("pageToken", page);
          const answer = await get(`/messages?${query}`, listAnswer);
          found.push(...(answer?.messages ?? []));
          page = answer?.nextPageToken;
        } while (page);
        return found.reverse();
      },

      async read(id): Promise<IncomingEmail | null> {
        const path = `/messages/${encodeURIComponent(id)}`;
        const message = await get(`${path}?format=full`, messageAnswer);
        if (!message) return null;
        const { payload, labelIds = [] } = message;
        const headers = (name: string) => headerOf(payload, name);
        const from = addressIn(headers("from"));
        const isReportType = payload.mimeType?.toLowerCase() === "multipart/report";
        const hasStatus =
          isReportType && payload.parts?.some((part) => /^message\/(global-)?delivery-status$/i.test(part.mimeType ?? ""));
        const raw = hasStatus ? await get(`${path}?format=raw`, z.object({ raw: z.string() })) : null;
        return {
          id: message.id,
          threadId: message.threadId,
          from,
          subject: headers("subject"),
          text: findText(payload, "text/plain")?.trim() || readHtml(findText(payload, "text/html") ?? "").text,
          receivedAt: new Date(Number(message.internalDate)),
          isOurs: labelIds.some((label) => label === "SENT" || label === "DRAFT") || from === (await ownAddress()),
          isAutomatic: isAutomatic(headers),
          isReport: isReportType || from.startsWith("mailer-daemon@"),
          deliveryStatus: raw ? findDeliveryStatus(Buffer.from(raw.raw, "base64url").toString("latin1")) : null,
        };
      },
    },
  };
}
