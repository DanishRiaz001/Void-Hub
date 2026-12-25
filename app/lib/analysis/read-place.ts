import { looksLikeInstruction, type CompanyPage } from "@/lib/ai/evidence";
import { austrianCities, caProvinces, countryNames, germanCities, swissCities, usStates } from "./read-places-data";
import { homeFirst, linesOf } from "./read-text";

export type Place = { country: string | null; city: string | null };

/** A clue for a country. Strong clues are postal addresses; the others are plain statements. */
type Clue = { country: string; city: string | null; strong: boolean; orders: boolean };

const BLOCKED = new Set(["DE", "AT"]);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyOf = (names: string[]) => [...names].sort((a, b) => b.length - a.length).map(escape).join("|");

const countryOf = new Map(Object.entries(countryNames).flatMap(([code, names]) => names.map((name) => [name.toLowerCase(), code] as const)));
const COUNTRY = new RegExp(`(?<![\\p{L}\\p{N}])(${anyOf([...countryOf.keys()])})(?![\\p{L}\\p{N}])`, "giu");
// "We ship to Germany, Austria and Switzerland": the words before the whole list decide.
const LIST_TAIL = new RegExp(`(?:(?:${anyOf([...countryOf.keys()])})(?:\\s*,\\s*|\\s+(?:and|&|or|und|et)\\s+))+$`, "iu");

