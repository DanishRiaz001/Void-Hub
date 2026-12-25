/**
 * VOID HUB calls this after a product or certificate is saved, so the
 * catalogue shows the change on the next visit.
 *   POST /api/revalidate   with header  Authorization: Bearer <REVALIDATE_SECRET>
 */
import { revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { CATALOGUE_TAG } from "@/lib/catalogue";

function same(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 16 || !same(given, secret)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  revalidateTag(CATALOGUE_TAG, "max");
  return Response.json({ ok: true, revalidated: CATALOGUE_TAG });
}
