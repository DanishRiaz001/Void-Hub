const placeholder = /\[[A-Z ]+\]/;

function cleanLink(link: string, protocols: string[]): string {
  const url = URL.canParse(link) ? new URL(link) : null;
  if (!url || !protocols.includes(url.protocol) || /[\s<>,]/.test(link)) {
    throw new Error(`The stop link must be a full ${protocols.includes("http:") ? "web" : "https"} address`);
  }
  return link;
}

export function unsubscribeHeaders(oneClickLink: string): {
  "List-Unsubscribe": string;
  "List-Unsubscribe-Post": string;
} {
  return {
    "List-Unsubscribe": `<${cleanLink(oneClickLink, ["https:"])}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export type FooterParts = { senderName: string; postalAddress: string; stopLink: string };

export function addFooter(body: string, { senderName, postalAddress, stopLink }: FooterParts): string {
  const needed = { "message text": body, "sender name": senderName, "postal address": postalAddress, "stop link": stopLink };
  for (const [label, value] of Object.entries(needed)) {
    if (!value?.trim()) throw new Error(`This email has no ${label}, so it cannot be sent`);
    if (placeholder.test(value)) throw new Error(`The ${label} still has a placeholder, so it cannot be sent`);
  }
  const link = cleanLink(stopLink.trim(), ["https:", "http:"]);
  return `${body.trimEnd()}\n\n${senderName.trim()}\n${postalAddress.trim()}\n\nIf you do not want emails from us, open this link and press the button:\n${link}\n`;
}
