import { BlockList, isIP } from "node:net";
import { isSkippedSite } from "@/lib/search/domain";
import { ReadError } from "./types";

const closedV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  // Azure's internal service address, although it sits in a public range.
  ["168.63.129.16", 32],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  closedV4.addSubnet(network, prefix, "ipv4");
}

const openV6 = new BlockList();
openV6.addSubnet("2000::", 3, "ipv6");

const closedV6 = new BlockList();
for (const [network, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  closedV6.addSubnet(network, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  if (address.includes("%")) return false;
  const family = isIP(address);
  if (family === 4) return !closedV4.check(address, "ipv4");
  if (family === 6) return openV6.check(address, "ipv6") && !closedV6.check(address, "ipv6");
  return false;
}

const privateNames = /(^|\.)(localhost|localdomain|local|internal|intranet|lan|home|corp|private|home\.arpa|onion)$/;

export function checkUrl(address: string, base?: URL): URL {
  if (!URL.canParse(address, base)) throw new ReadError("bad_address");
  const url = new URL(address, base);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new ReadError("bad_address");
  if (url.username || url.password) throw new ReadError("bad_address");
  if (url.port && url.port !== "80" && url.port !== "443") throw new ReadError("bad_address");
  const host = url.hostname;
  // new URL() already turned decimal, octal and hex forms into plain numbers.
  if (host.startsWith("[") || isIP(host)) throw new ReadError("blocked_address");
  if (privateNames.test(host.replace(/\.+$/, ""))) throw new ReadError("blocked_address");
  if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(host)) throw new ReadError("bad_address");
  if (isSkippedSite(url.href)) throw new ReadError("skipped_site");
  url.hash = "";
  return url;
}

export function checkDomain(domain: string): string {
  const text = domain.trim();
  if (!text || /[\s/\\:@?#%[\]]/.test(text)) throw new ReadError("bad_address");
  return checkUrl(`https://${text}/`).hostname;
}
