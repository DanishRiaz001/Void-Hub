import { SITE } from "@/content/site";
import type { Certificate, LineId, Product } from "./types";

export function termsFor(p: Pick<Product, "line" | "moq" | "sampleDays" | "bulkWeeks">) {
  const line = SITE.lineTerms[p.line];
  return {
    moq: p.moq ?? line?.moq ?? SITE.moq,
    sampleDays: p.sampleDays ?? line?.sampleDays ?? SITE.sampleDays,
    bulkWeeks: p.bulkWeeks ?? line?.bulkWeeks ?? SITE.bulkWeeks,
  };
}

export function lineTerms(line: LineId) {
  const t = SITE.lineTerms[line];
  return {
    moq: t?.moq ?? SITE.moq,
    sampleDays: t?.sampleDays ?? SITE.sampleDays,
    bulkWeeks: t?.bulkWeeks ?? SITE.bulkWeeks,
  };
}

/**
 * Certificates buyers may see. In preview every certificate is shown with
 * empty boxes so you can see where details go. Once the site is ready, only
 * certificates with a number that have not expired are shown.
 */
export function visibleCertificates(all: Certificate[], line?: LineId) {
  const today = new Date().toISOString().slice(0, 10);
  return all
    .filter((c) => !line || c.lines.includes(line))
    .filter((c) => !SITE.ready || (c.number && (!c.validUntil || c.validUntil >= today)));
}
