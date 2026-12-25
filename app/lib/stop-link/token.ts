import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export type StopTarget = { kind: "message" | "contact"; id: string; workspaceId: string };

const kindLetters = { message: "m", contact: "c" } as const;
const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const uuidShape = new RegExp(`^${uuid}$`);
const tokenShape = new RegExp(`^(v1\\.([mc])\\.(${uuid})\\.(${uuid}))\\.([A-Za-z0-9_-]{43})$`);

function readSecret(): string {
  const value = process.env.STOP_LINK_SECRET?.trim();
  if (!value) throw new Error("Missing setting: STOP_LINK_SECRET");
  if (value.length < 32) throw new Error("STOP_LINK_SECRET must be at least 32 characters long");
  return value;
}

function sign(content: string, secret: string): string {
  return createHmac("sha256", secret).update(`stop-link:${content}`).digest("base64url");
}

export function createStopToken({ kind, id, workspaceId }: StopTarget): string {
  const ids = [id, workspaceId].map((value) => value.toLowerCase());
  if (!ids.every((value) => uuidShape.test(value))) {
    throw new Error("A stop link needs a message or contact id and a workspace id");
  }
  const content = ["v1", kindLetters[kind], ...ids].join(".");
  return `${content}.${sign(content, readSecret())}`;
}

export function readStopToken(token: unknown): StopTarget | null {
  const secret = readSecret();
  const parts = typeof token === "string" ? tokenShape.exec(token) : null;
  if (!parts) return null;
  const [, content, letter, id, workspaceId, signature] = parts;
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(content, secret)))) return null;
  return { kind: letter === "m" ? "message" : "contact", id, workspaceId };
}
