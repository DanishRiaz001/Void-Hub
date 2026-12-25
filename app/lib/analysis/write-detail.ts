import { looksLikeInstruction } from "@/lib/ai/evidence";
import { productWords, wordsOf } from "./judge-goods";

export type Detail = {
  /** Words copied exactly from what_they_sell. */
  text: string;
  /** The same words as they read in the middle of our sentence: "heavy hoodies", not "Heavy Hoodies". */
  inBody: string;
  /** True when the words name goods, such as "heavyweight hoodies and sweats". */
  goods: boolean;
};

const list = (words: string) => new Set(words.trim().split(/\s+/));

const GOODS = list(`
  hoodie hoody hoodies sweatshirt sweater sweatpants sweats sweatsuit t-shirt tshirt tee tops shirt polo tracksuit jogger
  jacket coat parka vest gilet jersey kits shorts pants trousers jeans denim leggings activewear sportswear gymwear streetwear
  workwear outerwear loungewear knitwear menswear womenswear kidswear teamwear uniform scrubs apparel clothing clothes garment
  fleeces caps hat beanie socks gloves suit merch merchandise crewneck cargos zip-up zips windbreaker bomber puffer basics
  blanks singlet dress dresses skirt cardigan pullover kapuzenpullover bekleidung kleidung jacken leathers gear instruments
  scissors forceps sets`);
const MATERIALS = list("cotton fleece leather wool linen nylon canvas cashmere hemp twill corduroy velour suede");
const DETAILS = list(`
  heavy heavyweight midweight lightweight oversized boxy relaxed organic recycled plain blank graphic printed embroidered
  vintage washed acid camo rhinestone custom handmade hand-made independent local small-batch gym technical waterproof
  motorbike motorcycle moto biker racing riding surgical medical dental kids men mens women womens unisex retro minimal
  sustainable ethical knit knitted garment-dyed matching skate surf outdoor training running cycling football cargo track
  zip quarter-zip`);
const STOPS = list(`
  a an the and or und with in for from of to by on at under made makes make making sell sells selling offer offers design
  designs designed create creates discover buy find explore browse view see get check bring brings is are was be has have
  all every each more also just only welcome both plus as into that which who where like such than so very really`);
const BREAKS = list(`
  i me my we us our ours you your yours they them their theirs it its he him his she her not no never without nor
  one two three four five six seven eight nine ten eleven twelve fifteen twenty thirty forty fifty sixty seventy eighty ninety
  hundred hundreds thousand thousands million millions dozen dozens half few couple several first second
  gsm oz cm mm kg ml day days week weeks month months year years hour hours today tomorrow tonight
  january february march april may june july august september october november december monday tuesday wednesday thursday
  friday saturday sunday christmas easter
  cookie cookies privacy newsletter subscribe signup sign login log account cart checkout shipping delivery returns return
  refund refunds terms copyright rights reserved gift card cards sold out add wishlist password javascript discount discounts
  coupon coupons code review reviews star stars loading sale sales new arrivals arrival international worldwide store stores
  shop shops official online collection collections menu search home price prices free deal deals save off best bestseller
  bestsellers top premium quality luxury exclusive limited guaranteed guarantee award awards winning amazing incredible leading
  world class number cheap cheapest lowest low about contact faq faqs blog register careers stockists wholesale click here now
  certified certificate certificates certification accredited gots oeko oeko-tex tex bsci sedex iso fda grs com net org`);
const JOINS = list("& + and und");
// Goods words that read well without a plural "s": "you sell denim", but not "you sell hoodie".
const MASS = /(?:wear|clothing|clothes|apparel|denim|merch|merchandise|gear|fleece|leather|kleidung|scrubs|basics|blanks|cargos|kapuzenpullover)$/;
const SMALL = list("and the of co by at in on to for");

type Kind = "goods" | "material" | "detail" | "stop" | "join" | "break" | "word";
type Token = { start: number; end: number; core: string; kind: Kind };
type Window = { from: number; to: number; goods: string[]; points: number };

const isGoods = (word: string) => GOODS.has(word) || GOODS.has(word.replace(/s$/, "")) || GOODS.has(word.replace(/es$/, ""));

