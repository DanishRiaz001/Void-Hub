import type { Certificate, LineId, OptionKey, Product } from "./types";

export const LINES: { id: LineId; name: string; blurb: string; seo: string }[] = [
  { id: "clothing", name: "Clothing", blurb: "Hoodies, tracksuits, sweatsuits and tees",
    seo: "Private label hoodies, tracksuits, sweatsuits and heavyweight T-shirts, cut and sewn in Pakistan with your labels." },
  { id: "teamwear", name: "Uniforms & teamwear", blurb: "Kits, training wear, polos and scrubs",
    seo: "Sublimated football kits, club training tracksuits, uniform polos and medical scrubs, made to your colours." },
  { id: "hosiery", name: "Hosiery", blurb: "Crew, sports and grip socks",
    seo: "Custom crew socks, ribbed sports socks and grip socks with knitted-in logos, made in Pakistan." },
  { id: "moto", name: "Motorbike suits", blurb: "Leather suits and textile jackets",
    seo: "Leather motorbike race suits and textile touring jackets with armour, made under your brand." },
  { id: "medical", name: "Medical tools", blurb: "Scissors, forceps and needle holders",
    seo: "Surgical stainless steel scissors, forceps and needle holders with your mark laser-etched." },
];

export const lineName = (id: string) => LINES.find((l) => l.id === id)?.name ?? "";
export const isLine = (id: string): id is LineId => LINES.some((l) => l.id === id);

export const COLOUR_NAMES: Record<string, string> = {
  "#e9e4da": "Bone", "#151515": "Black", "#8e9196": "Heather grey", "#2433ff": "Cobalt",
  "#2f4a3a": "Forest", "#7a2e22": "Oxblood", "#f1f1ee": "White", "#1f2a44": "Navy",
  "#8a1f1a": "Race red", "#2b5f73": "Teal", "#5b6d4f": "Olive", "#2d3034": "Graphite",
  "#b4bac1": "Satin steel", "#d9dee3": "Mirror steel", "#45494e": "Black coated",
};
export const colourName = (hex: string) => COLOUR_NAMES[hex.toLowerCase()] ?? "Colour";

export const OPTION_NAMES: Record<OptionKey, string> = {
  label: "Your labels and tags", print: "Screen or puff print", thread: "Embroidery",
  drop: "Your colours", ruler: "Your size chart", box: "Your packaging",
  num: "Names and numbers", laser: "Laser marking", shield: "Test reports",
  fabric: "Fabric and weight",
};

/** The certificates buyers ask for. Fill in number, expiry and link only for ones you hold. */
export const CERTIFICATES: Certificate[] = [
  { name: "OEKO-TEX Standard 100", lines: ["clothing", "teamwear", "hosiery"],
    what: "Fabric and trims tested for harmful substances.", forWhom: "Clothing, uniforms and socks",
    number: null, issuer: null, validUntil: null, verifyUrl: null },
  { name: "amfori BSCI or Sedex audit", lines: ["clothing", "teamwear", "hosiery", "moto", "medical"],
    what: "Independent check of working conditions and pay.", forWhom: "All products",
    number: null, issuer: null, validUntil: null, verifyUrl: null },
  { name: "ISO 9001", lines: ["clothing", "teamwear", "hosiery", "moto", "medical"],
    what: "Audited quality management system.", forWhom: "All products",
    number: null, issuer: null, validUntil: null, verifyUrl: null },
  { name: "CE type-examination to EN 17092", lines: ["moto"],
    what: "Issued by a notified body under EU PPE rules 2016/425, valid up to five years. Armour tested to EN 1621. Accepted in the UK.",
    forWhom: "Motorbike suits", number: null, issuer: null, validUntil: null, verifyUrl: null },
  { name: "ISO 13485 and CE under EU MDR", lines: ["medical"],
    what: "Device quality system and CE with the notified body number. For the US: FDA listing and the Import Alert 76-01 green list. The FDA issues no certificates.",
    forWhom: "Medical tools", number: null, issuer: null, validUntil: null, verifyUrl: null },
  { name: "GOTS or GRS", lines: ["clothing", "teamwear", "hosiery"],
    what: "Only if you offer organic or recycled fabric.", forWhom: "Optional",
    number: null, issuer: null, validUntil: null, verifyUrl: null },
];

export type Step = { name: string; what: string; when?: { text?: string; days?: "quote" | "sample" | "bulk" | "ship" }; check?: string };

