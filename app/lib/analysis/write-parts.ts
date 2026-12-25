import { PLACEHOLDERS, wordCount } from "@/lib/ai/draft-rules";
import type { ProductRecord } from "@/lib/ai/product";
import type { MessageStep } from "@/lib/ai/write-message";
import type { Detail } from "./write-detail";

/** The sentences of one email. Each list holds a few ways to say the same thing; null and empty parts are left out. */
export type Plan = {
  opening: string[];
  make: string[];
  about: string | null;
  price: string[];
  extra: string[];
  filler: string;
  question: string[];
  signoff: string[];
};

type Words = { detail: Detail; product: ProductRecord; fit: boolean };

const what: Record<ProductRecord["category"], string> = {
  clothing: "the fabric and the stitching",
  uniform: "the fabric and the stitching",
  motorbike: "the material and the stitching",
  medical: "the build and the finish",
};

/** 14.5 is written 14.50, the way a price is read. The check reads both as the same number. */
export const amount = (value: number) => (Math.abs(value * 100 - Math.round(value * 100)) < 1e-9 && !Number.isInteger(value) ? value.toFixed(2) : String(value));

/** The price for the smallest order we take, from the record only. With no price, the placeholder that blocks approval. */
export function priceLines(product: ProductRecord): string[] {
  const tiers = [...product.price_tiers].sort((a, b) => a.min_quantity - b.min_quantity);
  if (!tiers.length) return [`Our price is ${PLACEHOLDERS.price} per piece.`, `The price is ${PLACEHOLDERS.price} per piece.`, `Our price per piece is ${PLACEHOLDERS.price}.`];
  const quantity = Math.max(tiers[0].min_quantity, product.minimum_order ?? 0);
  const price = `${product.currency} ${amount(tiers.findLast((tier) => tier.min_quantity <= quantity)!.unit_price)}`;
  if (quantity < 1) return [`Our price is ${price} per piece.`, `The price is ${price} per piece.`];
  const pieces = `${quantity} ${quantity === 1 ? "piece" : "pieces"}`;
  return [`Our price is ${price} per piece for ${pieces}.`, `For ${pieces}, the price is ${price} per piece.`, `The price is ${price} per piece for an order of ${pieces}.`];
}

/** The product's own description when it is one short, calm sentence, else its fabric. */
export function aboutLine(product: ProductRecord): string | null {
  const fits = (text: string, longest: number) =>
    wordCount(text) <= longest &&
    !/[?!\]{}\n]|\[/.test(text) &&
    text.split(/(?<=[.!?])\s+/).length === 1 &&
    !/\b(?:for|at|that|with|about|of)\s+\p{Lu}/u.test(text) &&
    !/\b(?:best|premium|top|finest|world|leading|guarantee\w*|unbeatable|amazing)\b/i.test(text);
  const description = product.description.replace(/\s+/g, " ").trim();
  if (description && fits(description, 18)) return `${description[0].toUpperCase()}${description.slice(1)}${/[.]$/.test(description) ? "" : "."}`;
  const fabric = product.fabric?.replace(/\s+/g, " ").trim().replace(/\.$/, "");
  // "Cotton fleece" reads as "made from cotton fleece"; a name in capitals such as "YKK" or "Cordura" keeps its letters.
  const inSentence = fabric && /^\p{Lu}\p{Ll}/u.test(fabric) && !/^(Cordura|Kevlar|Lycra|Gore-Tex|Polartec|Supima|Tencel)\b/.test(fabric)
    ? fabric[0].toLowerCase() + fabric.slice(1)
    : fabric;
  return inSentence && fits(inSentence, 8) ? `It is made from ${inSentence}.` : null;
}

const signoff = ["Kind regards,", "Best regards,", "Best wishes,"];

