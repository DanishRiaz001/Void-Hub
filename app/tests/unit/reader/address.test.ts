// @vitest-environment node
import { describe, expect, test } from "vitest";
import { checkDomain, checkUrl, isPublicAddress } from "@/lib/reader/address";

const codeOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return "allowed";
};

describe("isPublicAddress", () => {
  test.each([
    "0.0.0.0", "0.1.2.3", "10.0.0.1", "10.255.255.255", "100.64.0.1", "100.100.100.200", "100.127.255.255", "127.0.0.1",
    "127.255.255.254", "168.63.129.16", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.2.1",
    "192.88.99.1", "192.168.0.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.1", "224.0.0.1",
    "239.255.255.255", "240.0.0.1", "255.255.255.255",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:8.8.8.8", "::8.8.8.8", "::ffff:0:8.8.8.8",
    "64:ff9b::a00:1", "64:ff9b::8.8.8.8", "64:ff9b:1::1", "100::1", "2001::1", "2001:db8::1", "2002:7f00:1::", "3fff::1",
    "5f00::1", "fc00::1", "fd00:ec2::254", "fe80::1", "fe80::1%lo0", "2606:4700::1111%en0", "fec0::1", "ff02::1",
    "", "localhost", "127.1", "0177.0.0.1", "0x7f.0.0.1", "2130706433", "8.8.8.8.",
  ])("refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));

  test.each([
    "1.1.1.1", "8.8.8.8", "93.184.216.34", "100.63.255.255", "100.128.0.1", "172.15.255.255", "172.32.0.1",
    "192.167.255.255", "198.17.255.255", "223.255.255.255", "2606:4700:4700::1111", "2a00:1450:4009::200e",
  ])("allows %s", (address) => expect(isPublicAddress(address)).toBe(true));
});

describe("checkUrl", () => {
  test.each([
    ["http://localhost/", "blocked_address"],
    ["http://localhost./", "blocked_address"],
    ["http://app.localhost/", "blocked_address"],
    ["http://printer.local/", "blocked_address"],
    ["http://metadata.google.internal/", "blocked_address"],
    ["http://127.0.0.1/", "blocked_address"],
    ["http://127.0.0.1./", "blocked_address"],
    ["http://127.1/", "blocked_address"],
    ["http://2130706433/", "blocked_address"],
    ["http://0177.0.0.1/", "blocked_address"],
    ["http://0x7f000001/", "blocked_address"],
    ["http://0x7f.0.0.1/", "blocked_address"],
    ["http://①②⑦.0.0.1/", "blocked_address"],
    ["http://10.0.0.1/", "blocked_address"],
    ["http://169.254.169.254/latest/meta-data/", "blocked_address"],
    ["http://[::1]/", "blocked_address"],
    ["http://[::ffff:127.0.0.1]/", "blocked_address"],
    ["http://[64:ff9b::7f00:1]/", "blocked_address"],
    ["http://8.8.8.8/", "blocked_address"],
    ["http://intranet/", "blocked_address"],
    ["http://server/", "bad_address"],
    ["http://brand.example./", "bad_address"],
    ["https://user:pass@brand.example/", "bad_address"],
    ["https://user@brand.example/", "bad_address"],
    ["http://brand.example:8080/", "bad_address"],
    ["http://brand.example:22/", "bad_address"],
    ["ftp://brand.example/", "bad_address"],
    ["file:///etc/passwd", "bad_address"],
    ["javascript:alert(1)", "bad_address"],
    ["data:text/html,hello", "bad_address"],
    ["https://www.instagram.com/brand", "skipped_site"],
    ["https://www.linkedin.com/company/brand", "skipped_site"],
    ["https://www.google.com/maps", "skipped_site"],
    ["https://brand.example/contact", "allowed"],
    ["http://brand.example:80/", "allowed"],
    ["http://brand.example:443/", "allowed"],
  ])("%s is %s", (address, code) => expect(codeOf(() => checkUrl(address))).toBe(code));
});

describe("checkDomain", () => {
  test.each(["", "a b.example", "brand.example/path", "brand.example:80", "user@brand.example", "https://brand.example", "brand.example?x", "[::1]", "brand%2eexample"])(
    "refuses %s",
    (domain) => expect(codeOf(() => checkDomain(domain))).toBe("bad_address"),
  );
  test("gives a plain host", () => {
    expect(checkDomain(" Brand.Example ")).toBe("brand.example");
    expect(checkDomain("münchen.example")).toBe("xn--mnchen-3ya.example");
  });
});
