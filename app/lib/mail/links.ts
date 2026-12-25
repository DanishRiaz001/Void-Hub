import "server-only";
import { createStopToken } from "@/lib/stop-link";
import { MailRefusedError } from "./types";

function siteUrl(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const value = process.env.SITE_URL?.trim() || (host ? `https://${host}` : "");
  if (!URL.canParse(value) || new URL(value).protocol !== "https:") {
    throw new MailRefusedError("Missing setting: SITE_URL must be the https address of this website, for the stop link.");
  }
  return new URL(value).origin;
}

export function stopLinks(messageId: string, workspaceId: string): { page: string; oneClick: string } {
  const site = siteUrl();
  let token: string;
  try {
    token = createStopToken({ kind: "message", id: messageId, workspaceId });
  } catch {
    throw new MailRefusedError("The stop link cannot be made. Check the setting STOP_LINK_SECRET.");
  }
  return { page: `${site}/stop/${token}`, oneClick: `${site}/api/stop/${token}` };
}
