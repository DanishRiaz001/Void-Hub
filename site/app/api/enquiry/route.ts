/**
 * Receives the quote form and the quick message form.
 *
 * Connected: the enquiry is written to VOID HUB's database through the
 * function `submit_website_enquiry`, using only the public anon key. The
 * database checks the fields again and decides what is stored.
 * Not connected: nothing is stored or sent, and the reply says so.
 */
import { after } from "next/server";
import { EnquirySchema, type Enquiry, type EnquiryResult } from "@/lib/enquiry";

const MAX_BODY = 64 * 1024;
const MIN_FILL_MS = 3000;

const FIELD_IDS: Record<string, string> = { message: "cmsg" };
const fieldId = (kind: string, key: string) =>
  kind === "message" ? FIELD_IDS[key] ?? (key === "name" ? "cname" : key === "email" ? "cemail" : key) : key;

const reply = (r: EnquiryResult, status = 200) => Response.json(r, { status, headers: { "Cache-Control": "no-store" } });

async function verifyTurnstile(token: string | undefined, ip: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean };
  return data.success === true;
}

function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const workspace = process.env.VOID_WORKSPACE_ID?.trim();
  return url && key && workspace ? { url, key, workspace } : null;
}

async function alertOwner(e: Enquiry, reference: string) {
  const key = process.env.RESEND_API_KEY, to = process.env.ENQUIRY_ALERT_TO, from = process.env.ENQUIRY_ALERT_FROM;
  if (!key || !to || !from) return;
  const lines = e.kind === "quote"
    ? [`${e.name}, ${e.company} (${e.country})`, `Wants: ${e.need}`, e.styles.length ? `Styles: ${e.styles.map((s) => s.name).join(", ")}` : "", e.quantity ? `Quantity: ${e.quantity}` : "", e.timing ? `When: ${e.timing}` : "", e.files.length ? `Files: ${e.files.length}` : ""]
    : [`${e.name}`, e.message.slice(0, 500)];
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from, to,
      subject: `New website ${e.kind === "quote" ? "quote request" : "message"} ${reference}`,
      text: `${lines.filter(Boolean).join("\n")}\n\nOpen VOID HUB to reply. Reference ${reference}.`,
    }),
  }).catch(() => undefined);
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply({ ok: false, message: "That is more text than we can take in one go. Please shorten your notes." }, 413);

  let json: unknown;
  try { json = JSON.parse(raw); } catch { return reply({ ok: false, message: "Please try again." }, 400); }

  const parsed = EnquirySchema.safeParse(json);
  if (!parsed.success) {
    const kind = typeof json === "object" && json && "kind" in json ? String((json as { kind: unknown }).kind) : "quote";
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !errors[fieldId(kind, key)]) errors[fieldId(kind, key)] = issue.message.startsWith("Please") ? issue.message : "Please check this field.";
    }
    return reply({ ok: false, errors, message: "Some details need another look." }, 422);
  }
  const e = parsed.data;

  // Quiet spam checks: a hidden field people never see, and forms filled faster than a person can.
  if (e.trap || (e.startedAt && Date.now() - e.startedAt < MIN_FILL_MS)) {
    return reply({ ok: false, message: "Please try again in a moment." }, 400);
  }
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  if (!(await verifyTurnstile(e.turnstile, ip))) {
    return reply({ ok: false, message: "Please complete the spam check and send again." }, 400);
  }

  const db = supabase();
  if (!db) return reply({ ok: true, saved: false, reason: "test-mode" });

  const { turnstile: _t, trap: _x, startedAt: _s, ...payload } = e;
  const res = await fetch(`${db.url}/rest/v1/rpc/submit_website_enquiry`, {
    method: "POST",
    headers: { apikey: db.key, Authorization: `Bearer ${db.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_workspace: db.workspace, p_enquiry: { ...payload, user_agent: req.headers.get("user-agent")?.slice(0, 300) ?? null } }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("submit_website_enquiry failed", res.status, detail.slice(0, 300));
    const tooMany = detail.includes("too_many_enquiries");
    return reply({ ok: false, message: tooMany ? "We already have several requests from this email today. We will answer those first." : "We could not save your request just now. Please try again, or email us." }, tooMany ? 429 : 502);
  }
  const reference = String(await res.json()).slice(0, 40);
  after(() => alertOwner(e, reference));
  return reply({ ok: true, saved: true, reference });
}
