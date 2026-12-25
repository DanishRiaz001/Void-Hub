import type { Mark } from "@/lib/ai/check-message";
import { sentencesIn, withoutNames } from "./check-text";

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

// Questions that ask for a lot of work, or for an order.
const demanding =
  /\b(?:when (?:will|can|could) you (?:place|order|send|buy|pay)|place (?:an|your) (?:first )?order|how (?:many|much) .{0,30}(?:will|can|could) you (?:order|buy|take|pay)|(?:send|give|share) (?:me|us) (?:your|a|the|all) (?:full |complete |detailed )?(?:list|catalogu?e|catalog|requirements|details|specs|specifications|quantities|sizes|budget|tech ?packs?|designs?|needs|plans)|what (?:are|is) your (?:requirements|budget|needs|target|annual|monthly|volume|turnover)|(?:tell|show) (?:me|us) (?:everything|all about)|fill (?:in|out)|complete (?:the|our|a) (?:form|survey))\b/i;
// Questions that are fair, but take more than a few words to answer.
const open =
  /\b(?:schedule|book|arrange|set up|jump on|hop on|have) a (?:short |quick |brief |video )?(?:call|meeting|zoom|chat)\b|\b(?:tell|show) (?:me|us) (?:more|all|everything|about)\b|\bwhat do you think\b|^(?:how (?:many|much|do|does|did|would|can)|why)\b/i;
const yesOrNo = /^(?:would|shall|should|can|could|may|might|do|does|did|is|are|was|were|will|have|has|any chance|interested|ok|okay)\b/i;
const softAsk = /\b(?:let me know|tell me|i wonder) (?:if|whether)\b/i;

/** yes for one short question that the buyer can answer in a few words. */
export function easyQuestion(body: string): Mark {
  const marks = (body.match(/[?？]/g) ?? []).length;
  if (!marks) return softAsk.test(body) ? "partly" : "no";
  if (marks > 2) return "no";
  if (marks === 2) return "partly";
  const asked = sentencesIn(body).find((sentence) => /[?？]/.test(sentence)) ?? "";
  const question = asked.replace(/^[^\p{L}]+/u, "");
  // "If you ever need blanks, would you like a sample?" is still a yes or no question.
  const lastPart = question.split(/[,;:—–]\s*/).pop() ?? question;
  const words = wordCount(question);
  // "how you choose suppliers, what you pay and what you plan" is three questions in one.
  const asks = question.match(/\b(?:what|how|which|when|where|who|why)\b/gi)?.length ?? 0;
  if (demanding.test(question) || asks >= 3 || words > 40) return "no";
  if (open.test(question) || open.test(lastPart) || words > 30) return "partly";
  if (yesOrNo.test(question) || yesOrNo.test(lastPart)) return words <= 25 ? "yes" : "partly";
  return words <= 14 ? "yes" : "partly";
}

const spam =
  /\b(?:free|guarantee\w*|urgent\w*|act now|limited|offer ends|best (?:price|prices|quality|deal|deals|offer)|cheap\w*|lowest|discount\w*|deals?|save|win|winner|cash|profits?|amazing|incredible|exclusive|once in a lifetime|don.?t miss|last chance|important|hurry|sale)\b|[!$€£]|\p{Extended_Pictographic}/iu;
const vague =
  /^(?:hi|hello|hey|hello there|greetings(?: from pakistan)?|from pakistan|(?:a )?(?:quick )?(?:question|note|introduction|intro|inquiry|enquiry)|business (?:inquiry|enquiry)|introducing (?:us|ourselves)|(?:business |great |new |partnership )?(?:proposal|opportunity|cooperation|collaboration|partnership)(?: (?:request|opportunity))?|our products?|for you|just for you|checking in|touching base|follow(?:ing)?[ -]?up|(?:let'?s )?work(?:ing)? together|(?:let'?s )?(?:talk|connect)|can we talk|(?:a |an )?(?:quick )?(?:idea|offer|request)(?: for you)?|hello from \p{L}+)\W*$/iu;