const stateNames = Object.values(usStates);
const stateCodes = Object.keys(usStates);
const provinceNames = Object.values(caProvinces).flat();
const US_ZIP = new RegExp(`(?<![\\p{L}\\p{N}])(${stateCodes.join("|")}|${anyOf(stateNames)})\\.?,?\\s+\\d{5}(?:-\\d{4})?(?!\\p{N})`, "gu");
const US_STATE = new RegExp(`,\\s*(${anyOf(stateNames)})(?![\\p{L}])`, "gu");
const CA_POSTAL = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${Object.keys(caProvinces).join("|")}|${anyOf(provinceNames)})\\.?,?\\s+[A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d(?![\\p{L}\\p{N}])`,
  "gu",
);
const CA_PROVINCE = new RegExp(`,\\s*(${anyOf(provinceNames)})(?![\\p{L}])`, "gu");
const UK_POSTCODE = /(?<![\p{L}\p{N}])[A-Z]{1,2}\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2}(?![\p{L}\p{N}])/gu;

const CITY = String.raw`(?:(?:Bad|Sankt|St\.|Neu|Alt|Groß|Klein)\s)?\p{Lu}[\p{L}'.-]*\p{Ll}(?:\s(?:am|an der|an|im|in|ob der|bei|vor der)\s\p{Lu}[\p{L}-]*\p{Ll}|\s\(\p{Lu}\p{L}+\))?`;
const FIVE_DIGITS = new RegExp(String.raw`(?<![\p{L}\p{N}.,/:-])(?:(D|DE)-)?\d{5}\s+(${CITY})`, "gu");
const FOUR_DIGITS = new RegExp(String.raw`(?<![\p{L}\p{N}.,/:§-])(?:(A|AT|CH|FL)-)?\d{4}\s+(${CITY})`, "gu");
const GERMAN_STREET =
  /(?:straße|strasse|str\.|weg|allee|platz|gasse|ring|damm|ufer|chaussee|steig|stieg|pfad|markt|graben|kai|zeile|lände|twiete)\s*\d{1,4}\s?[a-z]?(?![\p{L}\p{N}])/iu;

const LEGAL: [string, RegExp][] = [
  ["DE", /§\s*5\s*(?:TMG|DDG)\b|\bAmtsgericht\b|\bHRB\s?\d{2,6}\b|\b(?:USt|VAT|Steuer)[^\n]{0,30}\bDE\s?\d{9}\b/i],
  ["AT", /\bATU\s?\d{8}\b|§\s*5\s*ECG\b|\bFirmenbuch|\bFN\s?\d{3,6}\s?[a-z]\b/i],
];
const SWISS = /\b(?:Schweiz|Switzerland|Suisse|Svizzera)\b|\bCHE-?\d{3}\.?\d{3}\.?\d{3}\b|\+41[\s(]/;
const AUSTRIAN = /(?<![\p{L}])(?:Österreich|Oesterreich|Austria)(?![\p{L}])|\bATU\s?\d{8}\b|\+43[\s(]/u;
const BLOCKED_PHONE = /(?<!\d[\s./-]?)(?:\+|00)\s?(49|43)(?=[\s(./-]|\d)/;
const PHONE_WORD = /\b(?:tel|telefon|telephone|phone|fon|call|mobil|mobile|handy|whatsapp|fax)\b|☎|📞/i;

const STATEMENT = /\b(?:based|located|headquartered|situated)\s+(?:in|out of)\s+(?:the\s+)?([^.!?\n]{2,80})/gi;
const NOT_HERE = /\b(?:made|manufactured|produced|sewn|printed|designed|shipping|ship|ships|shipped|deliver\w*|send|sending|export\w*|import\w*|available|sold|sell|selling|customers?|orders?|stockists?|retailers?|to|from|into|across|throughout|within|outside)\s+(?:in\s+|to\s+|from\s+)?(?:the\s+)?$/i;

const CITY_STOP = new Set(
  `in at on of visit us we are our the and find located based shop store studio showroom office hq headquarters address adresse
  contact email e-mail call open hours write to from by for near or with your mail post`.split(/\s+/),
);
const STREET_WORD = /^(?:street|st|road|rd|avenue|ave|lane|ln|blvd|boulevard|drive|dr|way|place|pl|square|sq|suite|ste|unit|floor|fl|court|ct|highway|hwy|parkway|pkwy|terrace|row|close|crescent|building|house)\.?$/i;

function isCountryName(text: string): boolean {
  return countryOf.has(text.toLowerCase());
}

const regions = new Set([...stateNames, ...stateCodes, ...provinceNames, ...Object.keys(caProvinces)].map((name) => name.toLowerCase()));

function townAtEnd(segment: string): string | null {
  const kept: string[] = [];
  for (const word of segment.split(" ").reverse()) {
    if (kept.length === 3 || !/^\p{Lu}[\p{L}.'-]*$/u.test(word) || CITY_STOP.has(word.toLowerCase())) break;
    if (STREET_WORD.test(word) && !/^Ste?\.$/.test(word)) break;
    kept.unshift(word);
  }
  const city = kept.join(" ").replace(/[.,]+$/, "");
  return city && !isCountryName(city) && /\p{Ll}|^\p{Lu}{3,}$/u.test(city) ? city : null;
}

/**
 * The town just before a state, a postcode or a country: "Portland" in "12 Mill Street, Portland, OR 97201".
 * Before a country, a state and a postcode are stepped over: "Portland" in "Portland, Oregon, USA".
 */
function cityBefore(prefix: string, beforeCountry = false): string | null {
  const segments = prefix
    .replace(/[\s,]+$/, "")
    .split(/,|;|\||·|•|\s[-–—]\s/)
    .map((segment) => segment.trim());
  let region: string | null = null;
  for (let at = segments.length - 1; at >= 0; at--) {
    const segment = segments[at];
    if (beforeCountry && at > 0 && /\d/.test(segment) && /^[\p{Lu}\d\s-]{2,12}$/u.test(segment)) continue;
    if (beforeCountry && at > 0 && !region && regions.has(segment.toLowerCase())) {
      region = segment;
      continue;
    }
    // "New York" is a town as well as a state: it is the town when a street stands before it.
    return region && /\d/.test(segment) ? townAtEnd(region) : (townAtEnd(segment) ?? (region && townAtEnd(region)));
  }
  return region && townAtEnd(region);
}

type Found = { code: string; index: number; end: number }[];

/** Country names written on a line, without "made in Germany" or "we ship to Austria". */
function countriesIn(line: string): Found {
  return [...line.matchAll(COUNTRY)].flatMap((match) => {
    const name = match[0];
    if (!/^\p{Lu}/u.test(name)) return [];
    if (name.replace(/\./g, "").length <= 3 && name !== name.toUpperCase()) return [];
    if (NOT_HERE.test(line.slice(0, match.index).replace(LIST_TAIL, "").slice(-40))) return [];
    return [{ code: countryOf.get(name.toLowerCase())!, index: match.index, end: match.index + name.length }];
  });
}

function looksLikeAddress(line: string): boolean {
  return /(?<![\p{L}\p{N}])\d{4,5}(?![\p{N}])/u.test(line) || /(?<![\p{L}\p{N}])\d{1,5}[a-z]?\s+\p{Lu}/u.test(line) || /\p{L}{3,}\.?\s+\d{1,4}[a-z]?(?:,|$)/u.test(line);
}

/** The countries written on this line and on up to two lines around it, without crossing an empty line. */
function countriesNear(countries: Found[], lines: string[], index: number): string[] {
  const block = [index];
  for (let at = index - 1; at >= Math.max(0, index - 2) && lines[at]; at--) block.push(at);
  for (let at = index + 1; at <= index + 2 && lines[at]; at++) block.push(at);
  return block.flatMap((at) => countries[at].map(({ code }) => code));
}

function postcodeClues(lines: string[], countries: Found[], index: number, pageText: string): Clue[] {
  const line = lines[index];
  if (!/\d/.test(line)) return [];
  const near = countriesNear(countries, lines, index);
  const here = countries[index].map(({ code }) => code);
  const street = GERMAN_STREET.test(line) || GERMAN_STREET.test(lines[index - 1] ?? "");
  const legal = (country: string) => LEGAL.some(([code, pattern]) => code === country && pattern.test(pageText));
  const clues: Clue[] = [];
  const add = (country: string, city: string | null) => clues.push({ country, city, strong: true, orders: false });

  for (const match of line.matchAll(FIVE_DIGITS)) {
    const city = isCountryName(match[2]) ? null : match[2];
    const german = match[1] || (city && germanCities.has(city.toLowerCase())) || near.includes("DE") || street || legal("DE");
    if (german) add("DE", city);
    else for (const code of here) add(code, city);
  }
  for (const match of line.matchAll(FOUR_DIGITS)) {
    const city = isCountryName(match[2]) ? null : match[2];
    const name = city?.toLowerCase() ?? "";
    const prefix = { A: "AT", AT: "AT", CH: "CH", FL: "LI" }[match[1] ?? ""];
    const country =
      prefix ??
      (austrianCities.has(name) || near.includes("AT") || legal("AT") ? "AT" : null) ??
      (swissCities.has(name) || near.includes("CH") ? "CH" : null) ??
      (near.includes("LI") ? "LI" : null) ??
      // A German street with a four-digit postcode is Austrian or Swiss. When unsure, the blocked country wins.
      (street ? (SWISS.test(pageText) && !AUSTRIAN.test(pageText) ? "CH" : "AT") : null);
    if (country) add(country, city);
    else for (const code of here) add(code, city);
  }
  for (const match of line.matchAll(US_ZIP)) add("US", cityBefore(line.slice(0, match.index)));
  for (const match of line.matchAll(CA_POSTAL)) add("CA", cityBefore(line.slice(0, match.index)));
  for (const match of line.matchAll(UK_POSTCODE)) {
    const city = cityBefore(line.slice(0, match.index));
    if (city || here.includes("GB")) add("GB", city);
  }
  return clues;
}

function statementClues(lines: string[], countries: Found[], index: number): Clue[] {
  const line = lines[index];
  const clues: Clue[] = [];
  const add = (country: string, city: string | null, strong = false) => clues.push({ country, city, strong, orders: false });

  for (const country of countries[index]) {
    const before = line.slice(0, country.index);
    const city = cityBefore(before, true);
    const shortLine = line.split(/\s+/).length <= 6 && /^[\p{L}\s.'-]+(?:,\s*[\p{L}\s.'-]+){0,2},\s*$/u.test(before);
    if (looksLikeAddress(line) && /[,·|]\s*$/.test(before)) add(country.code, city, true);
    else if (!before.trim() && line.length === country.end - country.index && looksLikeAddress(lines[index - 1] ?? "")) add(country.code, null, true);
    else if (shortLine && city) add(country.code, city);
  }
  for (const match of line.matchAll(US_STATE)) {
    if (match[1] === "Georgia" && !/^\s*,?\s*(?:USA|U\.S\.A\.|United States|\d{5})/.test(line.slice(match.index + match[0].length))) continue;
    const city = cityBefore(line.slice(0, match.index));
    if (city) add("US", city);
  }
  for (const match of line.matchAll(CA_PROVINCE)) {
    const city = cityBefore(line.slice(0, match.index));
    if (city) add("CA", city);
  }
  for (const match of line.matchAll(STATEMENT)) {
    const tail = match[1];
    const town = tail.match(/^(\p{Lu}[\p{L}.'-]*(?:\s\p{Lu}[\p{L}.'-]*){0,2})/u)?.[1] ?? null;
    if (town && germanCities.has(town.toLowerCase())) add("DE", town);
    else if (town && austrianCities.has(town.toLowerCase())) add("AT", town);
    const country = countriesIn(tail)[0];
    if (country) add(country.code, cityBefore(tail.slice(0, country.index), true));
  }
  return clues;
}

function phoneClues(page: CompanyPage, lines: string[]): Clue[] {
  const written = lines.filter((line) => PHONE_WORD.test(line)).map((line) => line.match(BLOCKED_PHONE)?.[1]);
  const linked = (page.links ?? []).map((link) => link.match(/^tel:\s*(?:\+|00)\s*(49|43)/i)?.[1]);
  return [...written, ...linked]
    .filter((prefix): prefix is string => Boolean(prefix))
    .map((prefix) => ({ country: prefix === "49" ? "DE" : "AT", city: null, strong: false, orders: false }));
}

function cluesOf(page: CompanyPage): Clue[] {
  const lines = linesOf(page.text);
  const countries = lines.map(countriesIn);
  const legal: Clue[] = LEGAL.filter(([, pattern]) => pattern.test(page.text)).map(([country]) => ({ country, city: null, strong: true, orders: false }));
  const found = lines.flatMap((line, index) => {
    if (!line) return [];
    const clues = [...postcodeClues(lines, countries, index, page.text), ...statementClues(lines, countries, index)];
    const orders = clues.length > 0 && looksLikeInstruction(line);
    return clues.map((clue) => ({ ...clue, orders }));
  });
  return [...legal, ...found, ...phoneClues(page, lines)];
}

function mostNamed(clues: Clue[]): string | null {
  const counts = new Map<string, number>();
  for (const clue of clues) counts.set(clue.country, (counts.get(clue.country) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
}

/**
 * The country and town from the addresses on the pages.
 * Safety: any clue for Germany or Austria wins, even over a clear address in another country.
 */
export function readPlace(pages: CompanyPage[]): Place {
  const clues = homeFirst(pages).flatMap(cluesOf);
  const blocked = clues.filter((clue) => BLOCKED.has(clue.country));
  const usable = clues.filter((clue) => !clue.orders);
  const strong = usable.filter((clue) => clue.strong);

  const country = blocked.length
    ? (mostNamed(blocked) ?? "DE")
    : mostNamed(strong.length ? strong : usable);
  if (!country) return { country: null, city: null };
  const from = blocked.length ? blocked : usable;
  const town = [...from.filter((clue) => clue.strong), ...from].find((clue) => clue.country === country && clue.city);
  return { country, city: town?.city ?? null };
}
