import { flexible } from "./evidence";
import type { ProductRecord } from "./product";

export const PLACEHOLDERS = {
  price: "[YOUR PRICE]",
  samplePrice: "[YOUR SAMPLE PRICE]",
  minimumOrder: "[YOUR MINIMUM ORDER]",
  leadTime: "[YOUR LEAD TIME]",
  deliveryDate: "[YOUR DELIVERY DATE]",
  certificate: "[YOUR CERTIFICATE]",
} as const;

export const MIN_WORDS = 50;
export const MAX_WORDS = 110;

export const DRAFT_INSTRUCTIONS = `Rules for the text:
- body: ${MIN_WORDS} to ${MAX_WORDS} words, counting the greeting and the name at the end. Aim for 80.
- Make one offer and ask one question. Use exactly one question mark in the body and none in the subject.
- Say plainly, in one sentence, that we make the goods in Pakistan.
- Take every price, quantity, number of days and certificate from our record. Write numbers as digits, with the currency and unit as in the record. Quote a price only together with a quantity it is for, never below our minimum.
- When a value is missing from our record, write its placeholder exactly: ${Object.values(PLACEHOLDERS).join(", ")}. Use no other square brackets.
- Never state a calendar date. Never write a total, a discount or a range of numbers.
- Mention certificates only when has_certificate is true.
- No false praise, no pressure, no invented clients, results or experience. No links, email addresses or phone numbers.
- Sign with the sender name and nothing after it. The address and stop link are added later.
- Use plain, polite English.`;

export interface DraftContext {
  product: ProductRecord;
  senderName: string;
  /** Names that may contain digits or words that would otherwise look like a claim. */
  names: (string | null | undefined)[];
  needsPrice: boolean;
  buyerQuantities?: number[];
}

const CURRENCY_SIGNS: Record<string, string[]> = {
  $: ["USD", "CAD", "AUD"],
  US$: ["USD"],
  "€": ["EUR"],
  "£": ["GBP"],
  RS: ["PKR"],
  DOLLAR: ["USD", "CAD", "AUD"],
  EURO: ["EUR"],
  POUND: ["GBP"],
  RUPEE: ["PKR"],
};

const CURRENCY = "US\\$|[$€£¥₹]|(?<!\\p{L})(?:USD|EUR|GBP|PKR|CAD|AUD|Rs)\\b\\.?|(?<!\\p{L})(?:dollar|euro|pound|rupee|cent)s?\\b";
const CURRENCY_BEFORE = new RegExp(`(${CURRENCY})\\s?$`, "iu");
const CURRENCY_AFTER = new RegExp(`^\\s?(${CURRENCY})`, "iu");
const PER_PIECE = /^\s?(?:(?:per|a)\s(?:piece|unit|item|garment|set)\b|each\b|apiece\b|\/\s?(?:pc|piece|unit))/i;
const PRICE_WORD = /\b(?:prices?|priced|costs?|charge)\b[^.?!\d]{0,25}$/i;
const PIECES =
  "pieces?|pcs|units?|items?|garments?|sets?|orders?|hoodies?|tracksuits?|jackets?|suits?|t-?shirts?|shirts?|uniforms?|joggers?|sweatshirts?|instruments?";
const QUANTITY_AFTER = new RegExp(`^[\\s-]?\\+?\\s?(?:[\\p{L}-]+\\s){0,2}?(?:${PIECES})\\b`, "iu");
const MINIMUM_BEFORE = /\b(?:minimums?|moq|min\.?|at least|(?:start|begin)(?:s|ing)?\s(?:at|from))\b[^.?!\d]{0,30}$/i;
const MINIMUM_AFTER = /^[\s-]?(?:[\p{L}-]+\s){0,2}?(?:minimum|moq|or more)\b/iu;
const TIME_AFTER = /^[\s-]?(?:(working|business)\s)?(day|week|month|hour|year)s?\b/i;

const MONTH_OR_DAY =
  "january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|christmas|easter";
const NUMBER_WORDS =
  "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|dozen|half|few|couple of|several";
const DELIVERY = /\b(?:deliver\w*|ship\w*|ready|arriv\w*|dispatch\w*|turnaround|lead time)\b/i;

