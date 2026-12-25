import { showDate } from "./show";
import { lacksCertificate, type FullOrder } from "./types";

const constraintMessages: Record<string, string> = {
  quote_needs_price: "Enter a price and a delivery date first.",
  later_stage_needs_quote: "Confirm the quote first.",
  making_needs_deposit: "Making cannot start yet. Mark the deposit as received first.",
  shipping_needs_checks: "This order cannot ship yet. Approve the quality photos and mark the balance as received first.",
  orders_company_same_ws: "This lead was not found.",
  orders_product_same_ws: "This product was not found.",
};

export function plainError(error: { code?: string; message: string }): string {
  if (error.code === "VH001") return error.message;
  const name = Object.keys(constraintMessages).find((constraint) => error.message.includes(constraint));
  return name ? constraintMessages[name] : "This could not be saved. Wait a minute and try again.";
}

type PdfOrder = Pick<
  FullOrder,
  "stage" | "quote_approved_at" | "unit_price" | "delivery_date" | "payment_terms" | "valid_until" | "quoted_product_name"
> & { companies: { name: string }; products: Pick<NonNullable<FullOrder["products"]>, "name" | "certificate_needed" | "certificate_path"> | null };
type Sender = { name: string; sender_name: string | null; postal_address: string | null };

const outsideFont = /[^\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu;

export function pdfProblems(order: PdfOrder, sender: Sender, today: string): string[] {
  if (!order.quote_approved_at || order.unit_price === null || !order.delivery_date) return ["Confirm the quote first."];
  const problems: string[] = [];
  const productName = order.quoted_product_name ?? order.products?.name;
  if (!productName || !order.products) problems.push("Choose a product.");
  else if (lacksCertificate(order.products)) problems.push("Upload the certificate for this product in Products.");
  if (!order.payment_terms?.trim()) problems.push("Enter the payment terms.");
  if (!order.valid_until) problems.push("Choose the last day this quote is valid.");
  else if (order.stage === "quote" && order.valid_until < today) {
    problems.push(`This quote was valid until ${showDate(order.valid_until)}. Choose a new last day.`);
  }
  if (!sender.sender_name?.trim()) problems.push("Add the sender name in Settings.");
  if (!sender.postal_address?.trim()) problems.push("Add the postal address in Settings.");

  const printed = [order.companies.name, productName, order.payment_terms, sender.name, sender.sender_name, sender.postal_address];
  const letters = [...new Set(printed.join("").replace(/[\r\t]/g, "").match(outsideFont) ?? [])];
  if (letters.length) problems.push(`The PDF cannot print these letters: ${letters.join(" ")}. Write them another way.`);
  return problems;
}
