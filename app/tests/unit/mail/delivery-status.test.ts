import { expect, test } from "vitest";
import { findDeliveryStatus, saysAddressIsBad } from "@/lib/mail/delivery-status";

const address = "jane@shop.example";
const status = (recipient: string, action: string, code: string) =>
  `Reporting-MTA: dns; mail.example\nArrival-Date: today\n\nFinal-Recipient: rfc822; ${recipient}\nAction: ${action}\nStatus: ${code}\nDiagnostic-Code: smtp; 550-5.1.1 no\n such user\n`;

test.each(["5.1.1", "5.1.2", "5.1.3", "5.1.6", "5.1.10", "5.2.1"])("code %s for this address means it is bad", (code) => {
  expect(saysAddressIsBad(status(address, "failed", code), address)).toBe(true);
  expect(saysAddressIsBad(status("Jane@Shop.example", "Failed", `${code} (no user)`).replaceAll("\n", "\r\n"), address)).toBe(true);
});

test.each([
  ["a delay", status(address, "delayed", "4.4.1")],
  ["a delay with a wrong code", status(address, "delayed", "5.1.1")],
  ["a temporary code", status(address, "failed", "4.2.2")],
  ["a full mailbox", status(address, "failed", "5.2.2")],
  ["a spam refusal", status(address, "failed", "5.7.1")],
  ["an unclear code", status(address, "failed", "5.0.0")],
  ["another address", status("other@shop.example", "failed", "5.1.1")],
  ["a longer address", status(`x${address}`, "failed", "5.1.1")],
  ["a delivered email", status(address, "delivered", "2.0.0")],
  ["facts split over two people", `Final-Recipient: rfc822; ${address}\nAction: delayed\nStatus: 4.0.0\n\nFinal-Recipient: rfc822; a@b.example\nAction: failed\nStatus: 5.1.1`],
  ["free text", `the address ${address} failed with 5.1.1`],
  ["nothing", ""],
])("%s does not block", (_, text) => expect(saysAddressIsBad(text, address)).toBe(false));

test("finds the status part, also when it is encoded, and nothing in normal mail", () => {
  const part = (extra: string, body: string) => `Content-Type: multipart/report; boundary=b\n\n--b\nContent-Type: message/delivery-status\n${extra}\n${body}\n--b--\n`;
  expect(findDeliveryStatus(part("", "Status: 5.1.1"))).toBe("Status: 5.1.1");
  expect(findDeliveryStatus(part("Content-Transfer-Encoding: base64\n", Buffer.from("Status: 5.1.1").toString("base64")))).toBe("Status: 5.1.1");
  expect(findDeliveryStatus("Content-Type: text/plain\n\nHello")).toBeNull();
});
