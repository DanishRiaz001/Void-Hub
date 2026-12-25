// @vitest-environment node
import { describe, expect, test } from "vitest";
import { isSkippedSite, toPlainDomain } from "@/lib/search";

describe("toPlainDomain", () => {
  test.each([
    ["https://www.Northline.example/pages/contact?x=1#top", "northline.example"],
    ["NORTHLINE.EXAMPLE", "northline.example"],
    ["  www.northline.example  ", "northline.example"],
    ["http://northline.example:80/", "northline.example"],
    ["//www.northline.example/a", "northline.example"],
    ["northline.example.", "northline.example"],
    ["https://shop.northline.example", "northline.example"],
    ["https://www.brand.co.uk/", "brand.co.uk"],
    ["https://shop.brand.co.uk/", "brand.co.uk"],
    ["https://brand.com.au", "brand.com.au"],
    ["https://www.brand.co.nz/x", "brand.co.nz"],
    ["https://brand-one.myshopify.com/", "brand-one.myshopify.com"],
    ["https://www.brand-one.bigcartel.com/products", "brand-one.bigcartel.com"],
    ["https://brand-two.squarespace.com", "brand-two.squarespace.com"],
    ["https://münchen-mode.example", "xn--mnchen-mode-thb.example"],
    ["https://www.com", null],
    ["co.uk", null],
    ["myshopify.com", null],
    ["bigcartel.com", null],
    ["localhost", null],
    ["http://127.0.0.1/", null],
    ["http://2130706433/", null],
    ["http://[::1]/", null],
    ["https://user:pass@northline.example", null],
    ["info@northline.example", null],
    ["mailto:info@northline.example", null],
    ["ftp://northline.example", null],
    ["javascript:alert(1)", null],
    ["not a website", null],
    ["", null],
  ])("%s becomes %s", (address, domain) => {
    expect(toPlainDomain(address)).toBe(domain);
  });

  test("every result passes the companies.domain check and does not change when cleaned again", () => {
    for (const address of ["https://WWW.www.Brand.CO.UK/", "HTTP://Shop.Brand.Example", "www.brand.myshopify.com"]) {
      const domain = toPlainDomain(address)!;
      expect(domain).toBe(domain.toLowerCase());
      expect(domain).not.toMatch(/^(https?:|www\.)/);
      expect(toPlainDomain(domain)).toBe(domain);
    }
  });
});

describe("isSkippedSite", () => {
  test.each([
    "https://www.amazon.com/hoodies",
    "https://www.amazon.co.uk/",
    "https://www.ebay.de/",
    "https://www.etsy.com/shop/brand",
    "https://www.instagram.com/brand/",
    "https://m.facebook.com/brand",
    "https://uk.linkedin.com/company/brand",
    "https://www.google.com/maps/place/brand",
    "https://sites.google.com/view/brand",
    "https://www.yelp.com/biz/brand",
    "https://x.com/brand",
    "https://www.faire.com/brand",
    "https://www.yellowpages.com/",
    "https://www.nike.com/w/tracksuits",
    "https://www.adidas.co.uk/",
    "https://www2.hm.com/en_us/",
    "https://www.zara.com/us/",
    "https://us.shein.com/",
    "https://www.forbes.com/best-tracksuits",
    "https://www.vogue.com/article/velour",
    "https://www.bark.com/en/us/",
  ])("skips %s", (address) => expect(isSkippedSite(address)).toBe(true));

  test.each([
    "https://northline.example/instagram.com",
    "https://notamazon.example/",
    "https://amazon-river-wear.example",
    "https://brand.myshopify.com",
    "https://target-sports.example",
    "https://zara-lane-boutique.example",
    "https://next-drop.example",
  ])("keeps %s", (address) => expect(isSkippedSite(address)).toBe(false));
});
