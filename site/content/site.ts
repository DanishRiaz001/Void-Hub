/**
 * Everything about the company that the website shows, in one place.
 *
 * `null` means "not filled in yet". While `ready` is false the site shows a
 * dashed box for each missing detail and asks search engines to stay away.
 * Once you set `ready: true`, missing details read "on request" instead,
 * certificates without a number are hidden, and search engines are let in.
 */
import type { LineId } from "@/lib/types";

type Maybe<T> = T | null;

export const SITE = {
  ready: false,

  name: "VOID SUPPLY CO.",
  legalName: null as Maybe<string>,
  city: null as Maybe<string>,
  address: null as Maybe<string>,
  registration: null as Maybe<string>,
  taxNumber: null as Maybe<string>,
  chamber: null as Maybe<string>,

  founded: null as Maybe<number>,
  teamSize: null as Maybe<number>,
  machines: null as Maybe<number>,
  monthlyCapacity: null as Maybe<string>,

  /** Company-wide defaults. Each product line and product can override them. */
  moq: null as Maybe<number>,
  sampleDays: null as Maybe<number>,
  bulkWeeks: null as Maybe<number>,
  shipping: null as Maybe<string>,
  payment: null as Maybe<string>,
  replyHours: null as Maybe<number>,
  workingHours: null as Maybe<string>,
  aql: null as Maybe<string>,

  sampleCost: null as Maybe<string>,
  sampleCredited: null as Maybe<string>,
  sampleCourierDays: null as Maybe<number>,
  quoteDays: null as Maybe<number>,
  shipDays: null as Maybe<number>,
  /** How far ahead of their launch a buyer should contact you. */
  planAheadWeeks: null as Maybe<number>,

  /** Digits only with country code, for example "923001234567". */
  whatsapp: null as Maybe<string>,
  email: null as Maybe<string>,
  bookingUrl: null as Maybe<string>,
  mapUrl: null as Maybe<string>,

  /** Claims to confirm before launch. Set to true only if they are true. */
  inspectorsWelcome: null as Maybe<boolean>,
  everythingUnderOneRoof: null as Maybe<boolean>,
  noTailoringOrBridal: null as Maybe<boolean>,

  team: [
    { role: "Owner", name: null as Maybe<string>, photo: null as Maybe<string> },
    { role: "Production", name: null as Maybe<string>, photo: null as Maybe<string> },
    { role: "Quality", name: null as Maybe<string>, photo: null as Maybe<string> },
    { role: "Buyer contact", name: null as Maybe<string>, photo: null as Maybe<string> },
  ],

  documents: [
    { name: "Supplier code of conduct", href: null as Maybe<string> },
    { name: "Latest social audit summary", href: null as Maybe<string> },
    { name: "Where your cotton comes from", href: null as Maybe<string> },
    { name: "Fabric test reports", href: null as Maybe<string> },
    { name: "Company registration papers", href: null as Maybe<string> },
  ],

  /** Factory photos and video, in /public. */
  media: {
    factoryVideo: null as Maybe<string>,
    cuttingPhoto: null as Maybe<string>,
    stitchingPhoto: null as Maybe<string>,
    departments: {} as Record<string, string>,
  },

  techPackTemplate: null as Maybe<string>,

  /** Minimum order and times per product line. */
  lineTerms: {
    clothing: { moq: null, sampleDays: null, bulkWeeks: null },
    teamwear: { moq: null, sampleDays: null, bulkWeeks: null },
    hosiery: { moq: null, sampleDays: null, bulkWeeks: null },
    moto: { moq: null, sampleDays: null, bulkWeeks: null },
    medical: { moq: null, sampleDays: null, bulkWeeks: null },
  } as Record<LineId, { moq: Maybe<number>; sampleDays: Maybe<number>; bulkWeeks: Maybe<number> }>,
};

export type Site = typeof SITE;

export function siteUrl(): string {
  const u = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return (u && /^https?:\/\//.test(u) ? u : "http://localhost:3000").replace(/\/+$/, "");
}

export function whatsappLink(text?: string): string | null {
  if (!SITE.whatsapp) return null;
  const n = SITE.whatsapp.replace(/\D/g, "");
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
