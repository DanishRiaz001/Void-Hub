import { checkDomain } from "./address";
import { ReadError, type CompanyReader, type ReadPage } from "./types";

const sites: Record<string, Record<string, string>> = {
  "northpine-apparel.example": {
    "/": "Northpine Test Apparel\nHeavyweight hoodies and sweatpants, designed in Portland, Oregon.",
    "/contact": "Contact Northpine Test Apparel\nhello@northpine-apparel.example (mailto:hello@northpine-apparel.example)",
  },
  "copper-finch.example": {
    "/": "Copper Finch Test Co\nSmall batch hoodies from Austin, Texas.",
    "/contact": "Contact\nEmail studio@copper-finch.example",
  },
  "northline-supply.example": {
    "/": "Northline Test Supply\nOur own heavyweight hoodies and fleece, made in small runs.\nInstagram (https://www.instagram.com/northline-test-supply/)",
    "/contact":
      "Contact\nWrite to us: buying@northline-supply.example (mailto:buying@northline-supply.example)\nCall 503-555-0142 (tel:+15035550142)\nPortland, Oregon, United States",
    "/about": "About us\nDana Sample started Northline Test Supply in Portland. Dana is the owner and picks every fabric.",
    "/wholesale": "Wholesale inquiries\nStores and makers can write to buying@northline-supply.example.",
  },
  "kerb-and-co.example": {
    "/": "Kerb & Test Co\nA new drop each month: hoodies, tracksuits and caps.",
    "/contact": "Contact\nhello@kerb-and-co.example (mailto:hello@kerb-and-co.example)\nBrooklyn, New York, United States",
    "/about": "Our story\nFounded by Lee Sample. We are a team of three.",
    "/pages/wholesale": "Wholesale\nWe work with small shops and are looking for new makers. Minimum order 24 pieces.",
  },
  "redmesa-goods.example": {
    "/": "Red Mesa Test Goods\nPrinted hoodies and shirts. We print on ready-made blanks in Tucson, Arizona.",
    "/contact": "Contact\nshop@redmesa-goods.example\nCall 520-555-0117 (tel:+15205550117)",
  },
  "harbor-mall-outlet.example": {
    "/": "Harbor Mall Test Outlet\nBig brands for less. Shoes, bags and clothing from well-known names.",
    "/contact": "Store phone\n207-555-0163 (tel:+12075550163)\nPortland, Maine, United States",
  },
  "slow-tram.example": {
    "/": "Slow Tram Test Studio\nLoose fit tracksuits and heavyweight sweats, drawn in San Francisco, California.",
    "/about": "About us\nPat Sample and Kit Sample run the studio together. Pat is the founder.",
    "/contact": "Contact\nstudio@slow-tram.example (mailto:studio@slow-tram.example)",
  },
  "ninth-pier.example": {
    "/": "Ninth Pier Test Clothing\nStreetwear from the waterfront in Baltimore, Maryland. Hoodies, joggers and jackets.",
    "/contact": "Contact\nThere is a contact form on this page.",
  },
  "gravel-thread.example": {
    "/": "Gravel & Test Thread\nCustom fleece for outdoor clubs in Denver, Colorado.",
    "/contact": "Contact\nAsk for Robin Sample, buyer: robin@gravel-thread.example (mailto:robin@gravel-thread.example)",
    "/wholesale": "Wholesale\nWe buy hoodies in lots of 100 and sell to clubs and teams.",
  },
  "olive-yard.example": {
    "/": "Olive Yard Test Label\nEveryday hoodies in soft colours. Los Angeles, California.",
    "/contact": "Contact\nhi@olive-yard.example (mailto:hi@olive-yard.example)\nCall 213-555-0188 (tel:+12135550188)",
    "/about": "About\nOlive Yard is owned by Jo Sample. Every piece is sewn by a partner factory.",
  },
};

export const fakeSiteDomains = Object.keys(sites);

export function createFakeReader(): CompanyReader {
  return {
    name: "fake",
    async read(domain, options = {}) {
      const stopped = options.signal?.aborted ? new ReadError("stopped") : null;
      if (stopped) return { domain, pages: [], skipped: [], problem: stopped };
      try {
        const host = checkDomain(domain);
        if (!Object.hasOwn(sites, host)) throw new ReadError("unreachable");
        const pages: ReadPage[] = Object.entries(sites[host]).map(([path, text]) => ({
          url: `https://${host}${path}`,
          text,
          links: [...text.matchAll(/\(((?:mailto:|tel:|https:)[^)]+)\)/g)].map((match) => match[1]),
        }));
        return { domain, pages, skipped: [], problem: null };
      } catch (error) {
        if (!(error instanceof ReadError)) throw error;
        return { domain, pages: [], skipped: [], problem: error };
      }
    },
  };
}
