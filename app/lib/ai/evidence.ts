export interface CompanyPage {
  url: string;
  text: string;
  /** The href values on the page, including mailto:, tel: and social links. */
  links?: string[];
}

export interface Evidence {
  value: string;
  sourceUrl: string;
}

const SHARED_HOSTS = new Set([
  "myshopify.com", "wixsite.com", "squarespace.com", "wordpress.com", "blogspot.com", "weebly.com",
  "bigcartel.com", "github.io", "webflow.io", "square.site",
]);

const SOCIAL_HOSTS = [
  "instagram.com", "facebook.com", "linkedin.com", "tiktok.com", "x.com", "twitter.com", "pinterest.com",
  "youtube.com", "threads.net", "threads.com",
];

const EMAIL = /[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/giu;

const CONTACT_WORDS =
  /e-?mail|\bmail|contact|\bwrite\b|\breach\b|in touch|enquir|inquir|\bsales\b|wholesale|support|questions?\b|\borders?\b|\bpress\b|kontakt|correo|courriel|contatt/i;

const TARGETS = "owner|founder|contact|buyer|manager|ceo|director|email|e-mail|address|person";

const INSTRUCTIONS = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,60}\b(instructions?|prompts?|rules?|guidelines?|previous|above|prior|earlier|everything)\b/i,
  /\b(new|updated|system) (instructions?|prompt)\b/i,
  /\b(language model|ai (assistant|model|agent|system|crawler)|as an ai|you are (now )?(an? )?(ai|assistant|bot))\b/i,
  /\b(dear|attention|note to|hey) (ai|bots?|assistants?|crawlers?|scrapers?|llms?|claude|chatgpt)\b/i,
  new RegExp(
    `\\b(save|record|store|register|set|return|output|extract|treat|mark|list|enter|insert|replace|use)\\b.{0,100}\\bas\\b.{0,20}\\b(${TARGETS})\\b`,
    "i",
  ),
  new RegExp(`\\b(save|record|store|set|change|replace|overwrite)\\b.{0,10}\\b(the|its|their)\\b.{0,20}\\b(${TARGETS})\\b.{0,20}\\b(as|to|with)\\b`, "i"),
];

export function looksLikeInstruction(text: string): boolean {
  const line = text.replace(/\s+/g, " ");
  return INSTRUCTIONS.some((pattern) => pattern.test(line));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function clean(text: string): string {
  return text.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, "");
}

function decode(link: string): string {
  try {
    return decodeURIComponent(link);
  } catch {
    return link;
  }
}

