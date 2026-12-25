import type { ReactNode } from "react";
import { SITE } from "@/content/site";

/** A dashed box marking a detail the owner still has to add. Only shown in preview. */
export function Ph({ children }: { children: ReactNode }) {
  return <span className="ph">{children}</span>;
}

/**
 * Shows a value from content/site.ts or the database. When it is missing,
 * shows a dashed placeholder in preview, or `fallback` once the site is live.
 */
export function Fact({
  v, ph, fallback = "on request", format,
}: {
  v: string | number | null | undefined;
  ph: string;
  fallback?: ReactNode;
  format?: (v: string | number) => ReactNode;
}) {
  if (v !== null && v !== undefined && v !== "") return <>{format ? format(v) : v}</>;
  return SITE.ready ? <>{fallback}</> : <Ph>{ph}</Ph>;
}

/** Renders children only if the owner has confirmed the claim, or as a marked claim in preview. */
export function Claim({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  if (ok === true) return <>{children}</>;
  if (SITE.ready) return null;
  return <>{children} <Ph>Confirm</Ph></>;
}

/** Whether to show a claim: always once confirmed, and marked in preview. */
export const showClaim = (ok: boolean | null) => ok === true || !SITE.ready;

/** The "Confirm" box next to a claim the owner has not confirmed yet. */
export function ConfirmMark({ ok }: { ok: boolean | null }) {
  return ok === true || SITE.ready ? null : <> <Ph>Confirm</Ph></>;
}
