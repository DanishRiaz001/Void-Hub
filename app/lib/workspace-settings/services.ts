import "server-only";
import { cleanAddress } from "@/lib/mail/recipient";

/** An optional service is not missing when it is not connected: the app works without it. */
export type Service = { name: string; connected: boolean; optional?: boolean };

const has = (...names: string[]) => names.every((name) => process.env[name]?.trim());

export const practiceIsOn = () => process.env.USE_FAKES?.trim() === "true";
export const mailboxIsConnected = () =>
  !practiceIsOn() && has("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN");
export const hasTestInbox = () => cleanAddress(process.env.TEST_INBOX) !== null;

export function stopLinkIsReady(): boolean {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const site = process.env.SITE_URL?.trim() || (host ? `https://${host}` : "");
  const hasSite = URL.canParse(site) && new URL(site).protocol === "https:";
  return hasSite && (process.env.STOP_LINK_SECRET?.trim().length ?? 0) >= 32;
}

export function listServices(): Service[] {
  const real = !practiceIsOn();
  return [
    { name: "Mailbox", connected: mailboxIsConnected() },
    { name: "Test inbox", connected: hasTestInbox() },
    { name: "Web search", connected: real && (has("SERPER_API_KEY") || has("BRAVE_API_KEY")) },
    // Without Claude the app reads websites and writes and checks emails by its own rules.
    { name: "Claude AI (optional)", connected: real && has("ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING"), optional: true },
  ];
}