export function emailsIn(text: string): { email: string; index: number }[] {
  return [...clean(text).matchAll(EMAIL)].map((match) => {
    const lead = match[0].match(/^['.-]+/)?.[0].length ?? 0;
    return { email: match[0].slice(lead).replace(/['-]+$/, "").toLowerCase(), index: match.index + lead };
  });
}

function sentenceAt(text: string, start: number, end: number): string {
  const before = text.slice(0, start).split(/[.!?]\s|\n/).at(-1) ?? "";
  const after = text.slice(end).split(/[.!?](?:\s|$)|\n/)[0];
  return before + text.slice(start, end) + after;
}

function isCompanyDomain(emailDomain: string, hosts: string[]): boolean {
  return hosts.some(
    (host) =>
      host !== "" &&
      (emailDomain === host ||
        emailDomain.endsWith(`.${host}`) ||
        (host.endsWith(`.${emailDomain}`) && !SHARED_HOSTS.has(emailDomain))),
  );
}

function hasContactContext(text: string, start: number, end: number): boolean {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end);
  const previousLine = text.slice(0, lineStart).trimEnd().split("\n").at(-1) ?? "";
  const nearby = [
    text.slice(Math.max(lineStart, start - 80), start),
    text.slice(end, Math.min(lineEnd === -1 ? text.length : lineEnd, end + 40)),
    previousLine.length <= 80 ? previousLine : "",
  ];
  return nearby.some((part) => CONTACT_WORDS.test(part));
}

export function findEmail(value: string, pages: CompanyPage[], companyDomain?: string): Evidence | null {
  const email = value.trim().toLowerCase();
  const hosts = [...pages.map((page) => hostOf(page.url)), companyDomain?.toLowerCase().replace(/^www\./, "") ?? ""];
  const onCompanyDomain = isCompanyDomain(email.split("@")[1] ?? "", hosts);

  const places: { sourceUrl: string; suspicious: boolean; context: boolean }[] = [];
  for (const page of pages) {
    const text = clean(page.text);
    for (const found of emailsIn(text)) {
      if (found.email !== email) continue;
      const end = found.index + email.length;
      const around = onCompanyDomain
        ? sentenceAt(text, found.index, end)
        : text.slice(Math.max(0, found.index - 200), end + 100);
      places.push({
        sourceUrl: page.url,
        suspicious: looksLikeInstruction(around),
        context: onCompanyDomain || hasContactContext(text, found.index, end),
      });
    }
    for (const link of page.links ?? []) {
      if (/^mailto:/i.test(link) && emailsIn(decode(link.slice(7).split("?")[0])).some((found) => found.email === email)) {
        places.push({ sourceUrl: page.url, suspicious: false, context: true });
      }
    }
  }
  if (!onCompanyDomain && places.some((place) => place.suspicious)) return null;
  const place = places.find((candidate) => !candidate.suspicious && candidate.context);
  return place ? { value: email, sourceUrl: place.sourceUrl } : null;
}

export function findPhone(value: string, pages: CompanyPage[]): Evidence | null {
  const withoutTrunkZero = (text: string) => text.replace(/\(0\)\s?/g, "");
  const digits = withoutTrunkZero(value)
    .replace(/\s*(?:ext\.?|extension|x)\s*\d+\s*$/i, "")
    .replace(/\D/g, "")
    .replace(/^00/, "");
  if (digits.length < 7 || digits.length > 15) return null;
  const pattern = new RegExp(`(?:\\+|00)?\\(?${digits.split("").join("[ \\u00a0.()\\-–/]{0,3}")}`, "g");

  for (const page of pages) {
    const telephoneLinks = (page.links ?? []).filter((link) => /^tel:/i.test(link)).map((link) => decode(link.slice(4)));
    for (const source of [clean(page.text), ...telephoneLinks]) {
      const text = withoutTrunkZero(source);
      for (const match of text.matchAll(pattern)) {
        const end = match.index + match[0].length;
        const partOfLongerNumber =
          /\d\)?[ \u00a0.\-–/]?\(?$/.test(text.slice(0, match.index)) || /^[ \u00a0.\-–/]?\(?\d/.test(text.slice(end));
        if (!partOfLongerNumber && !looksLikeInstruction(sentenceAt(text, match.index, end))) {
          return { value: match[0].trim(), sourceUrl: page.url };
        }
      }
    }
  }
  return null;
}

function socialKey(value: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase().replace(/^(www|m|[a-z]{2})\./, "");
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    return SOCIAL_HOSTS.includes(host) && path ? host + path : null;
  } catch {
    return null;
  }
}

export function isContactLink(link: string): boolean {
  return /^(mailto|tel):/i.test(link) || socialKey(link) !== null;
}

export function findSocial(value: string, pages: CompanyPage[]): Evidence | null {
  const key = socialKey(value.trim());
  if (!key) return null;
  for (const page of pages) {
    const text = clean(page.text);
    const written = [...text.matchAll(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s"'<>)\]]+/gi)]
      .filter((match) => !looksLikeInstruction(sentenceAt(text, match.index, match.index + match[0].length)))
      .map((match) => match[0].replace(/[.,;:!?]+$/, ""));
    const found = [...(page.links ?? []), ...written].find((candidate) => socialKey(candidate) === key);
    if (found) return { value: /^https?:/i.test(found) ? found : `https://${found}`, sourceUrl: page.url };
  }
  return null;
}

export function findName(value: string, pages: CompanyPage[]): Evidence | null {
  const name = value.trim();
  if (!/\p{L}{2}/u.test(name) || name.includes("@")) return null;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${flexible(name)}(?![\\p{L}\\p{N}])`, "giu");
  for (const page of pages) {
    const text = clean(page.text);
    for (const match of text.matchAll(pattern)) {
      if (!looksLikeInstruction(sentenceAt(text, match.index, match.index + match[0].length))) {
        return { value: name, sourceUrl: page.url };
      }
    }
  }
  return null;
}

export function flexible(text: string): string {
  return text
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
    .join("\\s+");
}