const misleading =
  /^(?:invoice|receipt|payment|your order|order (?:confirmation|#?\d+)|your account|password|meeting (?:request|confirmed)|(?:our|your) (?:call|meeting|order)|thanks? (?:you )?for your (?:order|reply|message|interest|call))\b/i;
const topic =
  /\b(?:samples?|maker|manufactur\w*|factory|supplier|private label|own label|blanks?|made in|wholesale|production|cloth\w*|apparel|garments?|hood(?:ie|y)s?|hoodies|sweatshirts?|t-?shirts?|tees|shirts?|polos?|jackets?|coats?|joggers?|track ?suits?|trousers|jeans|denim|shorts|caps|hats?|beanies?|merch\w*|sportswear|activewear|teamwear|kits?|jerseys?|uniforms?|workwear|scrubs?|aprons?|tunics?|socks?|leather\w*|gloves?|suits?|motor\w*|riding|racing|instruments?|tools|scissors|forceps|surgical|dental|medical)\b/i;

const isLoudCase = (text: string) => {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.length >= 6 && letters.filter((letter) => /\p{Lu}/u.test(letter)).length / letters.length > 0.6;
};

const without = (text: string, names: string[]) => withoutNames(text, names).replace(/\s+/g, " ").trim();

/** yes when the subject is short and says what the email is about. Names are taken out first: a brand may be called "Free Range". */
export function clearSubject(subject: string, step: 1 | 2 | 3, names: { company: string; product: string }, topicWords: (text: string) => boolean): Mark {
  const reply = /^\s*(?:re|fwd?|aw|sv)\s*:\s*/i;
  if (step === 1 && reply.test(subject)) return "no";
  const own = subject.replace(reply, "").trim();
  const theirs = without(own, [names.company]);
  const bare = without(theirs, [names.product]).replace(/^(?:for|to|at|from|with|and)\s+|\s+(?:for|to|at|from|with|and)$/gi, "");
  if (!own || isLoudCase(own) || spam.test(bare) || vague.test(bare) || misleading.test(bare)) return "no";
  const onTopic = topic.test(theirs) || topicWords(theirs);
  // A short subject that names no goods says nothing, as in "Working together" or "Something you might like".
  if (!onTopic && wordCount(bare) <= 6) return "no";
  if (own.includes("?") || wordCount(own) > 10 || own.length > 70) return "partly";
  return onTopic ? "yes" : "partly";
}

// Phrases that push, boast or sound stiff and old.
const pushy =
  /\b(?:act now|order now|buy now|book now|reply (?:now|today|immediately|asap|quickly)|immediately|right away|asap|as soon as possible|hurry|last chance|limited (?:time|offer|slots?|spots?|stock)|don'?t (?:miss|wait)|do not (?:miss|wait)|before it'?s too late|filling up|selling fast|your competitors|you (?:must|need to|have to) (?:order|buy|act|reply|book|try|work|decide|choose)|waiting for your (?:urgent|quick|fast|positive|kind)|awaiting your (?:reply|response|order|positive)|guarantee\w*)\b/giu;
const boast =
  /\b(?:world[- ]class|best quality|(?:top|highest|premium|superior|finest|unbeatable|unmatched|excellent|outstanding|exceptional) quality|best in (?:the )?(?:world|market|industry|business|country)|(?:the )?(?:leading|largest|biggest|number one|no\.? ?1) (?:manufacturer|supplier|company|maker|factory|exporter)s?|industry[- ]leading|market[- ]leading|second to none|(?:nobody|no one|no other \w+) (?:makes|does|can|offers)|better than (?:anyone|any other|all|the rest|others|our competitors)|deserve the best|unbeatable|unmatched|amazing|incredible|revolutionary|game[- ]chang\w*|(?:to )?the next level|boost your|skyrocket|maximi[sz]e your|state[- ]of[- ]the[- ]art|cutting[- ]edge)\b/giu;
// Empty sales phrases that a person rarely says.
const empty =
  /\b(?:in today'?s (?:fast[- ]paced|competitive|busy|ever[- ]changing)|elevate your|unlock (?:new|your)|stand out from the crowd|look no further|one[- ]stop (?:shop|solution)|tailored solutions?|end[- ]to[- ]end|seamless(?:ly)?|take your (?:brand|business|shop) to)\b/giu;
const stiff =
  /\b(?:esteemed|to whom it may concern|dear (?:sir|madam)|sir\/madam|sir or madam|kindly|finds? you (?:well|in good)|humbl[ye]|respected|do the needful|revert (?:back|to)|hereby|good ?self|herewith|aforementioned|please find (?:attached|enclosed|below)|we are pleased to (?:inform|introduce|offer)|i am writing to (?:introduce|inform)|at your earliest convenience|(?:please )?do not hesitate|don'?t hesitate|thanking you in (?:advance|anticipation)|yours faithfully|synerg\w*|leverage|mutual(?:ly)? benefi\w*|win[- ]win|valued (?:customer|partner|client))\b/giu;
// Capital words that are not shouting.
const shortNames = new Set(["USD", "EUR", "GBP", "PKR", "CAD", "AUD", "GSM", "MOQ", "OEKO", "TEX", "GOTS", "BSCI", "SEDEX", "WRAP", "ISO", "FDA", "DTG", "OEM", "ODM", "LLC", "LTD", "GMBH", "XXL", "XXXL"]);

/** Points that make an email sound pushy, boastful or stiff. Each one counts once for each time it appears. */
export function unnaturalPoints(body: string): number {
  const phrases = [pushy, boast, empty, stiff].reduce((sum, list) => sum + (body.match(list)?.length ?? 0), 0);
  const capitals = (body.match(/\b\p{Lu}{4,}\b/gu) ?? []).filter((word) => !shortNames.has(word)).length;
  const shouts = (capitals >= 2 ? 1 : 0) + (/!{2,}/.test(body) || (body.match(/!/g)?.length ?? 0) >= 3 ? 1 : 0);
  const sentences = sentencesIn(body);
  const long = sentences.some((sentence) => wordCount(sentence) > 40) ? 1 : 0;
  // "They are black. They have armour. They come in four sizes. They are…" reads like a list, not a person.
  const starts = sentences.map((sentence) => sentence.split(/\s+/)[0].toLowerCase());
  const listLike = starts.some((word, index) => index >= 3 && starts.slice(index - 3, index + 1).every((one) => one === word)) ? 1 : 0;
  return phrases + shouts + long + listLike;
}

export const soundsNatural = (body: string): Mark => {
  const points = unnaturalPoints(body);
  return points === 0 ? "yes" : points === 1 ? "partly" : "no";
};
