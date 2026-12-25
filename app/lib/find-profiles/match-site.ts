import { isSkippedSite, toPlainDomain } from "@/lib/search";

export type Named = { name: string; handle: string };

const words = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[&+]/g, " and ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

// A name made only of these words says what is sold, not who sells it.
const onlyCommonWords =
  /^(?:streetwear|sportswear|workwear|menswear|womenswear|clothing|clothes|apparel|fashion|garments?|wear|tracksuits?|hoodies?|sweatshirts?|tshirts?|shirts?|tees?|uniforms?|scrubs|jackets?|motorcycles?|motorbikes?|printing|prints?|screen|custom|gear|brands?|company|stores?|shops?|online|wholesale|boutique|official|studio|supply|label|street|the|and|usa|uk|co|\d)+$/;

// Words that may be missing on one side: "Northline Co" and northline.com.
const smallWords = new Set(["the", "official", "co", "company", "inc", "llc", "ltd", "limited", "gmbh", "bv", "shop", "store"]);
const addedAfter = ["official", "shop", "store", "online", "hq", "co", "usa"];
const addedBefore = ["shop", "the"];

const shortest = 4;
const shortestWithChanges = 6;

const saysWho = (key: string, least: number) =>
  key.length >= least && !onlyCommonWords.test(key);

// The country at the end of an address must fit. These endings are used by everybody.
const openEndings = new Set(["co", "io", "me", "tv", "ai", "cc", "gg", "so", "to", "eu"]);
function fitsCountry(domain: string, country: string): boolean {
  const ending = domain.split(".").at(-1)!;
  if (ending.length !== 2 || openEndings.has(ending)) return true;
  return ending === (country.toUpperCase() === "GB" ? "uk" : country.toLowerCase());
}

/**
 * Gives the plain domain when its own name clearly is the name of this business, and null otherwise.
 * "exact" means the same letters. A small difference counts only when the text about the site has the full name too.
 */
export function matchSite(address: string, { name, handle }: Named, country: string, textAboutSite = ""): string | null {
  const domain = toPlainDomain(address);
  if (!domain || isSkippedSite(domain) || !fitsCountry(domain, country)) return null;
  const site = words(domain.split(".")[0]).join("");

  const named = [words(name), words(handle.replace(/[-.]\d{6,}$/, ""))];
  if (named.some((parts) => parts.join("") === site && saysWho(site, shortest))) return domain;

  const fullName = words(name).join(" ");
  if (!fullName || !` ${words(textAboutSite).join(" ")} `.includes(` ${fullName} `)) return null;
  const close = named.flatMap((parts) => {
    const all = parts.join("");
    const core = parts.filter((part) => !smallWords.has(part)).join("");
    return [
      ...(saysWho(core, shortestWithChanges) ? [core] : []),
      ...(saysWho(all, shortestWithChanges)
        ? [...addedAfter.map((word) => all + word), ...addedBefore.map((word) => word + all)]
        : []),
    ];
  });
  return close.includes(site) ? domain : null;
}
