import { buyersOwnWords, noBuyerCues, ownLabelWords, type Clues } from "@/lib/find-buyers/business-clues";
import type { BusinessKind } from "@/lib/find-buyers/business-kinds";
import { goodsOn } from "./judge-goods";

/** Two points say what a business is. One point alone is only a hint. "goods": the sentence must also name goods. */
type Cue = [points: 1 | 2, words: RegExp, needs?: "goods"];

// A brand tells who sews for it. A factory would not say this about itself.
const brandMakes =
  /\b(sewn|made|produced|manufactured|knitted|stitched) (for us )?(by|with) (a |an |our |trusted |small |family[- ]run |ethical )*(partners?|factory|factories|workshops?|manufacturers?|makers?)\b|\bpartner (factory|factories|workshops?)\b|\bour (\w+ )?(manufacturing|production|factory|sourcing) partners?\b|\bwe (manufacture|produce|make) (\w+ ){0,2}?(globally|overseas|abroad|internationally|ethically|responsibly|sustainably|with (our |trusted )?partners?)\b/i;

// The kinds that could buy, in the order of the instructions for the AI. A tie goes to the first one.
const buyerCues: [BusinessKind, Cue[]][] = [
  [
    "medical_supplier",
    [
      [2, /\b(surgical|wound care|forceps|scalpels?|needle holders?|retractors?|sterili[sz]ation|exam gloves|medical (instruments|supplies|equipment|devices))\b/i],
      [1, /\b(clinics?|hospitals?|surgery cent(er|re)s?|surgeons?|vets|dentists?)\b/i],
    ],
  ],
  [
    "uniform_or_workwear",
    [
      [2, /\b(work ?wear|hi-?vis|high[- ]visibility|safety (boots|shoes|wear)|scrubs|lab coats?|chef (jackets|whites)|corporate wear)\b/i],
      [2, /\buniforms?\b/i],
      [1, /\b(work (trousers|pants|shirts|boots|jackets)|nurses?|nursing|trade counter|building firms|councils)\b/i],
    ],
  ],
  [
    "team_or_club_supplier",
    [
      [2, /\b(team ?wear|team kits?|club kits?|club shops?|kit for (your )?(team|club|school))\b/i],
      [2, /\b(for|to) (\w+ ){0,2}(clubs|teams)\b/i, "goods"],
      [1, /\b(clubs|grassroots|leagues?|squads?|schools|universities|match shirts|training tops|names,? (and )?numbers)\b/i],
    ],
  ],
  [
    "print_or_promo",
    [
      [2, /\b(screen ?print\w*|embroider\w*|dtg|direct to garment|heat press|promotional (products|items|merchandise|gifts)|branded (merch\w*|clothing|apparel|jackets|gifts|products|goods)|(company|corporate|event|band|staff) merch\w*|print on demand)\b/i],
      [2, /\bprint on ([\w-]+ ){0,2}blanks\b|\bthe blanks\b/i],
      [1, /\b(we print|printed (\w+ ){0,2}(hoodies|tees|t-shirts|shirts)|your (logo|artwork)|merch(andise)?|get a quote|vinyl)\b/i],
    ],
  ],
  [
    "distributor",
    [
      [2, /\b(wholesalers?|distribut(or|ors|ing|ion)|wholesale (basics|goods|supplies|supplier|prices for (shops|stores|retailers))|for (independent )?retailers|dealer (login|portal|accounts?)|we import and (stock|sell)|we buy (\w+ ){0,2}in bulk|new vendors|cash and carry)\b/i],
      [1, /\b(wholesale|in bulk|bulk orders?|trade (prices|only))\b/i],
    ],
  ],
  [
    "own_brand",
    [
      [2, ownLabelWords],
      [2, brandMakes],
      [2, /\b(we are|is) (a|an) ([\w-]+ ){0,3}(brand|label)\b(?![s-])/i],
      [1, /\bwhere are (your|the|our) (products|clothes|garments|pieces|items|hoodies) (made|manufactured|produced|sewn)\b/i],
      [2, /\blooking for (new |a |more |reliable ){0,2}(manufacturers?|factor(y|ies)|producers?)\b/i],
      [1, /\blooking for (new |a |more |reliable ){0,2}makers?\b/i],
      [2, /\b([Dd]esigned|[Dd]rawn|[Ss]ketched) in [A-Z][a-z]+/, "goods"],
      [2, /\bsmall[- ](runs?|batch(es)?)\b|\blimited runs?\b/i, "goods"],
      [2, /\b(new|next|latest|first|monthly|weekly) drops?\b|\bdrop \d+\b/i, "goods"],
      [1, /\b(new|next|latest|first|monthly|weekly) drops?\b|\bdrop \d+\b|\bour (first|latest|next|new) (collection|release|capsule)\b|\blookbook\b|\bcapsule\b|\brestock(ed|s)?\b|\blimited (run|edition|drop)s?\b/i],
      [1, /\bour (designs?|pieces|garments|hoodies|tees|clothing)\b|\bsmall (runs?|batch(es)?)\b/i],
      [1, /\b[Dd]esigned in [A-Z][a-z]+/],
      [1, /\b(our|the) (brand|label) (was|is) (born|founded|started)\b|\bour (brand|label) (started|began)\b/i],
    ],
  ],
  [
    "shop",
    [
      [2, /\bboutiques?\b|\bconcept stores?\b|\bmulti[- ]brand\b/i],
      [2, /\bbrands we (carry|stock|love|sell)\b|\bwe (carry|stock) (\w+ ){0,3}(brands|labels|lines|designers)\b|\bhand[- ]?pick(ed)? (\w+ ){0,3}(from|styles|brands|labels|pieces)\b|\bfrom (small|independent|other|local) (labels|brands|designers|makers)\b|\bcurated (selection|collection) of\b/i],
      [1, /\bshop in store\b|\bvisit (our|the) (store|shop)\b|\bin[- ]store\b/i],
    ],
  ],
];