function first({ detail, product, fit }: Words): Plan {
  const d = detail.inBody;
  const name = product.name.trim();
  const sample = product.sample_price && product.sample_price > 0
    ? [`A sample costs ${product.currency} ${amount(product.sample_price)}, so you can check ${what[product.category]} first.`]
    : [
        `You can check ${what[product.category]} on a sample first.`,
        `A sample lets you check ${what[product.category]} before anything larger.`,
        `You can see ${what[product.category]} on a sample before you decide.`,
      ];
  const opening = !detail.goods
    ? [`I read "${d}" on your website, so I wanted to write to you.`, `I came across your website and read "${d}" there.`, `Your website says "${d}", so I wanted to write to you.`]
    : fit
      ? [`I saw on your website that you sell ${d}, so our ${name} could suit your range.`]
      : [`I came across your website and saw that you sell ${d}.`, `I was looking at your website and saw that you sell ${d}.`, `Your website shows that you sell ${d}.`];
  return {
    opening,
    make: fit && detail.goods
      ? ["We make it in Pakistan and can put your own label on every piece."]
      : [
          `We make our ${name} in Pakistan and can put your own label on every piece.`,
          `We make our ${name} in Pakistan, with your own label on every piece.`,
          `In Pakistan we make our ${name}, and every piece can carry your own label.`,
        ],
    about: aboutLine(product),
    price: priceLines(product),
    extra: sample,
    filler: "If it is not a fit for you, a short no is fine too.",
    question: ["Would a sample be useful?", "Shall I send you a sample?", "Would you like to see a sample?"],
    signoff,
  };
}

function because({ detail, product }: Words, label: string): string[] {
  const d = detail.inBody;
  const name = product.name.trim();
  if (!detail.goods) {
    return [
      `I wrote because your website says "${d}", and we make our ${name} in Pakistan with ${label}.`,
      `Your website says "${d}", and we make our ${name} in Pakistan with ${label}.`,
    ];
  }
  return [
    `I wrote because you sell ${d}, and we make our ${name} in Pakistan with ${label}.`,
    `Since you sell ${d}, our ${name} may suit you: we make it in Pakistan with ${label}.`,
    `You sell ${d}, and we make our ${name} in Pakistan with ${label}.`,
  ];
}

function second(words: Words): Plan {
  const check = what[words.product.category];
  return {
    opening: ["I am writing again in case my earlier message got lost.", "I wanted to follow up on my earlier message.", "I am following up on the note I sent you earlier."],
    make: because(words, "your own label on every piece"),
    about: null,
    price: priceLines(words.product),
    extra: [`A sample would let you judge ${check} first.`, "You can check a sample before you decide on anything larger.", `A sample is an easy way to check ${check}.`],
    filler: "A short answer is enough, even if it is a no.",
    question: ["Would a sample be useful?", "Shall I send you a sample?", "Would you like to see a sample?"],
    signoff,
  };
}

function last(words: Words): Plan {
  return {
    opening: [
      "This is my last message, and I will not write again unless you reply.",
      "I will not write again after this unless you reply, so this is my last note.",
      "This is my last note, and I will not write again unless you reply.",
    ],
    make: because(words, "your own label"),
    about: null,
    price: priceLines(words.product),
    extra: ["If now is not the right time, I understand.", "If the timing is wrong, that is fine.", "If it is not for you, I understand."],
    filler: "Thank you for reading my messages.",
    question: ["Would a sample still be useful?", "Shall I send you a sample after all?", "Would you still like to see a sample?"],
    signoff,
  };
}

export function planFor(step: MessageStep, words: Words): Plan {
  return { 1: first, 2: second, 3: last }[step](words);
}

const loud = (text: string) => {
  const letters = text.match(/\p{L}/gu) ?? [];
  return letters.length >= 6 && letters.filter((letter) => /\p{Lu}/u.test(letter)).length / letters.length > 0.6;
};

/** Short subjects about the offer, with no question, no capitals shouting and no "Re:". */
export function subjects(product: ProductRecord): string[] {
  const name = product.name.trim();
  const fitting = [`${name} made in Pakistan with your label`, `${name} with your own label`, `Your own label on our ${name}`]
    .filter((subject) => subject.length <= 70 && !loud(subject) && !/[?\n]/.test(subject));
  return fitting.length ? fitting : ["Made in Pakistan, with your own label"];
}
