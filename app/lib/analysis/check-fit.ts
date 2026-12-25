import type { CheckMessageInput, Mark } from "@/lib/ai/check-message";
import { aboutThem, hasWord, middleOf, sameWord, sentencesIn, tellingWords } from "./check-text";

type Sentence = { text: string; about: boolean; ours: boolean; details: string[] };

const weSay = (text: string) => /\b(?:we|our|us|we're|we've|we'd)\b/i.test(text);

/** Each sentence of the body, with the words from what they sell that it names. */
function readSentences({ body, company, product, senderName }: CheckMessageInput): Sentence[] {
  const theirs = tellingWords(company.what_they_sell ?? "");
  const ourWords = tellingWords(`${product.name} ${product.description}`);
  // "We make a cotton hoodie for you" names our own product, not their goods. "You sell hoodies" names theirs,
  // also in "Since you sell tees, our T-shirt may suit you", so each part of a sentence is read on its own.
  const named = (part: string) => {
    const words = tellingWords(part);
    const theirsHere = aboutThem(part) && !weSay(part);
    return theirs.filter((word) => words.some((one) => sameWord(one, word) && (theirsHere || !hasWord(ourWords, one))));
  };
  return sentencesIn(middleOf(body, company.company_name, [senderName])).map((text) => {
    const parts = text.split(/[,;:]\s+|\s+(?:and|but|so|because|since|while)\s+/i);
    return { text, about: aboutThem(text), ours: weSay(text), details: [...new Set(parts.flatMap(named))] };
  });
}

/** yes when the body names at least two things from what they sell (or all of it, when it is short). */
export function namesDetail(input: CheckMessageInput): Mark {
  const theirs = tellingWords(input.company.what_they_sell ?? "");
  if (!theirs.length) return "partly";
  const named = new Set(readSentences(input).flatMap(({ details }) => details)).size;
  return named >= Math.min(2, theirs.length) ? "yes" : named ? "partly" : "no";
}

// Words that join our product to their goods: "would suit", "next to the uniforms you sell", "your riders may also".
const bridge = new RegExp(
  [
    String.raw`\b(?:would|could|will|may|might|should|to|which|it|they|these|this) (?:also |really |well )?suit\b`,
    String.raw`\bsuits? (?:your|their|you|them|what|that)\b`,
    String.raw`\bsuit(?:able|ed) (?:for|to)\b`,
    String.raw`\b(?:would|could|will|may|might|should|to|also|it|they|these) fit\b`,
    String.raw`\bfits? (?:in|into|with|well|right)\b`,
    String.raw`\ba (?:good|great|natural|close) fit\b`,
    String.raw`\bgo(?:es)? (?:well )?with\b|\bsits? (?:well |nicely )?(?:in|with|beside)\b|\b(?:would|could|will|may|might|should|it|they) (?:also )?work (?:well |nicely )?(?:as|for|with)\b|\bworks? (?:well|nicely) (?:as|for|with)\b`,
    String.raw`\b(?:good|great|ideal|perfect|nice|natural) (?:base|blank|match|choice|option|addition) for\b|\b(?:in|to|into) (?:that|this|your|their) (?:range|line|collection|shop|store)\b`,
    String.raw`\b(?:next to|alongside|along with|close to|similar to|in line with|the same kind|like the ones?)\b`,
    String.raw`\bcomplements?\b|\badd(?:ed)? to your\b`,
    String.raw`\bfor (?:your|their|the) (?:[\p{L}'’-]+ ){0,2}(?:customers?|clients?|riders?|clubs?|teams?|shops?|stores?|range|line|label|brand|staff|practices?|members?|athletes?|players?|fans?|skaters?|prints?|printing|designs?|collections?|events?|schools?)\b`,
    String.raw`\b(?:your|their) (?:[\p{L}'’-]+ )?(?:customers|clients|riders|members|staff|players|athletes|skaters|buyers|shoppers|fans) (?:may|might|would|could|often|also|already|will|love|like|ask|need|want)\b`,
    String.raw`\bso (?:i|we) (?:think|thought|believe|hope)\b|\b(?:that|which) is why\b|\b(?:because|since|as) you (?:already )?(?:sell|make|print|supply|stock|offer|do|have)\b`,
  ].join("|"),
  "iu",
);
// Their own label, logo, name or colours on our product.
const personal =
  /\b(?:your|their|its|(?:each|every) [\p{L}-]+['’]s) (?:own )?(?:[\p{L}-]+['’]s )?(?:label|labels|logo|logos|brand name|name|colou?rs?|badges?|crests?|artwork|designs?|prints?)\b|\bunder (?:your|their) own\b|\bown (?:label|brand|colou?rs|logo|badge|name)\b/iu;

/** "a good base for your band merch": the words after "for your" are their own goods. */
function forTheirGoods(text: string, details: string[]): boolean {
  return [...text.matchAll(/\bfor (?:your|their) ((?:[\p{L}'’-]+ ){0,2}[\p{L}'’-]+)/giu)].some(([, words]) =>
    tellingWords(words).some((word) => hasWord(details, word)),
  );
}

/** yes when the body joins our product to what they sell, partly when it only hints at it, no when it only describes the product. */
export function explainsFit(input: CheckMessageInput, use: Mark): Mark {
  const sentences = readSentences(input);
  const joined = sentences.some(
    ({ text, details }, index) =>
      (bridge.test(text) && (details.length > 0 || (sentences[index - 1]?.details.length ?? 0) > 0)) || forTheirGoods(text, details),
  );
  const toThem = sentences.some(({ text, about }) => about && bridge.test(text));
  const ownLabel = sentences.some(({ text }) => personal.test(text));
  const linked = sentences.some(({ ours, details }) => ours && details.length > 0);
  const mark: Mark = joined || (ownLabel && (linked || toThem)) || (linked && toThem) ? "yes" : toThem || ownLabel || linked ? "partly" : "no";
  // An email cannot explain a fit that is not there.
  return use === "no" && mark === "yes" ? "partly" : mark;
}
