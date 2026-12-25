import type { CompanyFacts, ReadCompanyInput } from "@/lib/ai/read-company";
import { readContacts } from "./read-contacts";
import { readBuyerType, readGoods } from "./read-goods";
import { readName } from "./read-name";
import { readPlace } from "./read-place";
import { domainLabel } from "./read-text";

/**
 * Fills in the company form from the website pages by fixed rules, with no AI.
 * Every value is copied from the pages, or left empty when the pages do not say it.
 */
export function analyseCompany({ pages, companyDomain }: ReadCompanyInput): CompanyFacts {
  const label = domainLabel(pages, companyDomain);
  const company_name = readName(pages, label).slice(0, 200);
  const { country, city } = readPlace(pages);
  return {
    company_name,
    country,
    city,
    buyer_type: readBuyerType(pages),
    what_they_sell: readGoods(pages, company_name),
    contacts: readContacts(pages, company_name, label, companyDomain),
  };
}
