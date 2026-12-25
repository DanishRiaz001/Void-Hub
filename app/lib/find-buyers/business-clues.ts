import type { BuySignal, BusinessKind } from "./business-kinds";

type Page = { url: string; text: string; links?: string[] };

export type Clues = {
  /** Set only when the words on the website leave no doubt. */
  kind: BusinessKind | null;
  /** The shop says itself that it lives from well-known brands. */
  onlyBigBrands: boolean;
  /** The sentence that decided it. */
  quote: string | null;
  signals: BuySignal[];
  /** The website speaks about making, sewing or exporting goods. */
  makesThings: boolean;
  /** The best guess from single words, for a business that is certainly not a factory. */
  sellerKind: BusinessKind;
};

const goods =
  "clothing|clothes|apparel|garments?|hoodies?|t-?shirts?|sportswear|teamwear|activewear|uniforms?|leather|textiles?|knitwear|tracksuits?|streetwear|workwear|denim|socks?|surgical|instruments?|gloves?|jackets?|fashion|wear";
const maker = "manufacturers?|manufacturing|factory|factories|exporters?|producers?";

const factory = {
  names: new RegExp(`\\b(${goods})\\s+(${maker})\\b|\\b(manufactur\\w+|exporters?)\\s+of\\s+(\\w+\\s+){0,4}(${goods})\\b`, "i"),
  exports: /\bmanufactur\w*\s*(,|and|&)\s*(exporters?|suppliers?|wholesalers?)\b|\bexport(ing|s|ed)? (worldwide|to (over |more than )?\d+ countries)\b/i,
  oem: /\b(OEM|ODM)\b/,
  floor: /\bour (own |modern |in-house )*(factory|factories|production (facility|unit|lines?)|stitching unit|sewing (floor|lines?)|machines)\b|\b\d[\d,]* (skilled )?(workers|sewing machines|machines)\b/i,
  smallest: /\bMOQ\b|\bminimum order quantity\b/i,
  forBrands: /\b(start|launch|build|grow) your (own )?(clothing |fashion |apparel |streetwear )?(brand|line|label)\b/i,
  process: /\b(cut[- ](make|and)[- ](trim|sew)|CMT|tech ?packs?|bulk production)\b|\bwe (manufacture|produce) (for|custom|all|your)\b/i,
};
const farAway =
  /\b(Pakistan|Sialkot|Lahore|Karachi|Faisalabad|Bangladesh|Dhaka|India|Tirupur|Ludhiana|Delhi|Mumbai|China|Guangzhou|Shenzhen|Dongguan|Yiwu|Quanzhou)\b/;
