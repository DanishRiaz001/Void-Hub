export type LineId = "clothing" | "teamwear" | "hosiery" | "moto" | "medical";

export type OptionKey =
  | "label" | "print" | "thread" | "drop" | "ruler" | "box"
  | "num" | "laser" | "shield" | "fabric";

/** Settings for the drawn stand-in picture. Real photos replace it. */
export type TopDrawing = {
  t: "top";
  neck?: "hood" | "crew" | "v" | "polo" | "stand";
  sleeve?: "short" | "long";
  pocket?: "kanga" | "welt" | "chest";
  zip?: boolean;
  rib?: boolean;
  hem?: boolean;
  stripe?: string;
  armour?: boolean | string;
  trim?: string;
};
export type PantsDrawing = { stripe?: string; cuff?: boolean; armour?: string };
export type Drawing =
  | TopDrawing
  | { t: "set"; a: Omit<TopDrawing, "t">; b: PantsDrawing }
  | { t: "moto" }
  | { t: "socks"; trim: string; logo?: boolean; stripes?: boolean; grip?: boolean }
  | { t: "tool"; k: "scissors" | "forceps" | "needle" };

export type PriceStep = { fromQty: number; price: string };

export type Product = {
  slug: string;
  line: LineId;
  name: string;
  summary: string;
  drawing: Drawing;
  /** Hex colours, first one is shown by default. */
  colours: string[];
  specs: [string, string][];
  options: OptionKey[];
  /** Product photos (URLs). When there are none the drawing is shown. */
  photos: string[];
  /** null means "not filled in yet": the line or company default is used. */
  moq: number | null;
  sampleDays: number | null;
  bulkWeeks: number | null;
  /** Only shown when the owner switches the price guide on. */
  priceGuide: PriceStep[];
};

export type Certificate = {
  name: string;
  lines: LineId[];
  what: string;
  forWhom: string;
  number: string | null;
  issuer: string | null;
  validUntil: string | null;
  verifyUrl: string | null;
};

export type Catalogue = {
  products: Product[];
  certificates: Certificate[];
  source: "sample" | "void-hub";
};