export const STEPS: Step[] = [
  { name: "Brief", what: "Send a tech pack, a photo or a mood board, with quantities and dates.", when: { text: "Day 1" }, check: "We check we can make it and say so plainly." },
  { name: "Quote", what: "You get a unit price by quantity, the sample cost and a lead time.", when: { days: "quote" }, check: "Fabric, trims and print method agreed in writing." },
  { name: "Sample", what: "We make your sample and send photos and a video before we post it.", when: { days: "sample" }, check: "Measurements against your size chart." },
  { name: "Approve", what: "You sign off fit, colour and trims, or ask for one more round.", when: { text: "Your call" }, check: "Approved sample kept as the reference for bulk." },
  { name: "Bulk", what: "We cut, sew, print and pack your order with your labels and tags.", when: { days: "bulk" }, check: "Checks on the line every day." },
  { name: "Check and ship", what: "Final inspection, then air or sea freight to your door or forwarder.", when: { days: "ship" }, check: "Photos and a report before you pay the balance." },
];

export const QC_STEPS: { name: string; what: string; aql?: boolean }[] = [
  { name: "Fabric in", what: "Every roll checked for weight, shade and faults." },
  { name: "Cutting", what: "First pieces measured against the pattern." },
  { name: "On the line", what: "Seams, stitches and prints checked through the day." },
  { name: "Final check", what: "Random pieces checked to an agreed standard.", aql: true },
  { name: "Packing", what: "Counts, sizes, labels and cartons checked against your order." },
];

export const DEPARTMENTS: [string, string][] = [
  ["Cutting", "Fabric laid, marked and cut by size."],
  ["Stitching", "Lines for fleece, jersey, sportswear and leather."],
  ["Print and embroidery", "Screen, puff and sublimation print, logo embroidery."],
  ["Quality", "Checks at every stage, with photos for you."],
  ["Packing", "Your tags, polybags, barcodes and cartons."],
];

const APPAREL: OptionKey[] = ["label", "print", "thread", "drop", "ruler", "box"];
const blank = { photos: [], moq: null, sampleDays: null, bulkWeeks: null, priceGuide: [] };

/**
 * Sample catalogue. Used until the site is connected to VOID HUB, where the
 * same fields come from the products list. The specs are typical examples:
 * replace them with your own.
 */
