const addressShape = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

export function cleanAddress(value: string | null | undefined): string | null {
  const address = value?.trim().toLowerCase() ?? "";
  return address.length <= 254 && addressShape.test(address) ? address : null;
}

export type Recipient = { ok: true; to: string } | { ok: false; reason: string };

export function chooseRecipient(input: { mode: unknown; buyer: string | null; testInbox: string | undefined }): Recipient {
  const buyer = cleanAddress(input.buyer);
  if (input.mode === "test") {
    const to = cleanAddress(input.testInbox);
    if (!to) return { ok: false, reason: "The test inbox is missing or is not a valid address." };
    if (to === buyer) return { ok: false, reason: "The test inbox is the buyer's own address." };
    return { ok: true, to };
  }
  if (input.mode === "live") {
    return buyer ? { ok: true, to: buyer } : { ok: false, reason: "The buyer has no valid email address." };
  }
  return { ok: false, reason: "Sending is off." };
}
