// @vitest-environment node
import { expect, test } from "vitest";
import { matchSite } from "@/lib/find-profiles/match-site";

const match = (address: string, name: string, handle: string, text = "", country = "US") => matchSite(address, { name, handle }, country, text);

test.each([
  ["https://www.slow-tram.example/about", "Slow Tram Test Studio", "slowtram", "slow-tram.example"],
  ["https://kerb-and-co.example/", "Kerb & Co", "kerbs", "kerb-and-co.example"],
  ["https://shop.ninthpier.com/", "Ninth Pier", "ninth_pier_clothing", "ninthpier.com"],
  ["https://cafe-noir.com", "Café Noir", "cn.tees", "cafe-noir.com"],
  ["https://oliveyard.myshopify.com/", "Olive Yard", "olive.yard", "oliveyard.myshopify.com"],
  ["https://oliveyard.com", "Olive", "Olive-Yard-100012345678", "oliveyard.com"],
])("%s clearly belongs to %s", (address, name, handle, domain) => {
  expect(match(address, name, handle)).toBe(domain);
});

test.each([
  ["another word in the name", "https://northline-yachts.com", "Northline", "northline"],
  ["the name is only a part", "https://thenorthlinehotel.com", "Northline", "northline"],
  ["a shorter name", "https://north.com", "Northline Supply", "northlinesupply"],
  ["one letter differs", "https://northlime.com", "Northline", "northline"],
  ["campus is not camp", "https://camp.com", "Campus", "campus"],
  ["mexico is not mexi", "https://mexico.com", "Mexi", "mexi"],
  ["the name is only in the path", "https://news.example/northline", "Northline", "northline"],
  ["the name is only in front of another domain", "https://northline.other-shop.com", "Northline", "northline"],
  ["a name that says only what is sold", "https://streetwearbrand.com", "Streetwear Brand", "streetwear.brand"],
  ["very short", "https://abc.com", "ABC", "abc"],
  ["a social network", "https://www.instagram.com/northline", "Instagram", "instagram"],
  ["a marketplace", "https://www.etsy.com/shop/northline", "Etsy", "etsy"],
  ["another country", "https://northline.de", "Northline", "northline"],
  ["not an address", "northline", "Northline", "northline"],
])("refused: %s", (_why, address, name, handle) => {
  expect(match(address, name, handle, `${name} official website`)).toBeNull();
});

test("a small difference needs the full name in the text about the site", () => {
  expect(match("https://northline.com", "Northline Co", "nl.tees")).toBeNull();
  expect(match("https://northline.com", "Northline Co", "nl.tees", "Northline Co | Heavyweight hoodies")).toBe("northline.com");
  expect(match("https://shopnorthline.com", "Northline", "northline", "Northline: official store")).toBe("shopnorthline.com");
  expect(match("https://shopnorthline.com", "Northline", "northline", "Northlines and more")).toBeNull();
  expect(match("https://bookstore.com", "Book", "book", "Book")).toBeNull();
});

test("the country ending must fit", () => {
  expect(match("https://northline.co.uk", "Northline", "northline", "", "GB")).toBe("northline.co.uk");
  expect(match("https://northline.nl", "Northline", "northline", "", "NL")).toBe("northline.nl");
  expect(match("https://northline.co", "Northline", "northline")).toBe("northline.co");
});