export const SAMPLE_PRODUCTS: Product[] = [
  { ...blank, slug: "heavyweight-hoodie", line: "clothing", name: "Heavyweight hoodie",
    summary: "Brushed-back fleece, double-layer hood, kangaroo pocket, rib cuffs and hem.",
    drawing: { t: "top", neck: "hood", pocket: "kanga" },
    colours: ["#e9e4da", "#151515", "#8e9196", "#2433ff", "#2f4a3a", "#7a2e22"],
    specs: [["Fabric", "Cotton or cotton-polyester fleece, brushed back"], ["Weight", "320 to 450 gsm"], ["Sizes", "XS to 3XL, or your own size chart"], ["Fits", "Regular, boxy or oversized"], ["Details", "Double-layer hood, flat or round drawcords, metal or plastic tips"]],
    options: APPAREL },
  { ...blank, slug: "zip-hoodie", line: "clothing", name: "Full-zip hoodie",
    summary: "Fleece hoodie with a metal or nylon zip and split front pockets.",
    drawing: { t: "top", neck: "hood", zip: true, pocket: "welt" },
    colours: ["#151515", "#8e9196", "#e9e4da", "#1f2a44", "#2f4a3a"],
    specs: [["Fabric", "Cotton or cotton-polyester fleece"], ["Weight", "300 to 420 gsm"], ["Sizes", "XS to 3XL"], ["Zip", "Metal or nylon, branded pull available"], ["Pockets", "Split pouch or side seam"]],
    options: APPAREL },
  { ...blank, slug: "tracksuit", line: "clothing", name: "Tracksuit",
    summary: "Zip jacket and joggers in matching colours, plain or with side stripes.",
    drawing: { t: "set", a: { neck: "stand", zip: true, pocket: "welt", stripe: "#f1f1ee" }, b: { cuff: true, stripe: "#f1f1ee" } },
    colours: ["#151515", "#1f2a44", "#2f4a3a", "#7a2e22", "#8e9196"],
    specs: [["Fabric", "Fleece, French terry or polyester tricot"], ["Weight", "280 to 400 gsm"], ["Sizes", "XS to 3XL"], ["Details", "Side stripes, zip pockets, cuffed or open hem"], ["Sold as", "Set, or jacket and pants apart"]],
    options: APPAREL },
  { ...blank, slug: "crewneck-sweatsuit", line: "clothing", name: "Crewneck sweatsuit",
    summary: "Crewneck sweatshirt and joggers cut from the same fleece.",
    drawing: { t: "set", a: { neck: "crew" }, b: { cuff: true } },
    colours: ["#8e9196", "#e9e4da", "#151515", "#2f4a3a"],
    specs: [["Fabric", "Cotton fleece or French terry"], ["Weight", "320 to 450 gsm"], ["Sizes", "XS to 3XL"], ["Fits", "Regular or relaxed"], ["Washes", "Garment dye or acid wash on request"]],
    options: APPAREL },
  { ...blank, slug: "heavyweight-tee", line: "clothing", name: "Heavyweight T-shirt",
    summary: "Thick cotton jersey, boxy or regular fit, ready for print.",
    drawing: { t: "top", neck: "crew", sleeve: "short", rib: false },
    colours: ["#f1f1ee", "#151515", "#e9e4da", "#8e9196", "#2433ff"],
    specs: [["Fabric", "Combed cotton single jersey"], ["Weight", "200 to 300 gsm"], ["Sizes", "XS to 3XL"], ["Fits", "Boxy, regular or oversized"], ["Neck", "Rib collar, taped shoulder seams"]],
    options: APPAREL },
  { ...blank, slug: "football-kit", line: "teamwear", name: "Sublimated football kit",
    summary: "Shirt and shorts printed edge to edge with your crest, names and numbers.",
    drawing: { t: "top", neck: "v", sleeve: "short", rib: false, stripe: "#f1f1ee" },
    colours: ["#2433ff", "#7a2e22", "#151515", "#2f4a3a", "#f1f1ee"],
    specs: [["Fabric", "Polyester interlock or mesh, moisture wicking"], ["Weight", "130 to 160 gsm"], ["Sizes", "Kids 4 years to adult 3XL"], ["Print", "Full sublimation, names and numbers per player"], ["Set", "Shirt, shorts and matching socks"]],
    options: ["print", "num", "label", "drop", "ruler", "box"] },
  { ...blank, slug: "training-tracksuit", line: "teamwear", name: "Club training tracksuit",
    summary: "Light polyester jacket and pants with your crest and colours.",
    drawing: { t: "set", a: { neck: "stand", zip: true, stripe: "#2433ff", rib: false, hem: false }, b: { stripe: "#2433ff" } },
    colours: ["#151515", "#1f2a44", "#f1f1ee", "#7a2e22"],
    specs: [["Fabric", "Polyester tricot or micro twill"], ["Weight", "180 to 260 gsm"], ["Sizes", "Kids to adult 3XL"], ["Details", "Zip pockets, ankle zips, crest embroidery"], ["Reorders", "Top-ups in the same colour through the season"]],
    options: ["thread", "print", "num", "drop", "ruler", "box"] },
  { ...blank, slug: "uniform-polo", line: "teamwear", name: "Uniform polo shirt",
    summary: "Pique polo for staff and clubs, embroidered and packed by size.",
    drawing: { t: "top", neck: "polo", sleeve: "short", rib: false },
    colours: ["#1f2a44", "#f1f1ee", "#151515", "#2f4a3a", "#8e9196"],
    specs: [["Fabric", "Cotton or poly-cotton pique"], ["Weight", "180 to 240 gsm"], ["Sizes", "XS to 5XL, men and women"], ["Branding", "Chest and sleeve embroidery or print"], ["Packing", "By person, team or site"]],
    options: ["thread", "print", "label", "drop", "ruler", "box"] },
  { ...blank, slug: "scrubs", line: "teamwear", name: "Medical scrubs",
    summary: "V-neck top and drawstring trousers in stretch poly-cotton.",
    drawing: { t: "set", a: { neck: "v", sleeve: "short", rib: false, pocket: "chest" }, b: {} },
    colours: ["#2b5f73", "#1f2a44", "#151515", "#5b6d4f"],
    specs: [["Fabric", "Poly-cotton or poly-viscose with stretch"], ["Weight", "160 to 220 gsm"], ["Sizes", "XS to 3XL"], ["Details", "Chest and side pockets, drawstring or elastic waist"], ["Care", "Industrial wash tested on request"]],
    options: ["thread", "label", "drop", "ruler", "box"] },
  { ...blank, slug: "crew-socks", line: "hosiery", name: "Crew socks with your logo",
    summary: "Combed cotton crew socks with a knitted-in logo and cushioned sole.",
    drawing: { t: "socks", trim: "#2433ff", logo: true },
    colours: ["#f1f1ee", "#151515", "#8e9196", "#e9e4da"],
    specs: [["Yarn", "Combed cotton with nylon and elastane"], ["Needle count", "144 or 168 needle"], ["Sizes", "EU 35 to 47"], ["Logo", "Knitted-in jacquard or embroidery"], ["Packing", "Pairs on hooks, bands or boxes"]],
    options: ["drop", "label", "box", "ruler"] },
  { ...blank, slug: "sports-socks", line: "hosiery", name: "Ribbed sports socks",
    summary: "Classic ribbed socks with stripes in your colours.",
    drawing: { t: "socks", trim: "#2433ff", stripes: true },
    colours: ["#f1f1ee", "#151515", "#1f2a44", "#7a2e22"],
    specs: [["Yarn", "Cotton, polyester or bamboo blend"], ["Rib", "2x1 or 3x1"], ["Sizes", "EU 35 to 47"], ["Stripes", "Up to four colours"], ["Sole", "Terry cushion or plain"]],
    options: ["drop", "label", "box", "ruler"] },
  { ...blank, slug: "grip-socks", line: "hosiery", name: "Grip socks for teams",
    summary: "Mid-calf football socks with grip dots on the sole.",
    drawing: { t: "socks", trim: "#151515", grip: true },
    colours: ["#2433ff", "#f1f1ee", "#151515", "#7a2e22"],
    specs: [["Yarn", "Polyester and nylon blend"], ["Grip", "Silicone dots or pads on the sole"], ["Sizes", "Kids to adult"], ["Colours", "Club colours, dyed to match"], ["Packing", "Pairs in team bundles"]],
    options: ["drop", "label", "box", "ruler"] },
  { ...blank, slug: "race-suit", line: "moto", name: "Leather race suit",
    summary: "One-piece leather suit with armour pockets, knee sliders and stretch panels.",
    drawing: { t: "moto" },
    colours: ["#151515", "#f1f1ee", "#2433ff", "#8a1f1a"],
    specs: [["Shell", "Cowhide leather, 1.2 to 1.4 mm"], ["Armour", "Shoulder, elbow, knee and hip, tested to EN 1621-1"], ["Extras", "Knee sliders, stretch panels, back hump"], ["Sizes", "Standard sizes or made to measure"], ["Rating", "EN 17092 class to be confirmed per model"]],
    options: ["drop", "print", "thread", "ruler", "label", "shield"] },
  { ...blank, slug: "touring-jacket", line: "moto", name: "Textile touring jacket",
    summary: "Abrasion-resistant textile jacket with armour, vents and a removable liner.",
    drawing: { t: "top", neck: "stand", zip: true, pocket: "welt", rib: false, armour: true },
    colours: ["#2d3034", "#151515", "#5b6d4f", "#8e9196"],
    specs: [["Shell", "Polyester or polyamide textile, 600 to 1000 denier"], ["Armour", "Shoulder and elbow, back pocket"], ["Weather", "Removable waterproof and thermal liners"], ["Sizes", "XS to 4XL"], ["Rating", "EN 17092 class to be confirmed per model"]],
    options: ["drop", "thread", "label", "ruler", "shield", "box"] },
  { ...blank, slug: "mayo-scissors", line: "medical", name: "Mayo dissecting scissors",
    summary: "Straight or curved blades, satin or mirror finish, your mark laser-etched.",
    drawing: { t: "tool", k: "scissors" },
    colours: ["#b4bac1", "#d9dee3", "#45494e"],
    specs: [["Material", "Surgical stainless steel"], ["Lengths", "14.5, 17 and 23 cm"], ["Blades", "Straight or curved"], ["Finish", "Satin, mirror or black coated"], ["Marking", "Your brand laser-etched"]],
    options: ["laser", "box", "shield"] },
  { ...blank, slug: "tissue-forceps", line: "medical", name: "Tissue forceps",
    summary: "Serrated grips with toothed or plain tips, in standard lengths.",
    drawing: { t: "tool", k: "forceps" },
    colours: ["#b4bac1", "#d9dee3", "#45494e"],
    specs: [["Material", "Surgical stainless steel"], ["Lengths", "12 to 20 cm"], ["Tips", "1x2 teeth or plain serrated"], ["Finish", "Satin or mirror"], ["Marking", "Your brand laser-etched"]],
    options: ["laser", "box", "shield"] },
  { ...blank, slug: "needle-holder", line: "medical", name: "Needle holder",
    summary: "Ratchet lock with fine jaws, plain or with tungsten carbide inserts.",
    drawing: { t: "tool", k: "needle" },
    colours: ["#b4bac1", "#d9dee3", "#45494e"],
    specs: [["Material", "Surgical stainless steel"], ["Lengths", "14 to 20 cm"], ["Jaws", "Serrated, or tungsten carbide inserts"], ["Lock", "Three-step ratchet"], ["Marking", "Your brand laser-etched"]],
    options: ["laser", "box", "shield"] },
];

/** Default drawing per line, for products that come from VOID HUB without one. */
export const LINE_DRAWING: Record<LineId, Product["drawing"]> = {
  clothing: { t: "top", neck: "hood", pocket: "kanga" },
  teamwear: { t: "top", neck: "v", sleeve: "short", rib: false, stripe: "#f1f1ee" },
  hosiery: { t: "socks", trim: "#2433ff", logo: true },
  moto: { t: "moto" },
  medical: { t: "tool", k: "scissors" },
};
