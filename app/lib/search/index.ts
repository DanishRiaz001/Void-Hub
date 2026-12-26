import { createBraveSearch } from "./brave";
import { createFakeSearch } from "./fake";
import type { SearchProvider } from "./provider";
import { createSerperSearch } from "./serper";
import { fakesAreOn } from "./use-fakes";

export function getSearchProvider(): SearchProvider {
  if (fakesAreOn()) return createFakeSearch();
  return process.env.SERPER_API_KEY?.trim() ? createSerperSearch() : createBraveSearch();
}

export { isSkippedSite, toPlainDomain } from "./domain";
export { findCompanies, type CompanySearch, type FoundCompany } from "./find-companies";
export { buildSearchPhrases, cleanProduct, cleanSpecialty, type SearchChoices } from "./phrases";
export {
  SearchError,
  type SearchErrorCode,
  type SearchProvider,
  type SearchRequest,
  type SearchResult,
} from "./provider";
