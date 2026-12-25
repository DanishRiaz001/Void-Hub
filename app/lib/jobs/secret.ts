import { createHash, timingSafeEqual } from "node:crypto";

export const shortestSecret = 32;

const digest = (text: string) => createHash("sha256").update(text).digest();

export function mayCallWorker(authorization: string | null, secret = process.env.CRON_SECRET): boolean {
  const expected = secret?.trim() ?? "";
  if (expected.length < shortestSecret) return false;
  return timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${expected}`));
}
