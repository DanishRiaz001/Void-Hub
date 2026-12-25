import { expect, test, vi } from "vitest";
import { readCompany } from "@/lib/ai";
import { readHtml } from "@/lib/reader/html";

vi.mock("server-only", () => ({}));

const facts = (email: string) => ({
  company_name: "Brand", country: "US", city: null, buyer_type: null, what_they_sell: "Hoodies",
  contacts: [{ full_name: null, role: null, email, phone: null, social_url: null, source_url: "https://brand.example/" }],
});

test("an email that is only a link on the page reaches the AI check, and an invented one does not pass", async () => {
  const { text, contactLinks } = readHtml('<p>Hoodies</p><a href="mailto:brandmakers@mail.example?subject=Hi"><svg></svg></a>');
  const pages = [{ url: "https://brand.example/", text, links: contactLinks }];
  const read = (email: string) => readCompany({ pages, companyDomain: "brand.example" }, { complete: async () => facts(email) });
  expect((await read("brandmakers@mail.example")).contacts.map((contact) => contact.email)).toEqual(["brandmakers@mail.example"]);
  expect((await read("owner@brand.example")).contacts.map((contact) => contact.email).filter(Boolean)).toEqual([]);
});