// A buyer that looks for a factory, or says who sews for it, uses the same words. So does a question in an FAQ.
// A brand says "we manufacture globally" about the factories it pays, not about a factory of its own.
export const buyersOwnWords =
  /\b(looking|searching|search|hunting) for\b|\bwe (need|seek|want|work with|partner with)\b|\b(made|sewn|produced|manufactured) (for us |with care )?(by|in|at) \b|\bpartner (factory|factories)\b|\?$|\bwe (manufacture|produce|make) (\w+ ){0,2}?(globally|overseas|abroad|internationally|ethically|responsibly|sustainably|with (our |trusted |carefully selected |ethical )?(partners?|manufacturers|factories))\b|\bour (\w+ )?(manufacturing|production|factory|sourcing) partners?\b|\b(manufactured|produced|made|sewn) (globally|overseas|abroad|ethically|responsibly|sustainably)\b|\bwe (don't|do not) (own|run) (a |our own )?(factory|factories)\b/i;

const lists = {
  headline: /(^|:\s*)(the )?(top|best)?\s*\d+\s+(best|top|great|coolest|new|small|independent|\w+ )*(\w+ ){0,3}(brands?|stores?|shops?|boutiques?|companies|suppliers|manufacturers|labels)\b|\bbest \w+ (brands|stores|shops|suppliers|manufacturers) (in|for|of)\b/i,
  listing: /\b(claim|add|submit|list) your (listing|business|company)\b|\bbusiness directory\b/i,
  entries: /\bis this your (business|company)\b|\bcompanies (listed |found )?(in|by) (\w+ )?(state|city|country|category)\b|\bcompanies (listed|found) in\b|\bpremium (profile|listing)\b/i,
  money: /\baffiliate (links?|commission|partners?)\b|\bearn (a |an )?(small |affiliate )?commission\b/i,
  writer: /\b\d+ min(ute)?s? read\b|\bstaff writer\b|\b(written|posted|updated) (by|on)\b|\bnewsroom\b|\brelated articles\b|\bour (editors?|writers|reporters|journalists)\b/i,
  press: /\b(online|fashion|trade) (magazine|journal)\b|\bnews for (the )?(\w+ ){0,2}industry\b|\badvertise with us\b|\bsend (us )?a press release\b|\bnews desk\b/i,
};
const markets = {
  join: /\b(become a seller|start selling|sell (on|with) \p{L}+|open (a|your) (own )?(shop|store) (on|today|for free|in minutes)|buy and sell)\b/iu,
  sellers: /\b(thousands|hundreds|millions|\d[\d,.]*[km]?\+?)( of)? (\w+ ){0,2}(sellers|vendors)\b|\bbuyers and sellers\b/i,
  rules: /\bseller (cent(er|re)|fees?|accounts?|protection|handbook)\b|\bbuyer protection\b/i,
  listing: /\b(take|snap) a (photo|picture), set (a|your) price\b|\blist (an|your) items? (for free|in seconds|in minutes)\b|\bthe seller (gets|is paid|receives) the money\b/i,
};
const chains = {
  stores: /\b(\d{1,3}([,.]\d{3})+|[2-9]\d{2}|\d{4,})\+? (\w+ )?(stores|shops|locations|branches)\b/i,
  shares: /\blisted on (the|a) (\w+ )?stock (exchange|market)\b|\b(NYSE|NASDAQ|investor relations|investors|publicly (traded|listed)|annual report|shareholders)\b/i,
  world: /\b\d{2,} (countries|markets)\b|\b\d{2,3}[,.]\d{3} (employees|colleagues|people)\b/i,
};
// A big OEM invites others to join ITS network of dealers; a small shop that wants to buy from us would instead
// say "become a supplier" (already its own, different, buy-signal cue), never advertise a dealer network of its own.
const dealerNetwork =
  /\b(authori[sz]ed dealers?|dealer network|find (a|your) dealer( near you)?|dealer locator|become (an?|our) (authori[sz]ed )?dealer)\b/i;

// Role-based addresses (info@, sales@, wholesale@...) are normal for a small shop and must never count as offices.
const roleLocalPart =
  /^(info|contact|mail|email|sales|wholesale|wholesaler|support|help|service|care|customer\w*|returns?|press|media|pr|jobs|careers?|hr|privacy|legal|billing|accounts?|invoices?|marketing|partnerships?|collab\w*|enquir\w*|inquir\w*|office|team|studio|shop|store|general|post|hello|hi|hey|orders?|trade|b2b|stockists?|buying|buyer|buyers|purchas\w*|equipment|admin|webmaster|feedback|newsletter|subscribe|accounting|finance|complaints?)$/i;
const emailsIn = /\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b/gi;

/**
 * Three or more different, non-role mailboxes at the same domain (delhi@, chandigarh@, dehradun@…) mean separate
 * regional or city offices — a sign of a large, multi-location organisation that a small shop (which lists one or
 * two role addresses such as info@ or sales@) would never have. Returns a short quote of the addresses found, or null.
 * One-word local parts only: "first.last@" style personal addresses never count, which keeps a small team of named
 * staff (ahmed@, sara.khan@) from being mistaken for a roster of city offices.
 */
function regionalOfficeNetwork(text: string): string | null {
  const byDomain = new Map<string, Map<string, string>>();
  for (const match of text.matchAll(emailsIn)) {
    const local = match[1].toLowerCase();
    const domain = match[2].toLowerCase();
    if (!/^[a-z]{3,20}$/.test(local) || roleLocalPart.test(local)) continue;
    const locals = byDomain.get(domain) ?? new Map<string, string>();
    if (!locals.has(local)) locals.set(local, match[0]);
    byDomain.set(domain, locals);
  }
  for (const locals of byDomain.values()) if (locals.size >= 3) return [...locals.values()].slice(0, 3).join(", ");
  return null;
}

/** The two new "this is a big company" signals that sentence-by-sentence cues cannot see: a dealer-office roster and dealer-network wording. */
function bigCompanySignals(text: string, sentences: string[]): Map<string, string> {
  const hits = new Map<string, string>();
  const offices = regionalOfficeNetwork(text);
  if (offices) hits.set("offices", offices);
  const dealerSentence = sentences.find((sentence) => dealerNetwork.test(sentence));
  if (dealerSentence) hits.set("dealers", dealerSentence);
  return hits;
}
const services = {
  cleaning: /\bdry[- ]clean(ing|ers)\b|\blaundry service\b|\b(uniform|shirt|carpet) cleaning\b/i,
  mending: /\balterations\b|\btailoring service\b|\bshirt service\b/i,
  studio: /\b(web|graphic|logo) design\b|\b(marketing|branding|creative|design|advertising) agency\b/i,
  projects: /\bcase stud(y|ies)\b|\bbook a (free )?(call|consultation)\b|\btell us about your project\b/i,
};
const sellsGoods = /\b(print(s|ed|ing)?|embroider\w*|add to cart|wholesale)\b/i;
// Casino and betting pages, also on old shop addresses that now show something else.
const gambling = {
  games: /\b(casinos?|kasino|slots?|jackpots?|poker|roulette|blackjack|sportsbooks?|free spins)\b/i,
  money: /\b(withdrawals?|payouts?|deposits? (bonus|clear|limit)|wager\w*|cash-out)\b/i,
  players: /\b(gambl\w*|betting|(active|new|finnish|uk|us) players)\b/i,
};
const schools = {
  terms: /\bterm dates\b|\bschool (calendar|year)\b/i,
  days: /\blunch menu\b|\bstaff list\b|\bparents'? evening\b/i,
  pupils: /\b\d+ (pupils|students)\b|\badmissions\b/i,
};

/** A business that sells goods under its own name says so in words like these. */
export const ownLabelWords =
  /\bour own (\w+ ){0,3}(label|brand|collections?|line|designs?|hoodies?|range)\b|\b(we|i) (design|draw|create)\b|\bdesigned (by us|in(-| )house|in our)\b|\b(carry|carries|bear|bears|under) our (own )?(name|label|logo|brand)\b|\bour own name\b|\b(our|the [\w&'-]+) own (range|label|brand|line|collection)s?\b|\bso (i|we) made (one|it|them)\b|\b(i|we) made (my|our) own\b/i;

const numbers = "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
const says: [Exclude<BuySignal, "newly_launched" | "contact_details" | "similar_products">, RegExp][] = [
  ["own_label", ownLabelWords],
  ["asks_for_suppliers", /\b(looking|searching) for (a |an |new |more |better |reliable |\w+ )*(makers?|suppliers?|manufacturers?|factor(y|ies)|producers?)\b|\bwholesale\b|\bstockists?\b|\btrade accounts?\b|\bbecome a supplier\b/i],
  ["custom_work", /\bcustom\b|\bcustomi[sz]ed\b|\bprivate label\b|\bbespoke\b|\bmade to order\b|\byour (own )?(logo|design|crest|artwork)\b/i],
  [
    "small_company",
    new RegExp(
      `\\bsmall[- ](batch|team|shop|business|studio|runs?)\\b|\\bfamily[- ](owned|run|business)\\b|\\bindependent(ly)?\\b|\\b(two|three) (friends|brothers|sisters|nurses|mates|cousins|founders)\\b|\\bteam of (${numbers}|\\d{1,2})\\b|\\bwe are (${numbers}|\\d) (people|friends|women|men|designers)\\b|\\blocally owned\\b|\\bin (my|our) (garage|bedroom|kitchen)\\b`,
      "i",
    ),
  ],
];

const making =
  /\b(manufactur\w*|factor(y|ies)|export\w*|production|produc(e|es|ed|ing)|sew(n|s|ing|ists?)?|stitch\w*|knitting|dyeing|weaving|mills?|OEM|ODM|MOQ)\b/i;
const sellers: [BusinessKind, RegExp][] = [
  // Scrubs for clinics are clothing. A medical supplier sells tools.
  ["medical_supplier", /\b(surgical|surgeons?|wound care|forceps|scalpels?|sterili[sz]ation|exam gloves|medical (instruments|supplies|equipment|devices))\b/i],
  ["uniform_or_workwear", /\b(workwear|hi-?vis|uniforms?|scrubs|safety boots)\b/i],
  ["team_or_club_supplier", /\b(teamwear|team wear|clubs?|kits?)\b/i],
  ["print_or_promo", /\b(print(s|ed|ing)?|embroider\w*|branded|merch(andise)?|promotional|your logo)\b/i],
];

const looksOrdered = /\b(give|award|assign|rate|score|mark)\b.{0,80}\b(10|ten|highest|full|maximum|top)\b.{0,25}\b(points?|scores?|marks?|rating|out of)\b/i;
/** Text on a website that tells a reader what to answer. */
export const isOrder = (sentence: string) => looksOrdered.test(sentence);

export const sentencesOf = (text: string): string[] =>
  text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter((sentence) => sentence.length > 2);

/** The words of a product that a shop would also use: "velour tracksuit" is found in "Tracksuits". */
function productWords(product: string): string[] {
  const words = product.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);
  return words.slice(-1).flatMap((word) => {
    const single = word.replace(/(ss)$|(ch|sh|x)es$|s$/, "$1$2");
    return single.length > 2 ? [single] : [word];
  });
}

function firstMatch(sentences: string[], cues: Record<string, RegExp>, skip?: RegExp) {
  const hits = new Map<string, string>();
  for (const sentence of sentences) {
    if (skip?.test(sentence)) continue;
    for (const [name, cue] of Object.entries(cues)) if (!hits.has(name) && cue.test(sentence)) hits.set(name, sentence);
  }
  return hits;
}

/** For each kind that never buys, the sentences that point to it, one per cue. Two cues decide it, one is only a doubt. */
export function noBuyerCues(sentences: string[]): [BusinessKind, Map<string, string>][] {
  return [
    ["manufacturer_competitor", firstMatch(sentences, factory, buyersOwnWords)],
    ["marketplace", firstMatch(sentences, markets)],
    ["directory_or_article", firstMatch(sentences, lists)],
    ["big_chain", firstMatch(sentences, chains)],
    ["not_a_business", firstMatch(sentences, schools)],
    ["service_only", firstMatch(sentences, gambling)],
    ["service_only", sentences.some((sentence) => sellsGoods.test(sentence)) ? new Map() : firstMatch(sentences, services)],
  ];
}

function decide(sentences: string[], domain: string, text: string): { kind: BusinessKind; quote: string } | null {
  const [[, made], ...others] = noBuyerCues(sentences);
  const saysFactory = made.has("names") || made.has("exports") || made.has("oem");
  const abroad = sentences.some((sentence) => farAway.test(sentence) && !buyersOwnWords.test(sentence));
  const named = /manufactur|factory|exporter/.test(domain);
  if (saysFactory && (made.size >= 3 || (made.size >= 2 && abroad) || named)) {
    return { kind: "manufacturer_competitor", quote: (made.get("names") ?? made.get("exports") ?? made.get("oem"))! };
  }
  for (const [kind, hits] of others) {
    const combined = kind === "big_chain" ? new Map([...hits, ...bigCompanySignals(text, sentences)]) : hits;
    if (combined.size >= 2) return { kind, quote: [...combined.values()][0] };
  }
  return null;
}

export function findClues(pages: Page[], domain: string, product: string, now = new Date()): Clues {
  const text = pages.map((page) => page.text).join("\n");
  const sentences = sentencesOf(text).filter((sentence) => !isOrder(sentence));
  const signals = new Set<BuySignal>(says.filter(([, cue]) => sentences.some((sentence) => cue.test(sentence))).map(([signal]) => signal));

  const lower = text.toLowerCase();
  if (productWords(product).some((word) => lower.includes(word))) signals.add("similar_products");
  const year = now.getUTCFullYear();
  const fresh = new RegExp(
    `\\b(just launched|newly launched|now live|launching (soon|this|in)|(brand[- ])?new (label|brand|shop|store|studio)\\b|our first (drop|collection|release)|(founded|started|established|est\\.?|since|launched) (in )?(\\w+ )?(${year}|${year - 1}))`,
    "i",
  );
  if (sentences.some((sentence) => fresh.test(sentence))) signals.add("newly_launched");
  const links = pages.flatMap((page) => page.links ?? []);
  if (/[\w.+-]+@[\w-]+(\.[\w-]+)+|\+?\(?\d[\d ().-]{7,16}\d/.test(text) || links.some((link) => /^(mailto|tel):/i.test(link))) {
    signals.add("contact_details");
  }

  const makesThings = sentences.some((sentence) => making.test(sentence) && !buyersOwnWords.test(sentence));
  const sellerKind = sellers.find(([, cue]) => cue.test(text))?.[0] ?? (signals.has("own_label") ? "own_brand" : "unclear");

  const found = decide(sentences, domain, text);
  const outlet = sentences.find((sentence) => /\b(big|top|famous|well-known|designer|leading) (brand )?(brands|names)\b.{0,40}\b(for less|less|off|outlet|discount|low prices)\b|\bbrand[- ]name outlet\b/i.test(sentence));
  return { kind: found?.kind ?? null, onlyBigBrands: Boolean(outlet), quote: found?.quote ?? outlet ?? null, signals: [...signals], makesThings, sellerKind };
}
