/**
 * Where the catalogue comes from.
 *
 * Connected (Supabase settings present): products and certificates come from
 * VOID HUB through the database function `website_catalogue`, which returns
 * only the columns meant for buyers. The result is cached and refreshed when
 * VOID HUB calls /api/revalidate after a save, or at the latest every hour.
 *
 * Not connected: the sample catalogue in lib/data.ts is used.
 */
import { z } from "zod";
import { CERTIFICATES, LINE_DRAWING, SAMPLE_PRODUCTS, isLine } from "./data";
import { safeHex } from "./art";
import type { Catalogue, Certificate, LineId, OptionKey, Product } from "./types";

export const CATALOGUE_TAG = "catalogue";

const OPTION_KEYS = ["label", "print", "thread", "drop", "ruler", "box", "num", "laser", "shield", "fabric"] as const;

const RemoteProduct = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  line: z.string(),
  name: z.string().min(1).max(120),
  summary: z.string().max(400).default(""),
  colours: z.array(z.string()).max(12).default([]),
  specs: z.array(z.tuple([z.string().max(40), z.string().max(200)])).max(16).default([]),
  options: z.array(z.string()).max(12).default([]),
  photo_paths: z.array(z.string().regex(/^[\w-]+(\/[\w.-]+)+$/).max(300)).max(12).default([]),
  drawing: z.unknown().nullish(),
  moq: z.number().int().positive().nullish(),
  sample_days: z.number().int().positive().nullish(),
  bulk_weeks: z.number().int().positive().nullish(),
  price_guide: z.array(z.object({ from_qty: z.number().int().positive(), price: z.string().max(40) })).max(6).default([]),
});

const RemoteCert = z.object({
  name: z.string().min(1).max(120),
  lines: z.array(z.string()).default([]),
  what: z.string().max(400).default(""),
  for_whom: z.string().max(120).default(""),
  number: z.string().max(80).nullish(),
  issuer: z.string().max(120).nullish(),
  valid_until: z.string().max(20).nullish(),
  verify_url: z.url().nullish(),
});

const Remote = z.object({
  products: z.array(z.unknown()).default([]),
  certificates: z.array(z.unknown()).default([]),
});

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const workspace = process.env.VOID_WORKSPACE_ID?.trim();
  return url && key && workspace ? { url: url.replace(/\/+$/, ""), key, workspace } : null;
}

export const isConnected = () => config() !== null;

function toProduct(raw: unknown, base: string): Product | null {
  const r = RemoteProduct.safeParse(raw);
  if (!r.success || !isLine(r.data.line)) return null;
  const p = r.data;
  const line = p.line as LineId;
  const colours = p.colours.map((c) => safeHex(c, "")).filter(Boolean);
  const drawing = (p.drawing && typeof p.drawing === "object" && "t" in p.drawing ? p.drawing : LINE_DRAWING[line]) as Product["drawing"];
  return {
    slug: p.slug, line, name: p.name, summary: p.summary,
    drawing,
    colours: colours.length ? colours : ["#8e9196"],
    specs: p.specs,
    options: p.options.filter((o): o is OptionKey => (OPTION_KEYS as readonly string[]).includes(o)),
    photos: p.photo_paths.map((path) => `${base}/storage/v1/object/public/website-photos/${path.split("/").map(encodeURIComponent).join("/")}`),
    moq: p.moq ?? null, sampleDays: p.sample_days ?? null, bulkWeeks: p.bulk_weeks ?? null,
    priceGuide: p.price_guide.map((s) => ({ fromQty: s.from_qty, price: s.price })),
  };
}

function toCert(raw: unknown): Certificate | null {
  const r = RemoteCert.safeParse(raw);
  if (!r.success) return null;
  const c = r.data;
  return {
    name: c.name, lines: c.lines.filter(isLine), what: c.what, forWhom: c.for_whom,
    number: c.number ?? null, issuer: c.issuer ?? null, validUntil: c.valid_until ?? null,
    verifyUrl: c.verify_url && c.verify_url.startsWith("https://") ? c.verify_url : null,
  };
}

export async function getCatalogue(): Promise<Catalogue> {
  const cfg = config();
  if (!cfg) return { products: SAMPLE_PRODUCTS, certificates: CERTIFICATES, source: "sample" };

  const res = await fetch(
    `${cfg.url}/rest/v1/rpc/website_catalogue?p_workspace=${encodeURIComponent(cfg.workspace)}`,
    {
      headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, Accept: "application/json" },
      next: { tags: [CATALOGUE_TAG], revalidate: 3600 },
    },
  );
  // Failing loudly keeps the last good page online instead of caching an empty catalogue.
  if (!res.ok) throw new Error(`Catalogue request failed with ${res.status}`);
  const data = Remote.parse(await res.json());
  return {
    products: data.products.map((p) => toProduct(p, cfg.url)).filter((p): p is Product => p !== null),
    certificates: data.certificates.map(toCert).filter((c): c is Certificate => c !== null),
    source: "void-hub",
  };
}

export async function getProduct(slug: string) {
  const { products } = await getCatalogue();
  return products.find((p) => p.slug === slug) ?? null;
}
