import { getDomainWithoutSuffix } from "tldts";
import { hostOf, type CompanyPage } from "@/lib/ai/evidence";

const INVISIBLE = /[\u200b-\u200d\u2060\ufeff\u00ad]/g;

/** The lines of a page, with empty lines kept, so that a gap still ends a block. */
export function linesOf(text: string): string[] {
  return text.replace(INVISIBLE, "").split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim());
}

export function sentencesOf(line: string): string[] {
  return line
    .split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}"“'])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function pathOf(url: string): string {
  try {
    return new URL(url).pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return "";
  }
}

export function isHomePage(url: string): boolean {
  return /^(\/(index\.(html?|php))?|\/home)?$/.test(pathOf(url));
}

export function isAboutPage(url: string): boolean {
  return /about|our-story|story|who-we-are|ueber-uns|uber-uns/.test(pathOf(url));
}

export function isProductPage(url: string): boolean {
  return /\/(products?|collections?|shop|item|items|p)\//.test(`${pathOf(url)}/`) && !isHomePage(url);
}

/** The home page first, then the other pages in the order they were read. */
export function homeFirst(pages: CompanyPage[]): CompanyPage[] {
  const home = pages.find((page) => isHomePage(page.url));
  return home ? [home, ...pages.filter((page) => page !== home)] : pages;
}

/** The website address without its ending, for example "northlane" for www.northlane.co.uk. */
export function domainLabel(pages: CompanyPage[], companyDomain?: string): string {
  const host = companyDomain?.trim().toLowerCase().replace(/^www\./, "") || hostOf(pages[0]?.url ?? "");
  return getDomainWithoutSuffix(host, { allowPrivateDomains: true }) ?? host.split(".")[0] ?? "";
}

/** Lower case letters and digits only, so that "Kerb & Co." and "kerb-and-co" can be compared. */
export function compact(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/&|\+/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}
