import "server-only";
import { csvLimits } from "@/lib/csv";
import { type Prepared, prepareImport } from "./prepare";

const tooBig = "This file is too big. The limit is 5 MB. Split it into smaller files.";
const notReadable = "We could not read this file. Choose it again.";

export function privateJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function isFromThisSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}

export async function readImport(request: Request): Promise<Prepared> {
  if (Number(request.headers.get("content-length") ?? 0) > csvLimits.maxBytes + 1024 * 1024) {
    return { ok: false, problem: tooBig };
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return { ok: false, problem: notReadable };
  }
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, problem: "Choose a file first." };
  if (file.size > csvLimits.maxBytes) return { ok: false, problem: tooBig };

  let choices;
  try {
    choices = { match: readJson(form.get("match")), answers: readJson(form.get("answers")) };
  } catch {
    return { ok: false, problem: notReadable };
  }
  return prepareImport(new Uint8Array(await file.arrayBuffer()), choices);
}

function readJson(value: FormDataEntryValue | null): unknown {
  return typeof value === "string" ? JSON.parse(value) : undefined;
}