// One clear sentence about making goods for other brands is enough, when the website also speaks about making things.
const factorySays = [
  /\b(we are|is) (a|an|the) (\w+ ){0,3}(manufacturer|factory|exporter|garment maker|sewing workshop)s?\b/i,
  /\b(we|our team|our factory|our workers)\b.{0,40}\b(made|make|sew|sewn|sewed|stitch\w*|produc\w*|manufactur\w*)\b.{0,60}\b(\d[\d,+]*|many|hundreds of|dozens of|over \d+|more than \d+) (labels|brands|clients|companies)\b/i,
];

export type Found = {
  kind: BusinessKind;
  /** A sentence from the website that shows the kind best, or empty. */
  quote: string;
  /** How sure the words are: 0 for none, 2 or more for a clear kind. */
  points: number;
  /** Words that point to a kind that never buys, too few to decide it. */
  doubts: number;
};

const full = (sentence: string) => sentence.split(/\s+/).length >= 5;

function score(sentences: string[], cues: Cue[]) {
  let points = 0;
  let best: { points: number; sentence: string } | null = null;
  for (const [worth, words, needs] of cues) {
    const hits = sentences.filter((sentence) => words.test(sentence) && (!needs || goodsOn(sentence).length > 0));
    if (hits.length === 0) continue;
    points += worth;
    const sentence = hits.find(full) ?? hits[0];
    if (!best || worth > best.points || (worth === best.points && full(sentence) && !full(best.sentence))) best = { points: worth, sentence };
  }
  return { points, quote: best?.sentence ?? "" };
}

/** The kind of business, by rules only. The clues in business-clues.ts are certain, so they come first. */
export function chooseKind(sentences: string[], clues: Clues): Found {
  if (clues.kind) return { kind: clues.kind, quote: clues.quote ?? "", points: 2, doubts: 0 };
  const cues = noBuyerCues(sentences);
  const doubts = cues.filter(([, hits]) => hits.size > 0).length;

  if (clues.makesThings) {
    // Two words of a factory are enough here, such as "hoodie manufacturer" and "MOQ", also without a country far away.
    const [[, made]] = cues;
    const named = made.get("names") ?? made.get("exports") ?? made.get("oem");
    const said = sentences.find((sentence) => !buyersOwnWords.test(sentence) && factorySays.some((words) => words.test(sentence)));
    if (said || (named && made.size >= 2)) return { kind: "manufacturer_competitor", quote: said ?? named!, points: 2, doubts };
  }

  let found: Found = { kind: "unclear", quote: "", points: 0, doubts };
  for (const [kind, cues] of buyerCues) {
    const { points, quote } = score(sentences, cues);
    if (points >= 2 && points > found.points) found = { kind, quote, points, doubts };
  }
  if (clues.onlyBigBrands) return { kind: "shop", quote: clues.quote ?? found.quote, points: 2, doubts };
  return found;
}
