import { formatMoney, toCents } from "@/lib/quote/money";

export const notSet = "Not set";

export const showPrice = (price: string | null, currency: string) =>
  price === null ? notSet : formatMoney(toCents(price), currency);

export const showSample = (price: string | null, currency: string) =>
  price !== null && toCents(price) === 0 ? "Free" : showPrice(price, currency);

const grouped = (number: number) => String(number).replace(/\B(?=(\d{3})+$)/g, ",");

export const showPieces = (count: number | null) =>
  count === null ? notSet : `${grouped(count)} ${count === 1 ? "piece" : "pieces"}`;

export const showLevel = (level: { min_quantity: number; unit_price: string }, currency: string) => ({
  from: `${grouped(level.min_quantity)}+`,
  price: showPrice(level.unit_price, currency),
});