function kindOf(core: string, companyWords: Set<string>): Kind {
  const word = core.toLowerCase().replace(/['’]s$/, "");
  if (JOINS.has(word)) return "join";
  if (!/^\p{L}[\p{L}'’-]*$/u.test(core) || core.includes("--") || core === "CE" || core === "WRAP") return "break";
  if (BREAKS.has(word) || companyWords.has(word)) return "break";
  if (isGoods(word)) return "goods";
  if (MATERIALS.has(word)) return "material";
  if (DETAILS.has(word)) return "detail";
  return STOPS.has(word) ? "stop" : "word";
}

/** Parts of the text between marks such as | – : , ( ), with brackets and what they hold left out. */
function partsOf(text: string): { start: number; text: string }[] {
  const masked = text.replace(/\([^)]*\)?|\[[^\]]*\]?|\{[^}]*\}?/g, (part) => "|".repeat(part.length));
  const parts: { start: number; text: string }[] = [];
  let start = 0;
  for (const mark of masked.matchAll(/[|•·»«;.!?…\r\n\t,/"“”]+|\s[-–—]+\s|[–—]+|:(?=\s|$)/g)) {
    parts.push({ start, text: text.slice(start, mark.index) });
    start = mark.index + mark[0].length;
  }
  parts.push({ start, text: text.slice(start) });
  return parts.filter((part) => part.text.trim() && !looksLikeInstruction(part.text));
}

function tokensOf(part: { start: number; text: string }, companyWords: Set<string>): { tokens: Token[]; menu: boolean } {
  const tokens: Token[] = [];
  for (const match of part.text.matchAll(/\S+/g)) {
    const lead = match[0].match(/^[^\p{L}\p{N}&+]*/u)![0].length;
    const core = match[0].slice(lead).replace(/[^\p{L}\p{N}&+]+$/u, "");
    const start = part.start + match.index + lead;
    tokens.push({ start, end: start + core.length, core, kind: core ? kindOf(core, companyWords) : "break" });
  }
  // A page title or a menu: most words start with a capital, so capitals say nothing there.
  const words = tokens.filter((token) => /\p{L}/u.test(token.core));
  const menu = words.length >= 3 && words.filter((token) => /^\p{Lu}/u.test(token.core)).length / words.length >= 0.7;
  if (!menu) {
    // In a sentence, an unknown word with a capital may be a name, such as a brand or a town. Known words stay.
    for (const token of tokens) if (token.kind === "word" && /^\p{Lu}/u.test(token.core)) token.kind = "break";
  }
  return { tokens, menu };
}

const goodsIn = (tokens: Token[]) => [...new Set(tokens.filter((token) => token.kind === "goods").map((token) => token.core.toLowerCase().replace(/e?s$/, "")))];

function pointsOf(tokens: Token[], audience: number, productName: string): number {
  const goods = goodsIn(tokens).length;
  const last = tokens.at(-1)!;
  const single = last.kind === "goods" && !/s$/i.test(last.core) && !MASS.test(last.core.toLowerCase());
  const details = tokens.filter((token) => token.kind === "detail" || token.kind === "material").length;
  const words = wordsOf(tokens.map((token) => token.core).join(" "));
  const sameAsOurs = productWords(productName).some((word) => words.has(word));
  return 3 * Math.min(goods, 3) + 1.5 * Math.min(details, 2) + Math.min(audience, 2) + (sameAsOurs ? 2 : 0) - (single ? 1 : 0) - 0.75 * Math.max(0, tokens.length - 5);
}

const describing = (token?: Token) => token?.kind === "detail" || token?.kind === "material";

/** In a menu, an item is one kind of goods with at most one known word before it, or two items joined by "&". */
function menuWindows(tokens: Token[], productName: string): Window[] {
  const found: Window[] = [];
  tokens.forEach((token, at) => {
    if (token.kind !== "goods") return;
    const starts = describing(tokens[at - 1]) ? [at, at - 1] : [at];
    const ends = [at];
    if (tokens[at + 1]?.kind === "join") {
      if (tokens[at + 2]?.kind === "goods") ends.push(at + 2);
      else if (describing(tokens[at + 2]) && tokens[at + 3]?.kind === "goods") ends.push(at + 3);
    }
    for (const from of starts) for (const to of ends) found.push(windowOf(tokens, from, to, 0, productName));
  });
  return found;
}

/** "for women" or "for kitchens and hotels" at the very end of a part says who they sell to. */
function audienceAt(tokens: Token[], to: number): number {
  const plainWord = (token?: Token) => (token?.kind === "word" || token?.kind === "detail") && /^\p{Ll}[\p{Ll}'’-]{2,}$/u.test(token.core);
  const isFor = (token?: Token) => token?.core.toLowerCase() === "for";
  if (to !== tokens.length - 1 || !plainWord(tokens[to])) return 0;
  if (isFor(tokens[to - 1])) return 1;
  return tokens[to - 1]?.kind === "join" && plainWord(tokens[to - 2]) && isFor(tokens[to - 3]) ? 2 : 0;
}

function sentenceWindows(tokens: Token[], productName: string): Window[] {
  const found: Window[] = [];
  const canStart = (token: Token) => ["goods", "material", "detail", "word"].includes(token.kind);
  for (let from = 0; from < tokens.length; from += 1) {
    if (!canStart(tokens[from])) continue;
    for (let to = from; to < Math.min(tokens.length, from + 7); to += 1) {
      if (tokens[to].kind === "break") break;
      const audience = audienceAt(tokens, to);
      const ends = tokens[to].kind === "goods" || tokens[to].kind === "material" || audience > 0;
      if (ends) found.push(windowOf(tokens, from, to, audience, productName));
    }
  }
  return found;
}

function windowOf(tokens: Token[], from: number, to: number, audience: number, productName: string): Window {
  const inside = tokens.slice(from, to + 1);
  return { from: tokens[from].start, to: tokens[to].end, goods: goodsIn(inside), points: pointsOf(inside, audience, productName) };
}

/** Clean words with no goods in them, for a website that names none. */
function cleanParts(tokens: Token[]): Window[] {
  const found: Window[] = [];
  const runs: Token[][] = [[]];
  for (const token of tokens) {
    if (token.kind === "break") runs.push([]);
    else runs.at(-1)!.push(token);
  }
  for (const run of runs) {
    const trim = (words: Token[]) => {
      const edge = (token?: Token) => token?.kind === "stop" || token?.kind === "join";
      while (edge(words[0])) words.shift();
      while (edge(words.at(-1))) words.pop();
      return words;
    };
    const words = trim(trim([...run]).slice(0, 6));
    if (words.length && words.some((token) => /\p{L}{4,}/u.test(token.core))) {
      found.push({ from: words[0].start, to: words.at(-1)!.end, goods: [], points: -words.length });
    }
  }
  return found;
}

function inBodyOf(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word) => (/^\p{Lu}{1,3}$/u.test(word) && !isGoods(word.toLowerCase()) ? word : word.toLowerCase()))
    .join(" ");
}

/**
 * Short phrases from what a company sells, best first: goods words such as "heavyweight hoodies and sweats",
 * without brand names, numbers, prices or menu noise. When no phrase names goods, the shortest clean part.
 */
export function pickDetails(whatTheySell: string, companyName: string, productName: string): Detail[] {
  // A brand word such as "Souls" is left out, but a goods word in the name, such as "Denim", may still describe them.
  const companyWords = new Set(
    companyName.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !SMALL.has(word) && kindOf(word, new Set()) === "word"),
  );
  const parts = partsOf(whatTheySell).map((part) => tokensOf(part, companyWords));
  const windows = parts.flatMap(({ tokens, menu }) => (menu ? menuWindows(tokens, productName) : sentenceWindows(tokens, productName)));
  const withGoods = windows.filter((window) => window.goods.length > 0);
  const chosen = withGoods.length ? withGoods : parts.flatMap(({ tokens }) => cleanParts(tokens));
  const seen = new Set<string>();
  return chosen
    .sort((a, b) => b.points - a.points || a.to - a.from - (b.to - b.from) || a.from - b.from)
    .map((window) => {
      const text = whatTheySell.slice(window.from, window.to);
      return { text, inBody: inBodyOf(text), goods: window.goods.length > 0 };
    })
    .filter((detail) => !seen.has(detail.inBody.toLowerCase()) && Boolean(seen.add(detail.inBody.toLowerCase())))
    .slice(0, 4);
}
