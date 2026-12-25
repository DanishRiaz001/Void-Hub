import { looksLikeInstruction, type CompanyPage } from "@/lib/ai/evidence";
import { compact, homeFirst, isAboutPage, isHomePage, linesOf, sentencesOf, wordCount } from "./read-text";

const GOODS =
  /\b(hood(?:ie|y)s?|sweatshirts?|sweaters?|sweatpants|sweats|t-?shirts?|tees|tops|shirts?|polos?|tracksuits?|joggers?|jackets?|coats?|parkas?|vests?|gilets?|jerseys?|kits?|shorts|pants|trousers|jeans|denim|leggings|activewear|sportswear|gym ?wear|streetwear|workwear|uniforms?|scrubs|apparel|clothing|clothes|garments?|knitwear|fleece|caps?|hats?|beanies?|socks?|gloves?|leather|leathers|suits?|merch(?:andise)?|teamwear|embroidery|printing|instruments?|kapuzenpullover|pullover|bekleidung|kleidung|jacken|vêtements)\b/giu;
const DETAIL =
  /\b(cotton|organic|fleece|heavy|heavyweight|gsm|oz|leather|wool|linen|recycled|hand ?made|made|own (?:label|brand|designs?)|our own|custom|small (?:runs?|batch(?:es)?)|local|for (?:\p{L}+))\b/giu;
const NOISE =
  /\b(cookies?|privacy|newsletter|subscribe|sign ?up|log ?in|cart|checkout|shipping|delivery|returns?|refunds?|terms|copyright|all rights reserved|gift ?cards?|sold out|add to|wish ?list|password|account|javascript|discount|coupon|reviews?|stars?|loading)\b|©|%|[$€£]\s?\d|\d\s?(?:usd|eur|gbp)\b|@|https?:|www\.|\((?:mailto|tel):/iu;
const CALL_TO_ACTION = /^(shop|buy|discover|explore|view|see|browse|order|click|find|get|check)\b/i;
const LONGEST = 200;

type Sentence = { text: string; score: number };

function distinct(text: string, pattern: RegExp): number {
  return new Set([...text.matchAll(pattern)].map((match) => match[0].toLowerCase().replace(/s$/, ""))).size;
}

function shorten(text: string): string {
  if (text.length <= LONGEST) return text;
  const cut = text.slice(0, LONGEST - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s,;:–—-]+$/, "")}…`;
}

/** One sentence from the pages that says what the company sells, copied as written. */
export function readGoods(pages: CompanyPage[], companyName: string): string | null {
  const name = compact(companyName);
  const found: Sentence[] = [];
  homeFirst(pages).forEach((page) => {
    const lines = linesOf(page.text);
    const pageBonus = isHomePage(page.url) ? 3 : isAboutPage(page.url) ? 2 : 0;
    lines.forEach((line, index) => {
      for (const text of sentencesOf(line)) {
        const goods = distinct(text, GOODS);
        const words = wordCount(text);
        if (!goods || words < 4 || words > 60 || NOISE.test(text) || looksLikeInstruction(text) || compact(text) === name) continue;
        const score =
          3 * Math.min(goods, 3) +
          Math.min(distinct(text, DETAIL), 3) +
          pageBonus +
          (index < 8 ? 1 : 0) +
          (/\b(we|our)\b/i.test(text) ? 1 : 0) -
          (CALL_TO_ACTION.test(text) ? 2 : 0) -
          (text.length > LONGEST ? 2 : 0);
        found.push({ text, score });
      }
    });
  });
  const best = found.reduce<Sentence | null>((top, sentence) => (!top || sentence.score > top.score ? sentence : top), null);
  return best ? shorten(best.text) : null;
}

const KINDS: [string, RegExp][] = [
  ["clothing factory", /\b(clothing|apparel|garments?|sportswear|hoodies?|textiles?|leather)\s+(manufacturers?|factory|factories|exporters?)\b|\bmanufactur\w*\s+(and|&)\s+export/i],
  ["medical supplier", /\b(surgical|medical|dental|hospital|veterinary)\s+(instruments?|supplies|supplier|equipment|tools|products)\b|\bmedical suppl/i],
  ["print shop", /\b(print shop|screen[- ]?print\w*|dtg print\w*|custom print\w*|print(ing)? services?|embroidery (shop|services?)|heat press|print on demand|we print (your|on|custom)|your logo)\b/i],
  ["uniform shop", /\b(uniforms|workwear|hi-?vis|scrubs|chef'?s? (jackets?|wear)|corporate wear|(school|work|medical|chef|hotel|staff|corporate|security|kitchen) uniform)\b/i],
  ["teamwear supplier", /\b(team ?wear|team kits?|club kits?|club (clothing|apparel)|kits for (clubs|teams))\b/i],
  ["motorbike gear shop", /\b(motor(bike|cycle)s?|moto)\b.{0,40}\b(jackets?|suits?|gear|leathers?|gloves?|clothing|apparel)\b/i],
  ["boutique", /\bboutiques?\b/i],
  ["sportswear brand", /\b(gym (clothing|wear|apparel)|gymwear|activewear|sportswear|athleisure|training wear|fitness (clothing|apparel|wear))\b/i],
  ["streetwear brand", /\bstreetwear\b/i],
  ["clothing shop", /\b(we stock|brands we (carry|stock)|stockists? of|multi-?brand|concept store|clothing (store|shop)|menswear (store|shop)|womenswear (store|shop))\b/i],
];
const CLOTHING = /\b(hood(ie|y)s?|sweatshirts?|t-?shirts?|tees|tracksuits?|joggers|jackets?|apparel|clothing|clothes|garments?|knitwear|denim|fleece|kapuzenpullover|bekleidung)\b/i;

/** A few plain words for the kind of buyer, from words the site uses most. */
export function readBuyerType(pages: CompanyPage[]): string | null {
  const sentences = pages.flatMap((page) => linesOf(page.text).flatMap(sentencesOf)).filter((sentence) => !looksLikeInstruction(sentence));
  const hits = KINDS.map(([kind, pattern]) => [kind, sentences.filter((sentence) => pattern.test(sentence)).length] as const);
  const best = hits.reduce<readonly [string, number] | null>((top, hit) => (hit[1] > (top?.[1] ?? 0) ? hit : top), null);
  if (best) return best[0];
  return sentences.some((sentence) => CLOTHING.test(sentence)) ? "clothing brand" : null;
}
