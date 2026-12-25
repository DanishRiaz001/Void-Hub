const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * A name for a new finding, until the website itself gives a better one.
 * The title of a result is often the title of a product page, so only the part that fits the address is used.
 */
export function firstName(title: string, domain: string, url: string): string {
  const parts = title.split(/\s+[|–—·•-]\s+|:\s/).map((part) => part.trim()).filter(Boolean);
  const address = plain(domain.split(".")[0]);
  const fits = parts.find((part) => part.split(/\s+/).map(plain).some((word) => word.length > 3 && address.includes(word)) || plain(part) === address);
  const isHome = URL.canParse(url) && new URL(url).pathname === "/";
  return (fits ?? (isHome ? parts[0] : undefined) ?? domain).slice(0, 200);
}
