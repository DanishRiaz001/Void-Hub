import type { CompanyContact } from "@/lib/ai/read-company";
import { parse } from "tldts";
import { emailsIn, findEmail, findName, findPhone, findSocial, hostOf, looksLikeInstruction, type CompanyPage } from "@/lib/ai/evidence";
import { findPeople, type Person } from "./read-people";
import { compact, linesOf } from "./read-text";

const MOST_EMAILS = 6;
const MOST_PHONES = 2;
const MOST_PEOPLE = 2;
const MOST_CONTACTS = 10;

// Addresses that belong to the shop system, a payment company or a placeholder, never to the company itself.
const OTHER_COMPANIES = [
  "shopify.com", "myshopify.com", "wix.com", "wixpress.com", "squarespace.com", "godaddy.com", "secureserver.net", "wordpress.com",
  "wordpress.org", "automattic.com", "bigcartel.com", "weebly.com", "square.com", "squareup.com", "stripe.com", "paypal.com",
  "klarna.com", "afterpay.com", "clearpay.co.uk", "sentry.io", "mailchimp.com", "list-manage.com", "klaviyo.com", "hubspot.com",
  "w3.org", "schema.org", "cloudflare.com", "example.com", "example.org", "example.net", "domain.com", "yourdomain.com",
  "yoursite.com", "yourcompany.com", "yourwebsite.com", "website.com", "email.com", "test.com", "sample.com",
];
const PLACEHOLDER = /^(your\.?(email|name|mail)|yourname|name|email|user|username|first\.?last|firstname\.?lastname|john\.?doe|jane\.?doe)$/;
const NO_REPLY = /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|bounces?|abuse|unsubscribe)([._+-]|$)/;
const FILE_ENDING = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|css|js|json|pdf|mp4|webm|woff2?)$/;

const CONTACT_WORDS =
  /e-?mail|\bmail|contact|\bwrite\b|\breach\b|in touch|enquir|inquir|\bsales\b|wholesale|support|questions?\b|\borders?\b|\bpress\b|kontakt|correo|courriel|contatt/i;
const BUYING = /^(wholesale|buying|buyer|buyers|purchas\w*|sales|orders?|trade|b2b|stockists?)\b/;
const GENERAL = /^(hello|hi|hey|info|contact|mail|office|team|studio|shop|store|enquir\w*|inquir\w*|general|post|kontakt)\b/;
const OTHER_DESK = /^(support|help|service|care|customer\w*|returns?|press|media|pr|jobs|careers|hr|privacy|legal|billing|accounts?|invoices?|marketing|partnerships?|collab\w*)\b/;

const PHONE = /(?<![\p{L}\p{N}+])(?:\+|00)?(?:\(\d{1,4}\)|\d{1,4})(?:[ .\-–/]?(?:\(\d{1,4}\)|\d{1,5})){1,6}(?!\p{N})/gu;
const PHONE_WORD = /\b(?:tel|telephone|telefon|phone|ph|call|mobile|mob|cell|whatsapp|fon|hotline)\b\.?:?|☎|📞/i;
const US_FORMAT = /^\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}$/;

const SOCIAL_HOSTS: Record<string, string> = {
  "instagram.com": "instagram", "facebook.com": "facebook", "linkedin.com": "linkedin", "tiktok.com": "tiktok",
};
const NOT_PROFILES = new Set(
  "p reel reels explore accounts stories tv direct about developer legal web sharer sharer.php share dialog plugins tr login profile.php groups events watch hashtag pages search help policies privacy terms intent home"
    .split(" "),
);
const PLATFORM_HANDLES = new Set("shopify wix squarespace bigcartel wordpress godaddy weebly instagram facebook meta tiktok linkedin".split(" "));

type Spot = { page: number; line: number | null };
type Email = { email: string; sourceUrl: string; spot: Spot; person: Person | null; phone: string | null };

// Reserved for examples and tests, never on a real website.
const TEST_ENDINGS = /\.(example|test)$/;
/** "hello@shop.comattach" comes from page text where the next word touched the address. It would bounce, and it is never repaired. */
const hasRealEnding = (domain: string) => TEST_ENDINGS.test(domain) || parse(domain).isIcann === true;

