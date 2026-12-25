import { draftProblems } from "@/lib/ai/draft-rules";
import type { ProductRecord } from "@/lib/ai/product";
import type { MessageStep } from "@/lib/ai/write-message";

export type Words = { subject: string; body: string };
export type Buyer = { company: string; person: string | null; whatTheySell: string | null };

// Every tip is a fixed sentence, so a tip can never hold an invented fact.
export const tips = {
  detail: "Name the product line you saw on their website.",
  noFacts: "We have no facts from their website. Open it and name one true thing that you see there.",
  fit: "Say in one sentence why this product suits what they sell.",
  otherProduct: "This product may not suit them. Choose another product for this lead, or say why it fits what they sell.",
  question: "End with one easy question that they can answer in a few words.",
  subject: "Write a short, honest subject that says what you offer, with no big promises.",
  subjectReply: "Take \"Re:\" or \"Fwd:\" out of the subject. This is a first message, not an answer.",
  subjectCapitals: "Do not write the subject in capital letters.",
  natural: "Use plain, friendly words. Take out phrases that boast or push.",
  oneWriter: "Read it aloud and make every sentence sound like you.",
  company: "Check the company name in the text. It is not the name of this lead.",
  person: "Check the name in the greeting. It is not the name of this lead.",
  tooShort: "Make it a little longer. Between 50 and 110 words works best.",
  tooLong: "Make it shorter. Between 50 and 110 words works best.",
  oneQuestion: "Ask exactly one question, and put no question in the subject.",
  sender: "End with your sender name.",
  pakistan: "Say plainly that you make the goods in Pakistan.",
  numbers: "Check the prices, quantities and days. They must be the same as in Products.",
  certificate: "Take out the certificate, or add it to the product first.",
  link: "Take out links and email addresses. The stop link is added for you.",
  claims: "Take out promises and claims that are not in your product record.",
} as const;

const tipFor: [RegExp, string][] = [
  [/the subject must be one line/, tips.subject],
  [/question/, tips.oneQuestion],
  [/sender name/, tips.sender],
  [/Pakistan/, tips.pakistan],
  [/certificate/, tips.certificate],
  [/link or an address/, tips.link],
  [/puts pressure/, tips.natural],
  [/special price|something free|free sample|clients|vague number/, tips.claims],
  [/price|currency|minimum|quantity|number|days|digits|time|date/, tips.numbers],
];

function tipForProblem(problem: string): string {
  const words = problem.match(/^the body has (\d+) words/);
  if (words) return Number(words[1]) < 50 ? tips.tooShort : tips.tooLong;
  return tipFor.find(([pattern]) => pattern.test(problem))?.[1] ?? tips.claims;
}

const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const squash = (text: string) => plain(text).replace(/[^\p{L}\p{N}]/gu, "");
const wordsOf = (text: string): string[] => plain(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Exact enough for "Kerb" and "Kerb & Co", but not for another name. */
export function sameName(written: string, real: string | null): boolean {
  const [a, b] = [squash(written), squash(real ?? "")];
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = [wordsOf(written), wordsOf(real!)].sort((one, two) => one.length - two.length);
  return (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b)) || short.some((word) => word.length > 1 && !commonName.has(word) && long.includes(word));
}

const commonName = new Set([
  "the", "and", "for", "company", "brand", "clothing", "apparel", "wear", "goods", "supply", "shop", "store", "studio", "group", "inc", "llc", "ltd", "limited", "team", "your",
]);
const nobody = new Set([
  "there", "team", "all", "everyone", "friend", "friends", "folks", "the", "and", "at", "of", "to", "sir", "madam", "or", "buyer", "buying", "purchasing",
  "manager", "owner", "mr", "mrs", "ms", "miss", "dr", "again", "whom", "it", "may", "concern", "customer", "dear", "in", "crew",
]);

