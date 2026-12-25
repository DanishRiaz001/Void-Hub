import type { ReplyLabel } from "@/lib/ai";
import { isRealReply } from "./words";

function fullNumber(phone: string, country: string | null): string | null {
  const text = phone.trim().replace(/\(0\)/g, "");
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (country === "US" || country === "CA") {
    if (digits.length === 10) return `1${digits}`;
    if (digits.length === 11 && digits.startsWith("1")) return digits;
  }
  return null;
}

type Facts = { phone: string | null; country: string | null; stopped: boolean; labels: (ReplyLabel | null)[] };

// Safety rule 14: no WhatsApp before the buyer has really replied.
export function whatsAppLink({ phone, country, stopped, labels }: Facts): string | null {
  if (!phone || stopped || labels.includes("stop") || !labels.some(isRealReply)) return null;
  const number = fullNumber(phone, country);
  return number && /^[1-9]\d{6,14}$/.test(number) ? `https://wa.me/${number}` : null;
}
