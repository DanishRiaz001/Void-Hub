import type { SearchResult } from "@/lib/search";
import { contactDetails, type ContactDetails } from "./contact-details";
import type { Network } from "./networks";
import { readProfileAddress } from "./profile-address";

export type FoundProfile = ContactDetails & { network: Network; url: string; handle: string; name: string; about: string };

const longestAbout = 300;

const sells =
  /streetwear|sportswear|workwear|clothing|apparel|fashion|garments?|tracksuits?|hoodies?|sweatshirts?|t-?shirts?|\btees\b|uniforms?|scrubs|jackets?|motorcycle|motorbike|moto ?gear|screen ?print|print ?shop|embroidery|boutique|menswear|womenswear|merch\b/i;
const businessName =
  /streetwear|sportswear|workwear|clothing|apparel|garments?|tracksuits?|hoodies?|uniforms?|scrubs|boutique|menswear|womenswear|printing|print ?shop|(?:^|[^\p{L}])(?:brand|shop|store|studio|supply|goods|label|co|company|inc|llc|ltd|gmbh|official|wear|tees|threads?|gear|outfitters|collective|merch)(?:$|[^\p{L}])/iu;
const businessTalk =
  /\b(?:clothing|streetwear|apparel|fashion|sportswear|uniform|motorcycle|print)\s+(?:brand|label|company|store|shop|line|manufacturer|business)\b|\bwholesale\b|\bwe (?:make|ship|print|design|sell|embroider)\b|\bour (?:own|collection|store|shop|new|customers)\b|\bofficial (?:page|account|store|shop)\b|\b(?:worldwide|free|fast) shipping\b|\bonline (?:store|shop)\b|\bminimum order\b|\bbulk orders?\b|\bcustom (?:orders?|hoodies|shirts|uniforms|apparel)\b/i;
const personalTalk =
  /\b(?:private|personal) (?:account|profile|page|blog)\b|\baccount is private\b|\b(?:blogger|influencer|photographer|videographer|stylist|athlete|actor|actress|singer|rapper|student|public figure|content creator|digital creator|fashion model|fitness model)\b|\b(?:he\/him|she\/her|they\/them)\b|\b(?:mom|mum|dad|mother|father|wife|husband) (?:of|to)\b|\b(?:founder|co-?founder|owner|ceo|director|designer|manager) (?:of|at|@)|\bmy (?:life|outfits?|looks?|style|wardrobe)\b/i;

const notNames = /^(?:log ?in|login|sign ?(?:in|up)|instagram|facebook|linkedin|page not found|home|posts?|photos?|videos?|reels?)$/i;

function readName(title: string, handle: string): string {
  const name = title
    .split(/\s+\(@|\s*[•|]\s*|\s+[–—-]\s+|\s+on (?:instagram|facebook|linkedin)\b|:\s/i)[0]
    .replace(/[\p{Extended_Pictographic}\u200b-\u200f\u2060\ufe0f\ufeff]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^@/, "")
    .trim()
    .slice(0, 120)
    .trim();
  return /\p{L}/u.test(name) ? name : handle;
}

// Google starts many descriptions with numbers of followers. They say nothing about the business.
const readAbout = (description: string) =>
  description
    .replace(/\b[\d.,]+[KMB]?\+? (?:followers?|following|posts?|likes?|talking about this|were here)\b\s*[,.·•|–-]*\s*/gi, "")
    .replace(/\bsee instagram photos and videos from [^.]*?\(@[^)]*\)\.?\s*/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.·•|–-]+/, "")
    .trim();

function looksLikeBusiness(network: Network, name: string, handle: string, about: string): boolean {
  if (network === "linkedin") return true;
  if (personalTalk.test(`${name}\n${about}`)) return false;
  return businessName.test(name) || sells.test(name) || businessName.test(handle.replace(/[._]/g, " ")) || businessTalk.test(about);
}

/** Reads one search result. It gives null for everything that is not clearly the page of a business. */
export function readProfile(result: SearchResult, country: string): FoundProfile | null {
  const address = readProfileAddress(result.url);
  if (!address) return null;
  const name = readName(result.title, address.handle);
  const about = readAbout(result.description);
  if (notNames.test(name) || !looksLikeBusiness(address.network, name, address.handle, about)) return null;
  const details = contactDetails(`${result.title}\n${result.description}`, { name, handle: address.handle }, country);
  return { ...address, ...details, name, about: about.length > longestAbout ? `${about.slice(0, longestAbout - 1).trimEnd()}…` : about };
}

/** The higher, the more it looks like a buyer. Used to choose which pages get one of the few extra searches. */
export function rankProfile({ name, about }: { name: string; about: string }, product: string): number {
  const text = `${name}\n${about}`;
  const productWords = product.toLowerCase().split(/\s+/).filter((word) => word.length > 3).map((word) => word.replace(/s$/, ""));
  return (
    (productWords.some((word) => text.toLowerCase().includes(word)) ? 3 : 0) +
    (businessTalk.test(text) ? 2 : 0) +
    (sells.test(text) ? 1 : 0) +
    (/wholesale|private label|bulk|custom/i.test(text) ? 1 : 0)
  );
}
