import { isSkippedSite, toPlainDomain } from "./domain";
import { buildSearchPhrases, countryCode, type SearchChoices } from "./phrases";
import { SearchError, type SearchProvider } from "./provider";

export type FoundCompany = { domain: string; title: string; description: string; sourceUrl: string };

export type CompanySearch = {
  phrases: string[];
  companies: FoundCompany[];
  counts: { results: number; repeated: number; known: number; skippedSites: number; unreadable: number };
  problem: SearchError | null;
};

export async function findCompanies(
  provider: SearchProvider,
  choices: SearchChoices,
  knownDomains: Iterable<string>,
  options: { signal?: AbortSignal } = {},
): Promise<CompanySearch> {
  const phrases = buildSearchPhrases(choices);
  const country = countryCode(choices.country);
  const known = new Set([...knownDomains].map((domain) => toPlainDomain(domain) ?? domain.trim().toLowerCase()));
  const seen = new Set<string>();
  const companies: FoundCompany[] = [];
  const counts = { results: 0, repeated: 0, known: 0, skippedSites: 0, unreadable: 0 };
  let problem: SearchError | null = null;
  let answered = false;

  for (const phrase of phrases) {
    try {
      const results = await provider.search({ phrase, country, signal: options.signal });
      answered = true;
      for (const result of results) {
        counts.results++;
        const domain = toPlainDomain(result.url);
        if (domain && seen.has(domain)) {
          counts.repeated++;
          continue;
        }
        if (domain) seen.add(domain);
        if (isSkippedSite(result.url)) counts.skippedSites++;
        else if (!domain) counts.unreadable++;
        else if (known.has(domain)) counts.known++;
        else companies.push({ domain, title: result.title, description: result.description, sourceUrl: result.url });
      }
    } catch (error) {
      if (!(error instanceof SearchError)) throw error;
      if (!answered) throw error;
      problem = error;
      break;
    }
  }

  return { phrases, companies, counts, problem };
}
