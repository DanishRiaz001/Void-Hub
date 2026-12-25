import { getDomain, getDomainWithoutSuffix } from "tldts";

const shopHosts = new Set([
  "bigcartel.com",
  "company.site",
  "ecwid.com",
  "godaddysites.com",
  "jimdofree.com",
  "jimdosite.com",
  "mybigcommerce.com",
  "squarespace.com",
  "storenvy.com",
  "tumblr.com",
  "webnode.com",
  "weebly.com",
  "wordpress.com",
]);

const blockedNames = new Set([
  "adidas",
  "aliexpress",
  "alibaba",
  "amazon",
  "craigslist",
  "ebay",
  "etsy",
  "europages",
  "facebook",
  "glassdoor",
  "google",
  "groupon",
  "gumtree",
  "instagram",
  "kompass",
  "linkedin",
  "mercadolibre",
  "nike",
  "pinterest",
  "rakuten",
  "shein",
  "tiktok",
  "tripadvisor",
  "trustpilot",
  "walmart",
  "wikipedia",
  "yelp",
  "youtube",
  "zalando",
]);

const blockedDomains = new Set([
  "1688.com", "asos.com", "bol.com", "dhgate.com", "depop.com", "faire.com", "fashiongo.net", "flipkart.com",
  "global-sources.com", "globalsources.com", "grailed.com", "indiamart.com", "made-in-china.com", "mercari.com",
  "orangeshine.com", "poshmark.com", "redbubble.com", "shopee.com", "stockx.com", "target.com",
  "teepublic.com", "temu.com", "tradeindia.com", "tradekey.com", "vinted.com", "wish.com", "zazzle.com",

  "bsky.app", "discord.com", "discord.gg", "fb.com", "goo.gl", "instagr.am", "linktr.ee", "lnkd.in", "medium.com",
  "messenger.com", "quora.com", "reddit.com", "snapchat.com", "substack.com", "t.co", "t.me", "telegram.org",
  "threads.com", "threads.net", "twitch.tv", "twitter.com", "vimeo.com", "vk.com", "wa.me", "whatsapp.com", "x.com",
  "youtu.be",

  "angi.com", "apollo.io", "bbb.org", "bing.com", "chamberofcommerce.com", "clutch.co", "crunchbase.com", "cylex.us.com",
  "dnb.com", "duckduckgo.com", "exportersindia.com", "foursquare.com", "goodfirms.co", "hm.com", "hotfrog.com", "indeed.com", "importyeti.com",
  "manta.com", "mapquest.com", "apple.com", "panjiva.com", "rocketreach.co", "sitejabber.com", "superpages.com",
  "thomasnet.com", "wholesalecentral.com", "yahoo.com", "yell.com", "yellowpages.ca", "yellowpages.com", "yellow.com",
  "zoominfo.com",

  // More marketplaces and places that sell for others.
  "abound.com", "ankorstore.com", "cafepress.com", "carousell.com", "creoate.com", "joor.com", "lazada.com", "newegg.com",
  "nuorder.com", "orderchamp.com", "overstock.com", "printful.com", "printify.com", "spreadshirt.com", "teespring.com",
  "therealreal.com", "thredup.com", "wayfair.com", "whatnot.com",

  // Lists of companies.
  "bark.com", "designrush.com", "ensun.io", "f6s.com", "feedspot.com", "makersrow.com", "nextdoor.com", "opencorporates.com",
  "sewport.com", "sortlist.com", "themanifest.com", "thumbtack.com", "volza.com", "ziprecruiter.com",

  // News, magazines and pages with lists of brands.
  "bbc.co.uk", "bbc.com", "businessinsider.com", "businesswire.com", "businessoffashion.com", "buzzfeed.com", "cnn.com",
  "complex.com", "cosmopolitan.com", "elle.com", "esquire.com", "fandom.com", "fashionunited.com", "fashionunited.uk",
  "forbes.com", "globenewswire.com", "gq-magazine.co.uk", "gq.com", "harpersbazaar.com", "highsnobiety.com", "hypebeast.com",
  "independent.co.uk", "instyle.com", "issuu.com", "menshealth.com", "msn.com", "nymag.com", "nytimes.com", "people.com",
  "prnewswire.com", "refinery29.com", "reuters.com", "scribd.com", "slideshare.net", "theguardian.com", "vogue.co.uk",
  "vogue.com", "wikihow.com", "whowhatwear.com", "womenshealthmag.com", "wwd.com",

  // Chains that are far too large to buy from a small maker.
  "abercrombie.com", "ae.com", "aldi.us", "bestbuy.com", "boohoo.com", "burlington.com", "champion.com", "costco.com",
  "decathlon.com", "dickssportinggoods.com", "fashionnova.com", "footlocker.com", "forever21.com", "gap.com", "gymshark.com",
  "hollisterco.com", "homedepot.com", "jcpenney.com", "jdsports.co.uk", "jdsports.com", "kohls.com", "levi.com", "lowes.com",
  "lululemon.com", "macys.com", "marksandspencer.com", "newlook.com", "next.co.uk", "nordstrom.com", "oldnavy.com",
  "prettylittlething.com", "primark.com", "puma.com", "riverisland.com", "ross.com", "sportsdirect.com", "tesco.com",
  "tjmaxx.com", "tkmaxx.com", "tommy.com", "underarmour.com", "uniqlo.com", "urbanoutfitters.com", "zara.com",
]);

export function toPlainDomain(address: string): string | null {
  const text = address.trim();
  if (!text || /[\s\\]/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(withScheme)) return null;
  const url = new URL(withScheme);
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^(www\.)+/, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  const domain = getDomain(host, { allowPrivateDomains: true });
  if (!domain || domain.startsWith("www.")) return null;
  if (!shopHosts.has(domain)) return domain;
  if (host === domain) return null;
  return `${host.slice(0, -domain.length - 1).split(".").at(-1)}.${domain}`;
}

export function isSkippedSite(address: string): boolean {
  const domain = toPlainDomain(address);
  if (!domain) return false;
  const owner = getDomain(domain) ?? domain;
  if (blockedDomains.has(domain) || blockedDomains.has(owner)) return true;
  return blockedNames.has(getDomainWithoutSuffix(domain) ?? "");
}