const BANNED: [RegExp, string][] = [
  [new RegExp(`\\b(?:${NUMBER_WORDS})[\\s-](?:[\\p{L}-]+\\s)?(?:days?|weeks?|months?|years?|hours?|dollars?|percent|${PIECES})\\b`, "iu"), "a number is written in words"],
  [/\b(?:one|a|an)[\s-](?:single\s)?(?:day|week|month|hour)\b/i, "a time is written in words"],
  [new RegExp(`\\b(?:prices?|priced|costs?)\\b[^.?!\\d]{0,20}\\b(?:one|${NUMBER_WORDS})\\b`, "i"), "a price is written in words"],
  [/\b(?:within|in)\s(?:just\s)?(?:days|weeks|hours)\b/i, "it states a vague delivery time"],
  [/\b(?:hundreds|thousands|dozens|scores|millions) of\b/i, "it makes a vague number claim"],
  [new RegExp(`\\b(?:by|before|until|in|on|from|end of|mid|early|late)[\\s-](?:${MONTH_OR_DAY})\\b`, "i"), "it states a date"],
  [/\b(?:no|zero|without(?: a| any)?)\s(?:minimums?|moq)\b/i, "it claims there is no minimum"],
  [/\bfree\s(?:shipping|delivery|of charge)\b/i, "it promises something free"],
  [/\b(?:discount\w*|cheapest|lowest price|best price|half price|(?:low|cheap)(?:er)? prices?|prices? (?:is|are) (?:very |really |so )?(?:low|cheap))\b/i, "it claims a special price"],
  [/\b(?:act now|hurry|last chance|limited time|only today|urgent(?:ly)?|don't miss)\b/i, "it puts pressure on the buyer"],
  [/\b(?:our (?:clients|customers) (?:include|such as|like)|trusted by|award|years of experience|we (?:have worked|already work|work) with (?:brands|clients|companies|many))/i, "it claims clients or experience that are not in our record"],
  [/https?:|www\.|\S@\S|\b[a-z0-9-]+\.(?:com|net|org|io|co|shop|store|biz|info|us|uk|pk|example)\b/i, "it contains a link or an address"],
  [/[^\P{N}0-9]/u, "it uses unusual digits"],
];

const CERTIFICATE =
  /\b(?:certif\w*|accredit\w*|oeko\W?tex|gots|bsci|sedex|iso(?:\s?\d+)?|fda|grs)\b/i;
const CERTIFICATE_MARK = /\b(?:CE|WRAP)\b/;
const CERTIFICATE_NAME = /\b(?:oeko\W?tex|gots|bsci|sedex|iso(?:\s?\d+)?|fda|grs)\b/gi;

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function draftProblems(draft: { subject: string; body: string }, context: DraftContext): string[] {
  const { product, senderName } = context;
  const problems: string[] = [];

  const words = wordCount(draft.body);
  if (words < MIN_WORDS || words > MAX_WORDS) {
    problems.push(`the body has ${words} words, not ${MIN_WORDS} to ${MAX_WORDS}`);
  }
  if ((draft.body.match(/[?？]/g) ?? []).length !== 1) problems.push("the body must have exactly one question mark");
  if (/[?？]/.test(draft.subject)) problems.push("the subject must not be a question");
  if (/[\r\n]/.test(draft.subject)) problems.push("the subject must be one line");
  if (!draft.body.includes(senderName.trim())) problems.push("the sender name is missing");
  if (!saysMadeInPakistan(draft.body)) problems.push("it must say plainly that we make the goods in Pakistan");
  if (context.needsPrice && product.price_tiers.length === 0 && !draft.body.includes(PLACEHOLDERS.price)) {
    problems.push(`our record has no price, so the body must contain ${PLACEHOLDERS.price}`);
  }

  let text = `${draft.subject}\n${draft.body}`.replace(/[’‘]/g, "'");
  for (const placeholder of Object.values(PLACEHOLDERS)) text = text.replaceAll(placeholder, "PLACEHOLDER");
  if (/[[\]{}]/.test(text)) problems.push("it contains square brackets that are not one of the placeholders");

  text = maskNames(text, [senderName, product.name, ...context.names]);
  for (const [pattern, problem] of BANNED) if (pattern.test(text)) problems.push(problem);
  if (/\bfree samples?\b|\bsamples?\b[^.?!\n]{0,20}\bfree\b/i.test(text) && product.sample_price !== 0) {
    problems.push("it promises a free sample");
  }
  if (product.minimum_order === null && /\b(?:low|small|flexible)\s(?:minimums?|moq)\b/i.test(text)) {
    problems.push("it makes a claim about a minimum that is not in our record");
  }
  if (sentences(text).some((sentence) => DELIVERY.test(sentence) && /\b(?:tomorrow|today|tonight|overnight|same[- ]day|next (?:week|month|day)|this (?:week|month))\b/i.test(sentence))) {
    problems.push("it states a delivery time that is not in our record");
  }
  problems.push(...certificateProblems(text, product), ...numberProblems(text, product, context.buyerQuantities ?? []));
  return [...new Set(problems)];
}

function saysMadeInPakistan(body: string): boolean {
  return sentences(body).some(
    (sentence) =>
      /\bPakistan\b/i.test(sentence) &&
      /\b(?:made|make|makes|making|manufactur\w*|produc\w*|sewn|sew|factory|workshop)\b/i.test(sentence) &&
      !/\b(?:not|never|no longer|\w+n['’]t)\b/i.test(sentence),
  );
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
}

function maskNames(text: string, names: (string | null | undefined)[]): string {
  return names
    .map((name) => name?.trim() ?? "")
    .filter((name) => /\p{L}{2}/u.test(name) && name.length <= 80)
    .sort((a, b) => b.length - a.length)
    .reduce(
      (masked, name) => masked.replace(new RegExp(`(?<![\\p{L}\\p{N}])${flexible(name)}(?![\\p{L}\\p{N}])`, "giu"), "Name"),
      text,
    );
}

function describedIn(product: ProductRecord): string {
  return [product.description, product.fabric ?? "", product.name].join("\n");
}

function certificateProblems(text: string, product: ProductRecord): string[] {
  if (!CERTIFICATE.test(text) && !CERTIFICATE_MARK.test(text)) return [];
  if (!product.certificate_path) return ["it mentions a certificate, but our record has none"];
  const described = describedIn(product).toLowerCase();
  const unknown = (text.match(CERTIFICATE_NAME) ?? []).some((name) => !described.includes(name.toLowerCase()));
  return unknown ? ["it names a certificate that is not in our record"] : [];
}

function parseNumber(token: string): number {
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(token)) return Number(token.replaceAll(",", ""));
  return /^\d+(?:\.\d+)?$/.test(token) ? Number(token) : NaN;
}

function numbersIn(text: string) {
  const range = "\\d[\\d.,]*\\s?(?:-|–|to)\\s?";
  return [...text.matchAll(/\d+(?:[.,]\d+)*/g)].map((match) => ({
    value: parseNumber(match[0]),
    before: text.slice(0, match.index).replace(new RegExp(`${range}$`), ""),
    after: text.slice(match.index + match[0].length).replace(/^\s?(?:-|–|to)\s?\d[\d.,]*\d|^\s?(?:-|–|to)\s?\d/, ""),
  }));
}

function describedKey(item: { value: number; after: string }): string {
  return `${item.value}|${(item.after.match(/^\s?-?(%?\s?(?:\p{L}+|\/)?)/u)?.[1] ?? "").replace(/\s/g, "").toLowerCase()}`;
}

function currencyMatches(sign: string, currency: string): boolean {
  const key = sign.toUpperCase().replace(/\.$/, "");
  return (CURRENCY_SIGNS[key] ?? CURRENCY_SIGNS[key.replace(/S$/, "")] ?? [key]).includes(currency.toUpperCase());
}

function numberProblems(text: string, product: ProductRecord, buyerQuantities: number[]): string[] {
  const problems = new Set<string>();
  const tierPrices = product.price_tiers.map((tier) => tier.unit_price);
  const tierQuantities = product.price_tiers.map((tier) => tier.min_quantity);
  const described = new Set(numbersIn(describedIn(product)).map(describedKey));
  const cleaned = text.replace(/\b(?:B2B|B2C|D2C)\b/g, "").replace(/\b(USD|EUR|GBP|PKR|CAD|AUD|Rs)(?=\d)/gi, "$1 ");
  let statesMinimum = false;
  let belowMinimum = false;

  for (const sentence of sentences(cleaned)) {
    const aboutSamples = /\bsamples?\b/i.test(sentence);
    const prices: number[] = [];
    const quantities: number[] = [];

    for (const item of numbersIn(sentence)) {
      const { value, before, after } = item;
      const sign = before.match(CURRENCY_BEFORE)?.[1] ?? after.match(CURRENCY_AFTER)?.[1];
      if (sign || PER_PIECE.test(after) || (PRICE_WORD.test(before) && !QUANTITY_AFTER.test(after) && !TIME_AFTER.test(after))) {
        const known = tierPrices.includes(value) || (aboutSamples && value === product.sample_price);
        if (!known) problems.add("it states a price that is not in our record");
        if (sign && !currencyMatches(sign, product.currency)) problems.add("it uses the wrong currency");
        if (tierPrices.includes(value)) prices.push(value);
        continue;
      }
      const time = after.match(TIME_AFTER);
      if (time) {
        const days = { day: 1, week: 7 }[time[2].toLowerCase()] ?? NaN;
        if (time[1] || product.lead_time_days === null || value * days !== product.lead_time_days) {
          problems.add("it states a number of days that is not in our record");
        }
        continue;
      }
      if (MINIMUM_BEFORE.test(before) || MINIMUM_AFTER.test(after)) {
        if (value !== product.minimum_order) problems.add("it states a minimum that is not in our record");
        else statesMinimum = true;
        quantities.push(value);
        continue;
      }
      if (described.has(describedKey(item))) continue;
      if (/\bsizes?\b/i.test(sentence) && product.sizes.includes(String(value))) continue;
      if (QUANTITY_AFTER.test(after) && [product.minimum_order, ...tierQuantities, ...buyerQuantities].includes(value)) {
        if (product.minimum_order !== null && value < product.minimum_order) belowMinimum = true;
        quantities.push(value);
        continue;
      }
      problems.add("it states a number that is not in our record");
    }

    if (prices.length === 1 && quantities.length === 1 && !aboutSamples) {
      const tier = product.price_tiers
        .filter((candidate) => candidate.min_quantity <= quantities[0])
        .sort((a, b) => b.min_quantity - a.min_quantity)[0];
      if (tier?.unit_price !== prices[0]) problems.add("the price does not belong to that quantity");
    }
  }
  if (belowMinimum && !statesMinimum) problems.add("it accepts a quantity below our minimum without saying so");
  return [...problems];
}
