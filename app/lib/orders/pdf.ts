import "server-only";
import PDFDocument, * as pdfkit from "pdfkit";
import Helvetica from "pdfkit/standard-fonts/Helvetica";
import HelveticaBold from "pdfkit/standard-fonts/HelveticaBold";
import { formatMoney, toCents, totalCents } from "@/lib/quote/money";
import { showCount, showDate, showMoment } from "./show";

// Loads the fonts into the build. Without this, a host that copies only traced files cannot find them.
(pdfkit as unknown as { registerStdFonts: (...fonts: { name: string }[]) => void }).registerStdFonts(Helvetica, HelveticaBold);

export type QuoteSheet = {
  id: string;
  confirmedAt: string;
  workspaceName: string;
  senderName: string;
  postalAddress: string;
  buyerName: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  currency: string;
  deliveryDate: string;
  paymentTerms: string;
  validUntil: string;
};

const clean = (text: string) => text.replace(/\r/g, "").replace(/\t/g, " ").trim();

export async function quotePdf(sheet: QuoteSheet): Promise<Buffer> {
  const number = sheet.id.slice(0, 8).toUpperCase();
  const doc = new PDFDocument({ size: "A4", margin: 56, info: { Title: `Quote ${number}`, Author: sheet.senderName } });
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = 56;
  const width = doc.page.width - left * 2;
  const unit = toCents(sheet.unitPrice);
  const total = totalCents(unit, sheet.quantity);
  const line = () => {
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1).strokeColor("#D3DEDA").stroke();
    doc.moveDown(0.8);
  };
  const block = (label: string, text: string) => {
    doc.font("Helvetica").fontSize(10).fillColor("#51635D").text(label, left, doc.y, { width });
    doc.font("Helvetica").fontSize(12).fillColor("#14201C").text(clean(text), { width });
    doc.moveDown(0.9);
  };
  const row = (label: string, value: string, strong = false) => {
    const top = doc.y;
    doc.font("Helvetica").fontSize(strong ? 14 : 12).fillColor("#51635D").text(label, left, top, { width: width * 0.4 });
    const labelBottom = doc.y;
    doc.font("Helvetica-Bold").fillColor("#14201C").text(clean(value), left + width * 0.4, top, { width: width * 0.6, align: "right" });
    doc.y = Math.max(doc.y, labelBottom);
    doc.moveDown(0.6);
  };

  doc.font("Helvetica-Bold").fontSize(26).fillColor("#0B5D4B").text("Quote", left, 56, { width });
  doc.font("Helvetica").fontSize(11).fillColor("#51635D").text(`Number ${number}, ${showMoment(sheet.confirmedAt)}`, { width });
  doc.moveDown(1.4);

  const sender = [...new Set([sheet.workspaceName, sheet.senderName])].join("\n");
  block("From", `${sender}\n${sheet.postalAddress}`);
  block("To", sheet.buyerName);
  line();
  row("Product", sheet.productName);
  row("Quantity", `${showCount(sheet.quantity)} ${sheet.quantity === 1 ? "piece" : "pieces"}`);
  row("Price each", formatMoney(unit, sheet.currency));
  line();
  row("Total", formatMoney(total, sheet.currency), true);
  line();
  row("Delivery date", showDate(sheet.deliveryDate));
  row("Valid until", showDate(sheet.validUntil));
  doc.moveDown(0.6);
  block("Payment terms", sheet.paymentTerms);
  doc.end();
  return finished;
}
