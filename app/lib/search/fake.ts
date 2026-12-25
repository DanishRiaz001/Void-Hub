import type { SearchProvider, SearchResult } from "./provider";

export const fakeKnownDomains = ["northpine-apparel.example", "copper-finch.example"] as const;

export const fakeSearchResults: readonly SearchResult[] = [
  {
    title: "Northpine Test Apparel | Heavyweight basics",
    url: "https://www.northpine-apparel.example/",
    description: "Heavyweight hoodies and sweatpants. Wholesale inquiries welcome.",
  },
  {
    title: "Copper Finch Test Co",
    url: "https://copper-finch.example/collections/hoodies",
    description: "Small batch hoodies from Austin.",
  },
  {
    title: "Northline Test Supply | Hoodies and fleece",
    url: "https://www.northline-supply.example/",
    description: "Our own heavyweight hoodies, made in small runs.",
  },
  {
    title: "Kerb & Test Co | Wholesale",
    url: "https://kerb-and-co.example/pages/wholesale",
    description: "A new drop each month. Stores can ask for wholesale.",
  },
  {
    title: "Red Mesa Test Goods",
    url: "https://redmesa-goods.example/",
    description: "Printed hoodies and shirts from the desert.",
  },
  {
    title: "Harbor Mall Test Outlet",
    url: "https://www.harbor-mall-outlet.example/stores",
    description: "Big brands for less.",
  },
  {
    title: "Slow Tram Test Studio | About us",
    url: "https://slow-tram.example/about",
    description: "Two friends making loose fit tracksuits.",
  },
  {
    title: "Ninth Pier Test Clothing",
    url: "https://shop.ninth-pier.example/",
    description: "Streetwear from the waterfront.",
  },
  {
    title: "Gravel & Test Thread",
    url: "http://gravel-thread.example/contact",
    description: "Contact us about custom fleece and wholesale.",
  },
  {
    title: "Olive Yard Test Label",
    url: "https://www.olive-yard.example/?ref=search",
    description: "Everyday hoodies in soft colours.",
  },
];

// Made-up answers for the profile finder. The websites are the same as above, so practice mode adds no other companies.
const fakeProfiles: Record<string, readonly SearchResult[]> = {
  instagram: [
    {
      title: "Northline Test Supply (@northlinesupply) • Instagram photos and videos",
      url: "https://www.instagram.com/northlinesupply/?hl=en",
      description: "4,210 Followers, 180 Following, 96 Posts - Streetwear brand from Portland. Heavyweight hoodies in small runs. northline-supply.example",
    },
    {
      title: "Slow Tram Test Studio (@slowtram) • Instagram photos and videos",
      url: "https://www.instagram.com/slowtram/",
      description: "Loose fit tracksuits. We make every piece in small numbers. San Francisco.",
    },
    {
      title: "Paper Lantern Test Tees (@paper.lantern.tees) • Instagram",
      url: "https://www.instagram.com/paper.lantern.tees/",
      description: "Clothing brand. Printed shirts and hoodies. Wholesale: hello@paper-lantern.example",
    },
    {
      title: "Kerb & Test Co on Instagram: \"New drop on Friday\"",
      url: "https://www.instagram.com/p/TESTPOST01/",
      description: "A post, not a profile.",
    },
    {
      title: "Jordan Sample (@jordan.sample) • Instagram photos and videos",
      url: "https://www.instagram.com/jordan.sample/",
      description: "Digital creator. I love streetwear.",
    },
  ],
  facebook: [
    {
      title: "Olive Yard Test Label | Los Angeles CA | Facebook",
      url: "https://www.facebook.com/oliveyardlabel/",
      description: "Clothing brand. Everyday hoodies in soft colours. Call 213-555-0188. Website: https://www.olive-yard.example/",
    },
    {
      title: "Streetwear sellers of Portland | Facebook",
      url: "https://www.facebook.com/groups/100000000000001/",
      description: "A group, not a business page.",
    },
  ],
  linkedin: [
    {
      title: "Ninth Pier Test Clothing | LinkedIn",
      url: "https://www.linkedin.com/company/ninth-pier",
      description: "Streetwear from the waterfront in Baltimore. Website: https://ninth-pier.example",
    },
    {
      title: "Alex Sample - Buyer - Ninth Pier Test Clothing | LinkedIn",
      url: "https://www.linkedin.com/in/alex-sample",
      description: "A person, not a company.",
    },
  ],
};

export function createFakeSearch(): SearchProvider {
  return {
    name: "fake",
    async search(request) {
      const network = request.phrase.match(/^site:(instagram|facebook|linkedin)\.com(?:\/company)? /)?.[1];
      if (network) return fakeProfiles[network].map((result) => ({ ...result }));
      return fakeSearchResults.map((result) => ({ ...result }));
    },
  };
}
