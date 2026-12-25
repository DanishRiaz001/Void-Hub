import { cleanAddress } from "./recipient";

const partHeader = /^content-type:[ \t]*message\/(?:global-)?delivery-status\b/im;

/** Finds the machine-readable part of a delivery report in the raw email. */
export function findDeliveryStatus(raw: string): string | null {
  const email = raw.replace(/\r\n?/g, "\n");
  const start = partHeader.exec(email)?.index;
  if (start === undefined) return null;
  const partStart = email.lastIndexOf("\n--", start);
  const headersEnd = email.indexOf("\n\n", start);
  if (partStart < 0 || headersEnd < 0) return null;
  const partEnd = email.indexOf("\n--", headersEnd);
  const content = email.slice(headersEnd + 2, partEnd < 0 ? undefined : partEnd);
  const isBase64 = /^content-transfer-encoding:[ \t]*base64/im.test(email.slice(partStart, headersEnd));
  return isBase64 ? Buffer.from(content, "base64").toString("utf8") : content;
}

// Only "does not exist" or "switched off". A full mailbox, a spam refusal or a delay says nothing bad about the address.
const badAddressCodes = new Set(["5.1.1", "5.1.2", "5.1.3", "5.1.6", "5.1.10", "5.2.1"]);

export function saysAddressIsBad(deliveryStatus: string, address: string): boolean {
  const wanted = cleanAddress(address);
  if (!wanted) return false;
  const groups = deliveryStatus.replace(/\r\n?/g, "\n").replace(/\n[ \t]+(?=\S)/g, " ").split(/\n[ \t]*\n/);
  return groups.some((group) => {
    const fields = new Map(
      group.split("\n").flatMap((line) => {
        const [, name, value] = /^([A-Za-z-]+):[ \t]*(.*)$/.exec(line) ?? [];
        return name ? [[name.toLowerCase(), value.trim().toLowerCase()] as const] : [];
      }),
    );
    const named = ["final-recipient", "original-recipient"].map((name) =>
      cleanAddress(/^(?:rfc822|utf-8);[ \t]*<?([^<>\s]+)>?$/.exec(fields.get(name) ?? "")?.[1]),
    );
    const code = /^\d\.\d{1,3}\.\d{1,3}/.exec(fields.get("status") ?? "")?.[0] ?? "";
    return named.includes(wanted) && fields.get("action") === "failed" && badAddressCodes.has(code);
  });
}
