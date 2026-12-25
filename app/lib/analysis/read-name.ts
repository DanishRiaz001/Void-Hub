import type { CompanyPage } from "@/lib/ai/evidence";
import { compact, homeFirst, isProductPage, linesOf, wordCount } from "./read-text";

const GENERIC = new Set(
  `home homepage start shop store stores online official site website web welcome contact contacts us about our story wholesale
  inquiries inquiry enquiries enquiry impressum imprint kontakt legal notice privacy policy faq faqs blog news collections collection
  all products product catalog catalogue new arrivals sale cart login account search menu skip to content main page the and of a
  team info information help support services service get in touch find stockists careers jobs terms conditions shipping returns
  sign up register my en english deutsch gallery lookbook press location locations visit hours opening über uber uns
  trade b2b buy order orders form thank you`.split(/\s+/),
);

const SEPARATORS = /\s+[|–—·•»:~]\s+|\s+-\s+|\s*\|\s*|\s+::\s+/;
const LEADING = /^(?:welcome to(?: the)?|contact(?: us)?|about(?: us)?|kontakt|über uns|impressum)(?![\p{L}])[\s:,–—-]*/iu;
const TRAILING = /\s+(?:official (?:web)?site|official (?:online )?(?:store|shop)|online (?:store|shop)|home ?page|web ?shop)$/i;

function isGeneric(part: string): boolean {
  const words = part
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
  return words.every((word) => GENERIC.has(word));
}

function clean(part: string): string {
  return part
    .replace(/[®™©]/g, "")
    .replace(LEADING, "")
    .replace(TRAILING, "")
    .replace(/^[\s,;:!?|–—~-]+|[\s,;:!?|–—~-]+$/g, "")
    .trim();
}

function looksLikeName(part: string): boolean {
  if (!part || part.length > 60 || /@|https?:|www\.|\((mailto|tel):/i.test(part) || !/\p{L}/u.test(part)) return false;
  const words = part.split(/\s+/);
  if (words.length > 6 || (words.length > 3 && /[.!?]$/.test(part))) return false;
  const big = words.filter((word) => /^[\p{Lu}\p{N}&]/u.test(word)).length;
  return big / words.length >= 0.5 && !isGeneric(part);
}

/** How well a name fits the website address: about 1 for "Northlane Goods" on northlane.example. */
function domainScore(name: string, label: string): number {
  const text = compact(name);
  const site = compact(label);
  if (site.length < 3 || text.length < 3) return 0;
  if (text.includes(site)) return 0.8 + (0.2 * site.length) / text.length;
  if (site.includes(text) && text.length >= 4) return text.length / site.length;
  const parts = label.toLowerCase().split(/[^a-z0-9]+/).filter((part) => part.length >= 3);
  const covered = parts.filter((part) => text.includes(part)).join("").length;
  return parts.length > 1 ? covered / parts.join("").length : 0;
}

type Candidate = { name: string; score: number; title: boolean };

function candidates(pages: CompanyPage[], label: string): Candidate[] {
  const found: Candidate[] = [];
  homeFirst(pages).forEach((page, pageIndex) => {
    const lines = linesOf(page.text).filter(Boolean).slice(0, pageIndex === 0 ? 6 : 3);
    lines.forEach((line, lineIndex) => {
      const parts = line.split(SEPARATORS);
      for (const name of parts.map(clean)) {
        if (!looksLikeName(name)) continue;
        const title = pageIndex === 0 && lineIndex === 0 && !isProductPage(page.url);
        found.push({ name, score: domainScore(name, label), title });
      }
    });
  });
  return found;
}

/** The name the site uses for itself, or else the website address without its ending. */
export function readName(pages: CompanyPage[], label: string): string {
  const all = candidates(pages, label);
  const best = all.reduce<Candidate | null>((top, candidate) => (candidate.score >= 0.5 && candidate.score > (top?.score ?? 0) ? candidate : top), null);
  if (best) return best.name;
  const title = all.find((candidate) => candidate.title && wordCount(candidate.name) <= 5);
  return title?.name ?? (label || "Unknown company");
}
