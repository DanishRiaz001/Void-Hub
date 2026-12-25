import { unsubscribeHeaders } from "@/lib/stop-link/email-parts";
import { cleanAddress } from "./recipient";
import { MailRefusedError, type OutgoingEmail } from "./types";

const messageIdShape = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,900}>$/;

function header(name: string, value: string): string {
  if (/[\x00-\x1f\x7f]/.test(value.replaceAll("\r\n ", " "))) {
    throw new MailRefusedError(`The ${name} line has a character that is not allowed.`);
  }
  return `${name}: ${value}`;
}

export function encodeWords(value: string): string {
  const chunks: string[] = [];
  let chunk = "";
  for (const character of value) {
    if (Buffer.byteLength(chunk + character) > 45) {
      chunks.push(chunk);
      chunk = "";
    }
    chunk += character;
  }
  if (chunk) chunks.push(chunk);
  return chunks.map((part) => `=?UTF-8?B?${Buffer.from(part).toString("base64")}?=`).join("\r\n ");
}

function plainText(value: string, what: string): string {
  const text = value.trim();
  if (!text) throw new MailRefusedError(`The ${what} is empty.`);
  if (/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(text)) throw new MailRefusedError(`The ${what} must be one line of plain text.`);
  return text;
}

function encodeSubject(value: string): string {
  const text = plainText(value, "subject");
  return /^[\x20-\x7e]{1,60}$/.test(text) && !text.includes("=?") ? text : encodeWords(text);
}

function encodeName(value: string): string {
  const text = plainText(value, "sender name");
  return /^[A-Za-z0-9 ]{1,60}$/.test(text) ? `"${text}"` : encodeWords(text);
}

export function buildMime(email: OutgoingEmail & { fromAddress: string }): string {
  const to = cleanAddress(email.to);
  const from = cleanAddress(email.fromAddress);
  if (!to || !from) throw new MailRefusedError("The email address is not valid.");
  const lines = [
    header("From", `${encodeName(email.fromName)} <${from}>`),
    header("To", to),
    header("Subject", encodeSubject(email.subject)),
  ];
  if (email.thread) {
    const { inReplyTo, references } = email.thread;
    if (![inReplyTo, ...references].every((id) => messageIdShape.test(id))) {
      throw new MailRefusedError("The earlier email has an unusual id, so this one cannot join it.");
    }
    const chain = [...new Set([...references, inReplyTo])].join("\r\n ");
    lines.push(header("In-Reply-To", inReplyTo), header("References", chain));
  }
  if (email.unsubscribeUrl) {
    for (const [name, value] of Object.entries(unsubscribeHeaders(email.unsubscribeUrl))) lines.push(header(name, value));
  }
  lines.push("MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64");
  const body = Buffer.from(email.text.replace(/\r\n?|\n/g, "\r\n")).toString("base64");
  return `${lines.join("\r\n")}\r\n\r\n${body.replace(/.{76}(?=.)/g, "$&\r\n")}\r\n`;
}
