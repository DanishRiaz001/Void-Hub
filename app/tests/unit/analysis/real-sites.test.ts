import { expect, test } from "vitest";
import { readCompany } from "@/lib/ai";
import { judgeBusiness } from "@/lib/ai/judge-business";
import { builtInProvider } from "@/lib/analysis/provider";

// Mistakes seen on real websites in the first real tracksuit search, with the sites' own wording.

test("an address that touched the next word on the page is dropped, never repaired, and the clean one is kept", async () => {
  const pages = [
    {
      url: "https://freelectapparel.com/contact",
      text: "Contact us\nEmail: freelect.jason@gmail.comOur team answers within 24 hours.\nSales: jason@freelectapparel.com\nWrite to hello@oneaimapparel.comattach your tech pack",
      links: ["mailto:jason@freelectapparel.com"],
    },
  ];
  const facts = await readCompany({ pages, companyDomain: "freelectapparel.com" }, builtInProvider);
  const emails = facts.contacts.map(({ email }) => email);
  expect(emails).toContain("jason@freelectapparel.com");
  expect(emails.some((email) => email && /\.com\w/.test(email))).toBe(false);
});

test("job titles, glued words and the writer of a blog post are not people", async () => {
  const pages = [
    {
      url: "https://anstarimpex.com/about",
      text: "Meet the team\nAhmedChief Executive Officer\nChief Executive Officer\nBy Thomas\nLatest news from the factory floor.\nOwner: Jonah Reyes\nEmail jonah@anstarimpex.com",
    },
  ];
  const names = (await readCompany({ pages, companyDomain: "anstarimpex.com" }, builtInProvider)).contacts.map(({ full_name }) => full_name);
  expect(names).toContain("Jonah Reyes");
  for (const wrong of ["AhmedChief Executive Officer", "Chief Executive Officer", "By Thomas", "Thomas", "AhmedChief"]) expect(names).not.toContain(wrong);
});

test("a casino guide on an old company address is never a buyer", async () => {
  const pages = [
    {
      url: "https://paengsolutions.com/",
      text: [
        "About the Casino Guide for Finnish Players – Paeng Solutions",
        "I started MoeMoe Casino with a clear goal: to build a open and entertaining site that genuinely understands what Finnish players value.",
        "The answers were straightforward: fast payouts, a bonus system without small print, and support in Finnish.",
        "Early on, I organized closed tests with a group of active Finnish gamblers who offered me very frank feedback.",
        "Deposit & Withdrawal Policy and Cash-Out Rules",
      ].join("\n"),
    },
  ];
  const judged = await judgeBusiness({ pages, companyDomain: "paengsolutions.com", product: "tracksuit" }, builtInProvider);
  expect([judged.kind, judged.could_buy]).toEqual(["service_only", "no"]);
});

test("a huge motorcycle OEM's dealer-contact page is never a buyer, even though it never names a factory", async () => {
  const pages = [
    {
      url: "https://heromotocorp.example/contact",
      text: [
        "Contact Us",
        "Find a dealer near you or get in touch with our regional offices.",
        "delhi@heromotocorp.example",
        "chandigarh@heromotocorp.example",
        "dehradun@heromotocorp.example",
        "info@herotcg.example",
        "Looking to become a dealer? Visit our dealer network page.",
      ].join("\n"),
    },
  ];
  const judged = await judgeBusiness({ pages, companyDomain: "heromotocorp.example", product: "motorcycle jacket" }, builtInProvider);
  expect([judged.kind, judged.could_buy]).toEqual(["big_chain", "no"]);
});

test("a small shop with only role addresses at one domain is not mistaken for a chain of offices", async () => {
  const pages = [
    {
      url: "https://ridgeclub.example/contact",
      text: "Ridge Club\nHeavy hoodies $80\nGet in touch: info@ridgeclub.example or sales@ridgeclub.example",
    },
  ];
  const judged = await judgeBusiness({ pages, companyDomain: "ridgeclub.example", product: "hoodie" }, builtInProvider);
  expect(judged.kind).not.toBe("big_chain");
});

test("a clothing brand that only mentions a bonus or a deposit stays a buyer", async () => {
  const pages = [
    {
      url: "https://quiet-thread.example/",
      text: "Quiet Thread\nWe design our own heavyweight hoodies and tracksuits in small batches.\nJoin our list for a welcome bonus. A deposit holds custom orders.\nEmail hello@quiet-thread.example",
    },
  ];
  const judged = await judgeBusiness({ pages, companyDomain: "quiet-thread.example", product: "tracksuit" }, builtInProvider);
  expect(judged.could_buy).not.toBe("no");
});
