import { flexible } from "@/lib/ai/evidence";
import { singular } from "./judge-goods";

export const sentencesIn = (text: string): string[] =>
  text.split(/(?<=[.!?])\s+|\n+/).map((sentence) => sentence.trim()).filter(Boolean);

const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’‘]/g, "'");

/** "Printed", "printing" and "prints" all become "print", and "hoodies" becomes "hoody". */
export function stem(word: string): string {
  const one = singular(word.replace(/hoodie/g, "hoody"));
  const cut = one.replace(/(?:ing|ed|er)$/, "");
  if (cut.length >= 3) return cut;
  // "dyed" becomes "dye", like "dyeing".
  return /[aeiouy]ed$/.test(one) ? one.slice(0, -1) : one;
}

/** "skate" and "skater" are the same word here, "club" and "clubhouse" are not. */
export const sameWord = (one: string, other: string) =>
  one === other ||
  (Math.min(one.length, other.length) >= 4 && Math.abs(one.length - other.length) <= 2 && (one.startsWith(other) || other.startsWith(one)));

export const hasWord = (words: string[], word: string) => words.some((one) => sameWord(one, word));

// Words that fit any company, so they are never a detail.
const common = new Set(`the and for with from under into onto over than that this these those then there here they their them you your yours our ours
who what which where when how all any each every some many more most much very also just only such like other others own same new well good great
best high range line product goods item thing stuff business company brand label shop store online website site web page collection customer
client people sell selling sold make made making offer offering have has had are is was were been being can will would could should may might its
not but per via plus etc including include various wide full both world kind sort lot lots way ways help get got see saw seen look year day week
time also come small big large little quality really thank thanks hello dear regards wish wishes one two`.split(/\s+/));

const isCommon = (word: string) => common.has(word) || common.has(stem(word));

/** The words of a text that say something, stemmed, each once. */
export const tellingWords = (text: string): string[] =>
  [...new Set((plain(text).match(/\p{L}+/gu) ?? []).filter((word) => word.length >= 3 && !isCommon(word)).map(stem))];

export const greetingStart = /^(?:hello|hi|hey|dear|greetings|good (?:morning|afternoon|evening|day))\b/i;
/** A line that is only a greeting, such as "Hello Avery,". */
export const greetingLine = /^(?:hello|hi|hey|dear|greetings|good (?:morning|afternoon|evening|day))\b[^.!?\n]{0,50}[,!:.]?$/i;
export const signOffLine =
  /^(?:kind(?:est)? regards|best regards|warm(?:est)? regards|regards|best wishes|warm wishes|all the best|best|many thanks|thanks(?: again| so much| a lot)?|thank you(?: very much| again| so much)?|cheers|sincerely|yours sincerely|yours faithfully|yours truly|with thanks|respectfully|take care|speak soon)\s*[,.!]?$/i;

export const linesIn = (text: string) => text.split(/\r?\n/).map((line) => line.trim());

const nameIn = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${flexible(name)}(?![\\p{L}\\p{N}])`, "giu");
const usable = (name: string | null | undefined): name is string => Boolean(name && /\p{L}{2}/u.test(name) && name.trim().length <= 80);

/** Takes names out of a text, the longest first. */
export const withoutNames = (text: string, names: (string | null | undefined)[], instead = " ") =>
  names.filter(usable).sort((a, b) => b.length - a.length).reduce((left, name) => left.replace(nameIn(name.trim()), instead), text);

/**
 * The body without the greeting and the sign-off. The company name becomes "them", so a sentence with it is about the buyer,
 * but the name alone is never a detail.
 */
export function middleOf(body: string, company: string, others: (string | null | undefined)[]): string {
  const lines = linesIn(body);
  const first = lines.findIndex(Boolean);
  if (first >= 0) {
    const line = lines[first];
    const greeting = line.match(/^(?:hello|hi|hey|dear|greetings|good (?:morning|afternoon|evening|day))\b[^,!:\n]{0,40}[,!:]\s*/i);
    if (greeting) lines[first] = line.slice(greeting[0].length);
    else if (greetingStart.test(line) && line.split(/\s+/).length <= 5) lines[first] = "";
  }
  let end = lines.length;
  for (let index = lines.length - 1; index > first; index--) {
    if (signOffLine.test(lines[index])) {
      end = index;
      break;
    }
  }
  return withoutNames(withoutNames(lines.slice(0, end).join("\n"), [company], "them"), others);
}

/** A sentence that talks about the buyer. */
export const aboutThem = (sentence: string) => /\b(?:you|your|yours|you're|you've|they|their|them|theirs)\b/i.test(sentence) || /["“]/.test(sentence);
