import { addFooter } from "@/lib/stop-link/email-parts";

const sampleLink = "https://stop-link.example/";
const words = "Message";

// Built with the same function as the real email, so the preview cannot say something else.
export function footerPreview(senderName: string | null, postalAddress: string | null): string | null {
  if (!senderName?.trim() || !postalAddress?.trim()) return null;
  try {
    return addFooter(words, { senderName, postalAddress, stopLink: sampleLink })
      .slice(words.length)
      .replace(sampleLink, "(a stop link made for this buyer)")
      .trim();
  } catch {
    return null;
  }
}
