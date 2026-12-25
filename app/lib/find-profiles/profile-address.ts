import type { Network } from "./networks";

export type ProfileAddress = { network: Network; url: string; handle: string };

const hosts: Record<string, Network> = { "instagram.com": "instagram", "facebook.com": "facebook", "linkedin.com": "linkedin" };

// First parts of an address that are never a business page.
const notPages: Record<Network, Set<string>> = {
  instagram: new Set(
    "about accounts api challenge developer direct directory emails explore guide help legal locations login nametag p popular press privacy reel reels s share shop stories tags terms tv web".split(" "),
  ),
  facebook: new Set(
    "ads business bookmarks careers checkpoint dialog events events_manager fundraisers gaming games groups hashtag help home jobs l legal live local login marketplace media messages notes notifications p pages people permalink photo photos places plugins policies policy posts privacy profile public recover reel reels reg search settings share sharer signup stories story terms video videos watch".split(" "),
  ),
  linkedin: new Set(),
};

const handleShapes: Record<Network, RegExp> = {
  instagram: /^[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/,
  facebook: /^(?=.*[a-z])[a-z0-9][a-z0-9.-]{2,99}$/,
  linkedin: /^[a-z0-9][a-z0-9-]{0,99}$/,
};

/** Only the address is looked at. Posts, groups, jobs, sign-in pages and private people give null. */
export function readProfileAddress(address: string): ProfileAddress | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || url.port) return null;
  const network = hosts[url.hostname.toLowerCase().replace(/^(?:www|m|web|[a-z]{2}(?:-[a-z]{2})?)\./, "")];
  if (!network) return null;

  let parts = url.pathname.toLowerCase().split("/").filter(Boolean);
  if (network === "linkedin") {
    if (parts[0] !== "company") return null;
    parts = parts.slice(1);
  }
  if (network !== "instagram" && parts.length === 2 && parts[1] === "about") parts = parts.slice(0, 1);
  if (parts.length !== 1) return null;
  const [handle] = parts;
  if (!handleShapes[network].test(handle) || handle.endsWith(".php") || notPages[network].has(handle)) return null;
  return { network, handle, url: `https://www.${network}.com/${network === "linkedin" ? "company/" : ""}${handle}` };
}