export function greetedName(body: string): string | null {
  const line = body.trim().split("\n")[0];
  const found = line.match(/^(?:hello|hi|hey|dear|greetings|good (?:morning|afternoon|day|evening))\s+([^,!.:;\n]{1,80})/i)?.[1];
  // "Hello I am Sam" has no name after the greeting.
  if (!found || /^(?:i|we|my|our|this|i'm|i’m)\b/i.test(found)) return null;
  const left = wordsOf(found).filter((word) => !nobody.has(word));
  return left.length > 0 && left.length <= 6 ? left.join(" ") : null;
}

const everyday = new Set([
  "they", "their", "them", "this", "that", "with", "from", "under", "sell", "sells", "selling", "sold", "make", "makes", "made", "making", "offer", "offers", "have",
  "company", "business", "brand", "brands", "product", "products", "goods", "items", "range", "ranges", "label", "labels", "quality", "website", "online", "store", "shop",
  "name", "also", "such", "like", "other", "more", "many", "your", "yours", "ours", "into", "each", "every", "people", "customers", "which", "where", "including", "various",
]);
const stem = (word: string) => word.replace(/(?:ies|es|s|ing|ed)$/, "");
const telling = (text: string) => new Set(wordsOf(text).filter((word) => word.length > 3 && !everyday.has(word)).map(stem));

const shared = (one: Set<string>, other: Set<string>) => [...one].filter((word) => other.has(word)).length;

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);
const aboutThem = (body: string) =>
  sentences(body).filter((sentence) => /\b(?:you|your|yours)\b/i.test(sentence) || /["“]/.test(sentence)).map(telling);

/** How many words from their website one sentence about the buyer uses. Null when the website text has no telling words. */
export function detailWords(body: string, whatTheySell: string): number | null {
  const facts = telling(whatTheySell);
  return facts.size === 0 ? null : Math.max(0, ...aboutThem(body).map((words) => shared(words, facts)));
}

/** "for Falcon Riders" in an email to Ridgeline Moto. One capital word alone may be anything, so it does not count. */
export function namesAnotherCompany({ subject, body }: Words, known: (string | null)[]): boolean {
  // In "Organic Hoodies for Your Brand" every word has a capital letter, so capitals say nothing there.
  const plainSubject = /(?<!\p{L})\p{Ll}{4,}/u.test(subject) ? subject : "";
  const named = [...`${plainSubject}\n${body}`.matchAll(/\b(?:for|at|that|with|about|of)\s+(\p{Lu}[\p{L}'’]+(?: (?:& |and )?\p{Lu}[\p{L}'’]+)+)/gu)];
  return named.some(([, name]) => !/^(?:your|our|my|the|this)\b/i.test(name) && !known.some((other) => sameName(name, other)));
}

/** Goods of the same family: a shop that sells one of these can also sell or use our product. */
const family: Record<ProductRecord["category"], string> = {
  clothing: "hoodie sweatshirt shirt jacket tracksuit jogger sweatpants clothing clothes apparel streetwear sportswear activewear gymwear singlet jersey tops denim jeans trousers shorts merch beanie",
  motorbike: "motorbike motorcycle moto biker rider riding racing",
  uniform: "uniform scrub workwear apron tunic chefwear",
  medical: "medical surgical dental clinic hospital instrument scrub",
};

const spamSubject =
  /\b(?:free|guarantee\w*|urgent\w*|act now|limited|offer ends|best (?:price|prices|quality|deal|deals|offer)|cheap\w*|lowest|discount\w*|deals?|save|win|winner|cash|profits?|100%|amazing|incredible|exclusive|once in a lifetime|don.?t miss|last chance|important|hurry)\b|[!$€£]{1,}|\p{Extended_Pictographic}/iu;
const vagueSubject =
  /^(?:hi|hello|hey|greetings|(?:a )?(?:quick )?(?:question|introduction|intro|inquiry|enquiry)|(?:business |great |new |partnership )?(?:proposal|opportunity|cooperation|collaboration|partnership)|our products?|follow(?:ing)?[ -]?up)\W*$/i;
const loud =
  /\b(?:world[- ]class|best quality|(?:top|highest|premium|superior|finest|unbeatable|unmatched) quality|leading (?:manufacturer|supplier|company|maker)|number one|no\.? ?1|unbeatable|amazing|incredible|once in a lifetime|guarantee\w*|game[- ]chang\w*|revolutionary|to the next level|boost your|maximi[sz]e|as soon as possible|asap|immediately|right away|you (?:must|need to|have to)|waiting for your (?:urgent|quick|fast|positive)|do not (?:miss|wait)|don.?t (?:miss|wait))\b/giu;
const stiff =
  /\b(?:esteemed|to whom it may concern|dear sir|sir\/madam|sir or madam|kindly|finds? you (?:well|in)|humbl[ye]|respected|do the needful|revert back|hereby|good self|synerg\w*|leverage|mutual(?:ly)? benefi\w*|win[- ]win)\b/giu;

const isLoudCase = (text: string) => {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.length >= 6 && letters.filter((letter) => /\p{Lu}/u.test(letter)).length / letters.length > 0.6;
};

export type CodeFindings = {
  /** These cap the score at 4. */
  hard: string[];
  /** [YOUR PRICE] and the like. AI cannot fill them in, only the owner. */
  placeholders: string[];
  /** The highest mark that a point can still get, with the tip that goes with it. */
  weak: { point: "detail" | "subject" | "natural"; mark: "partly" | "no"; tip: string }[];
  /** The lowest mark for what the code can see for itself, because the AI sometimes misses it. */
  sure: Partial<Record<"detail" | "fit" | "question" | "subject", "yes" | "partly">>;
};

export type RuleInput = Words & { step: MessageStep; buyer: Buyer; product: ProductRecord; senderName: string };

export function codeFindings({ subject, body, step, buyer, product, senderName }: RuleInput): CodeFindings {
  const placeholders = [...new Set(`${subject} ${body}`.match(/\[[^\]]+\]/g) ?? [])];
  const hard = draftProblems({ subject, body }, { product, senderName, names: [buyer.company, buyer.person], needsPrice: false })
    .filter((problem) => !(placeholders.length && /square brackets/.test(problem)))
    .map(tipForProblem);

  const greeted = greetedName(body);
  if (greeted && !sameName(greeted, buyer.person) && !sameName(greeted, buyer.company)) hard.unshift(tips.person);
  const facts = buyer.whatTheySell?.trim() ?? "";
  if (namesAnotherCompany({ subject, body }, [buyer.company, buyer.person, facts, product.name, senderName])) hard.unshift(tips.company);
  const details = detailWords(body, facts);
  if (details === 0) hard.push(tips.detail);

  const weak: CodeFindings["weak"] = [];
  if (!facts) weak.push({ point: "detail", mark: "partly", tip: tips.noFacts });
  if (step === 1 && /^\s*(?:re|fwd?|aw|sv)\s*:/i.test(subject)) weak.push({ point: "subject", mark: "no", tip: tips.subjectReply });
  if (isLoudCase(subject)) weak.push({ point: "subject", mark: "no", tip: tips.subjectCapitals });
  // A brand may be called "Free Range", and a follow-up really is an answer in the same thread.
  const ownSubject = [buyer.company, product.name]
    .reduce((text, name) => text.replaceAll(name, "Name"), step === 1 ? subject : subject.replace(/^\s*re\s*:\s*/i, ""));
  if (spamSubject.test(ownSubject) || vagueSubject.test(ownSubject.trim())) weak.push({ point: "subject", mark: "no", tip: tips.subject });
  else if (ownSubject.length > 70) weak.push({ point: "subject", mark: "partly", tip: tips.subject });
  const phrases = (body.match(loud)?.length ?? 0) + (body.match(stiff)?.length ?? 0) + Math.max(0, (body.match(/!/g)?.length ?? 0) - 1);
  if (phrases > 2) hard.push(tips.natural);
  else if (phrases > 0) weak.push({ point: "natural", mark: phrases > 1 ? "no" : "partly", tip: tips.natural });

  const theirs = telling(facts);
  const offer = telling(`${product.name} ${product.category}`);
  const sure: CodeFindings["sure"] = {};
  if (details !== null && details > 1) sure.detail = "partly";
  const related = new Set([...offer, ...wordsOf(family[product.category]).map(stem)]);
  const sameGoods = new Set([...related].filter((word) => theirs.has(word)));
  if (aboutThem(body).some((words) => shared(words, sameGoods) > 0)) sure.fit = "partly";
  const questions = sentences(body).filter((sentence) => sentence.trim().endsWith("?"));
  if (questions.length === 1 && wordsOf(questions[0]).length <= 20) sure.question = "partly";
  const topic = telling(ownSubject);
  if (shared(topic, offer) + shared(topic, theirs) > 0) sure.subject = "yes";
  return { hard: [...new Set(hard)], placeholders, weak, sure };
}
