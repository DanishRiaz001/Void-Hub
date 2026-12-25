import { parse } from "tldts";
import { emailsIn, looksLikeInstruction } from "@/lib/ai/evidence";
import { isSkippedSite, toPlainDomain } from "@/lib/search";
import { matchSite, type Named } from "./match-site";

export type ContactDetails = {
  /** Every address in the text, to check whether one of them asked us to stop. */
  everyEmail: string[];
  email: string | null;
  phone: string | null;
  website: string | null;
};

// Pages that only hold a list of links are not a website of the business.
const linkPages = new Set([
  "beacons.ai", "bio.link", "bio.site", "bit.ly", "campsite.bio", "hoo.be", "linkin.bio", "lnk.bio", "msha.ke", "shorturl.at",
  "snipfeed.co", "solo.to", "stan.store", "taplink.cc", "tinyurl.com",
]);

const cutAfter = /^\s?(?:…|\.\.)/;
const cutBefore = /(?:…|\.\.)$/;

const networkEmail = /@(?:.+\.)?(?:instagram|facebook|facebookmail|fb|meta|linkedin)\.com$/;

function emailWritten(text: string): string | null {
  const whole = emailsIn(text).find(
    ({ email, index }) =>
      !networkEmail.test(email) && !cutAfter.test(text.slice(index + email.length)) && !cutBefore.test(text.slice(0, index)),
  );
  return whole?.email ?? null;
}

const phones = [
  /(?<![\d+])\+\d[\d ().-]{6,18}\d(?!\d)/g,
  /(?<![\d.-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\d-])/g,
  /(?<=\b(?:call|phone|tel|telephone|mobile|whats ?app)\b[^\d\n]{0,12})\(?\d[\d ().-]{6,18}\d(?!\d)/gi,
];

function phoneWritten(text: string): string | null {
  for (const pattern of phones) {
    for (const match of text.matchAll(pattern)) {
      const digits = match[0].replace(/\D/g, "").length;
      if (digits >= 8 && digits <= 15 && !cutAfter.test(text.slice(match.index + match[0].length))) return match[0].trim();
    }
  }
  return null;
}

const addresses = /(?<![\p{L}\p{N}@._%+/-])(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,24}(?![\p{L}\p{N}@-])/giu;
const saysWebsite = /\b(?:web ?site|web|homepage|our (?:shop|store|site)|visit us at|shop online at)\s*:?\s*$/i;

// .example is kept for made-up websites, so it is not on the list of real endings.
const isRealEnding = (domain: string) => parse(domain, { allowPrivateDomains: true }).isIcann || parse(domain).isIcann || domain.endsWith(".example");

function websiteWritten(text: string, named: Named, country: string): string | null {
  for (const match of text.matchAll(addresses)) {
    const rest = text.slice(match.index + match[0].length);
    const domain = toPlainDomain(match[0]);
    if (!domain || cutAfter.test(rest) || !isRealEnding(domain) || isSkippedSite(domain) || linkPages.has(domain)) continue;
    if (saysWebsite.test(text.slice(0, match.index)) || matchSite(domain, named, country, text)) return domain;
  }
  return null;
}

/** Keeps only what is written in the text, letter by letter. Anything that was cut off is left out. */
export function contactDetails(untrusted: string, named: Named, country: string): ContactDetails {
  const text = untrusted.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "");
  const everyEmail = [...new Set(emailsIn(text).map(({ email }) => email))];
  if (looksLikeInstruction(text)) return { everyEmail, email: null, phone: null, website: null };
  return { everyEmail, email: emailWritten(text), phone: phoneWritten(text), website: websiteWritten(text, named, country) };
}