function skipEmail(email: string): boolean {
  const [local, domain = ""] = email.split("@");
  return (
    !hasRealEnding(domain) ||
    local.length > 64 ||
    email.length > 254 ||
    NO_REPLY.test(local) ||
    PLACEHOLDER.test(local) ||
    FILE_ENDING.test(domain) ||
    OTHER_COMPANIES.some((other) => domain === other || domain.endsWith(`.${other}`))
  );
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function onSite(email: string, pages: CompanyPage[], companyDomain?: string): boolean {
  const domain = email.split("@")[1] ?? "";
  const hosts = [...pages.map((page) => hostOf(page.url)), companyDomain?.trim().toLowerCase().replace(/^www\./, "") ?? ""].filter(Boolean);
  return hosts.some((host) => domain === host || domain.endsWith(`.${host}`) || host.endsWith(`.${domain}`));
}

/** An address at another provider counts only where the page offers it as the way to reach the company. */
function offeredAsContact(email: string, seen: Spot[], pages: CompanyPage[]): boolean {
  return seen.some(({ page, line }) => {
    if (line === null) return true;
    const lines = linesOf(pages[page].text);
    const text = lines[line];
    const at = Math.max(0, text.toLowerCase().indexOf(email));
    const before = text.slice(Math.max(0, at - 80), at);
    const after = text.slice(at + email.length, at + email.length + 40);
    const heading = lines[line - 1] ?? "";
    const alone = text.length <= email.length + 25 && heading.length <= 40 && CONTACT_WORDS.test(heading);
    return CONTACT_WORDS.test(before) || CONTACT_WORDS.test(after) || alone;
  });
}

function readEmails(pages: CompanyPage[], companyDomain?: string): Email[] {
  const spots = new Map<string, Spot[]>();
  const note = (email: string, spot: Spot) => spots.set(email, [...(spots.get(email) ?? []), spot]);
  pages.forEach((page, pageIndex) => {
    linesOf(page.text).forEach((line, index) => emailsIn(line).forEach(({ email }) => note(email, { page: pageIndex, line: index })));
    for (const link of page.links ?? []) {
      if (/^mailto:/i.test(link)) emailsIn(decode(link.slice(7).split("?")[0])).forEach(({ email }) => note(email, { page: pageIndex, line: null }));
    }
  });
  return [...spots].flatMap(([email, seen]) => {
    if (skipEmail(email) || (!onSite(email, pages, companyDomain) && !offeredAsContact(email, seen, pages))) return [];
    // The same check as readCompany: the address must really stand on a page, in a contact setting, and not in an order to us.
    const proof = findEmail(email, pages, companyDomain);
    if (!proof) return [];
    const page = pages.findIndex((item) => item.url === proof.sourceUrl);
    const spot = seen.find((item) => item.page === page && item.line !== null) ?? seen.find((item) => item.page === page) ?? seen[0];
    return [{ email: proof.value, sourceUrl: proof.sourceUrl, spot, person: null, phone: null }];
  });
}

function plain(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/** "lena@", "lena.hart@", "lhart@" and "lenah@" belong to Lena Hart; "analytics@" does not belong to Ana. */
function nameInAddress(email: string, person: Person): boolean {
  const tokens = plain(email.split("@")[0]).split(/[._+-]+/);
  const parts = plain(person.name).split(/[\s'’-]+/).filter(Boolean);
  const [first, last] = [parts[0], parts.at(-1)!];
  const forms = new Set([...parts.filter((part) => part.length >= 3), `${first}${last}`, `${first[0]}${last}`, `${first}${last[0]}`]);
  return tokens.some((token) => forms.has(token)) || (parts.length > 1 && forms.has(tokens.join("")));
}

/** A person on the same line as an address, or on the line just above or below it. */
function standsNear(person: Person, spot: Spot): boolean {
  return person.page === spot.page && spot.line !== null && Math.abs(spot.line - person.line) <= 1;
}

function matchPeople(emails: Email[], people: Person[]): Person[] {
  const free = new Set(people);
  for (const email of emails) {
    const person = [...free].find((candidate) => nameInAddress(email.email, candidate));
    if (person) {
      email.person = person;
      free.delete(person);
    }
  }
  for (const email of emails) {
    if (email.person || OTHER_DESK.test(email.email)) continue;
    const person = [...free].find((candidate) => standsNear(candidate, email.spot));
    if (person) {
      email.person = person;
      free.delete(person);
    }
  }
  return [...free];
}

function rank(email: Email): number {
  const local = email.email.split("@")[0];
  if (email.person) return 0;
  if (BUYING.test(local)) return 1;
  if (GENERAL.test(local)) return 2;
  return OTHER_DESK.test(local) ? 4 : 3;
}

type Phone = { value: string; key: string; spot: Spot; sourceUrl: string };

function phoneKey(value: string): string {
  return value.replace(/^tel:/i, "").replace(/\(0\)/g, "").replace(/\D/g, "").replace(/^00/, "");
}

function samePhone(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 7 && long.endsWith(short);
}

function readPhones(pages: CompanyPage[]): Phone[] {
  const found: Phone[] = [];
  const add = (value: string, spot: Spot) => {
    const key = phoneKey(value);
    if (key.length < 7 || key.length > 15 || found.some((phone) => samePhone(phone.key, key))) return;
    // The same check as readCompany, which also gives the number as the page writes it.
    const proof = findPhone(value, pages);
    if (proof) found.push({ value: proof.value, key, spot, sourceUrl: proof.sourceUrl });
  };
  // Numbers written in the text come first, because they are written the way people read them.
  pages.forEach((page, pageIndex) => {
    const lines = linesOf(page.text);
    lines.forEach((line, index) => {
      if ((line.match(/\d/g)?.length ?? 0) < 7 || looksLikeInstruction(line)) return;
      for (const match of line.matchAll(PHONE)) {
        const value = match[0].trim();
        const before = line.slice(Math.max(0, match.index - 40), match.index);
        if (/\bfax\b[^\d]*$/i.test(before)) continue;
        const said = PHONE_WORD.test(before) || (index > 0 && PHONE_WORD.test(lines[index - 1]) && lines[index - 1].length <= 20);
        if (said || /^(\+|00)/.test(value) || US_FORMAT.test(value)) add(value, { page: pageIndex, line: index });
      }
    });
  });
  pages.forEach((page, pageIndex) => {
    for (const link of page.links ?? []) if (/^tel:/i.test(link)) add(decode(link.slice(4)).trim(), { page: pageIndex, line: null });
  });
  return found.slice(0, MOST_PHONES);
}

function socialProfile(link: string): { network: string; handle: string } | null {
  if (!/^https?:\/\//i.test(link) || !URL.canParse(link)) return null;
  const url = new URL(link);
  const network = SOCIAL_HOSTS[url.hostname.toLowerCase().replace(/^(www|m|[a-z]{2}(-[a-z]{2})?)\./, "")];
  const parts = url.pathname.split("/").filter(Boolean);
  if (!network || parts.length === 0) return null;
  const first = parts[0].toLowerCase();
  if (network === "linkedin") return first === "company" && parts[1] ? { network, handle: parts[1].toLowerCase() } : null;
  if (network === "tiktok") return /^@[\w.]{2,30}$/.test(parts[0]) && parts.length === 1 ? { network, handle: first.slice(1) } : null;
  if (parts.length !== 1 || NOT_PROFILES.has(first) || !/^[\w.-]{2,50}$/.test(parts[0])) return null;
  return PLATFORM_HANDLES.has(first) ? null : { network, handle: first };
}

function readSocials(pages: CompanyPage[], fits: (handle: string) => boolean): { url: string; sourceUrl: string }[] {
  const seen = new Map<string, { url: string; handle: string; pages: Set<string> }[]>();
  for (const page of pages) {
    for (const link of page.links ?? []) {
      const profile = socialProfile(link);
      if (!profile) continue;
      const list = seen.get(profile.network) ?? [];
      const known = list.find((item) => item.handle === profile.handle);
      if (known) known.pages.add(page.url);
      else list.push({ url: link, handle: profile.handle, pages: new Set([page.url]) });
      seen.set(profile.network, list);
    }
  }
  return [...seen.values()].flatMap((list) => {
    const best = list.find((item) => fits(item.handle)) ?? [...list].sort((a, b) => b.pages.size - a.pages.size)[0];
    const proof = findSocial(best.url, pages);
    return proof ? [{ url: proof.value, sourceUrl: proof.sourceUrl }] : [];
  });
}

const nobody: Omit<CompanyContact, "source_url"> = { full_name: null, role: null, email: null, phone: null, social_url: null };

/** Business contacts written on the pages, each copied as it stands. Nothing is built or guessed. */
export function readContacts(pages: CompanyPage[], companyName: string, label: string, companyDomain?: string): CompanyContact[] {
  const emails = readEmails(pages, companyDomain);
  const people = findPeople(pages, companyName);
  const alone = matchPeople(emails, people);
  const kept = emails
    .map((email, order) => ({ email, order }))
    .sort((a, b) => rank(a.email) - rank(b.email) || a.order - b.order)
    .map(({ email }) => email)
    .slice(0, MOST_EMAILS);

  const loose: Phone[] = [];
  for (const phone of readPhones(pages)) {
    const distance = (email: Email) =>
      phone.spot.line === null || email.spot.line === null || email.spot.page !== phone.spot.page ? 9 : Math.abs(email.spot.line - phone.spot.line);
    const free = kept.filter((email) => !email.phone);
    const beside = [...free].sort((a, b) => distance(a) - distance(b)).find((email) => distance(email) <= 1);
    const target = beside ?? free.find((email) => !email.person);
    if (target) target.phone = phone.value;
    else loose.push(phone);
  }

  const names = [compact(label), compact(companyName)].filter((name) => name.length >= 3);
  const fits = (handle: string) => names.some((name) => compact(handle).includes(name) || name.includes(compact(handle)));

  const contacts: CompanyContact[] = [
    ...kept.map((email) => ({
      ...nobody,
      full_name: email.person?.name ?? null,
      role: email.person?.role ?? null,
      email: email.email,
      phone: email.phone,
      source_url: email.sourceUrl,
    })),
    ...loose.map((phone) => ({ ...nobody, phone: phone.value, source_url: phone.sourceUrl })),
    ...readSocials(pages, fits).map((social) => ({ ...nobody, social_url: social.url, source_url: social.sourceUrl })),
    ...alone.slice(0, MOST_PEOPLE).map((person) => ({
      ...nobody,
      full_name: person.name,
      role: person.role,
      source_url: findName(person.name, pages)?.sourceUrl ?? pages[person.page].url,
    })),
  ];
  return contacts.slice(0, MOST_CONTACTS);
}
