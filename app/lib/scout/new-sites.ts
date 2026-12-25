import { getDomain } from "tldts";
import { z } from "zod";
import { toPlainDomain } from "@/lib/search/domain";
import { fakesAreOn } from "@/lib/search/use-fakes";

export type NewSite = { domain: string; firstSeen: Date };

export interface NewSiteSource {
  readonly name: string;
  /** Web addresses with this word that got their first certificate in the last 14 days, newest first. */
  find(word: string, options: { now: Date; signal?: AbortSignal }): Promise<NewSite[]>;
}

/** The public list was slow, down or gave a strange answer. That never stops the scout. */
export class NewSitesError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "NewSitesError";
  }
}

export const newSiteWords = ["apparel", "streetwear", "activewear", "sportswear", "clothing", "uniforms", "teamwear"] as const;
export const mostNewSites = 20;
const newForMs = 14 * 24 * 60 * 60 * 1000;

const answerShape = z.array(z.object({ name_value: z.string(), not_before: z.string() }));

// The list writes UTC times without saying so.
const readTime = (text: string) => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`);

/** The address the business bought itself, or null for a place at a hosting service. */
function ownDomain(name: string): string | null {
  const host = name.trim().toLowerCase().replace(/^\*\./, "");
  const domain = toPlainDomain(host);
  return domain !== null && domain === getDomain(host) ? domain : null;
}

export function newSitesFrom(answer: unknown, now: Date): NewSite[] {
  const records = answerShape.safeParse(answer);
  if (!records.success) throw new NewSitesError("unknown answer shape");
  const first = new Map<string, number>();
  for (const { name_value, not_before } of records.data) {
    const time = readTime(not_before);
    if (Number.isNaN(time)) continue;
    for (const domain of new Set(name_value.split("\n").map(ownDomain))) {
      if (domain && newSiteWords.some((word) => domain.split(".")[0].includes(word))) {
        first.set(domain, Math.min(time, first.get(domain) ?? time));
      }
    }
  }
  return [...first]
    .filter(([, time]) => time > now.getTime() - newForMs && time <= now.getTime())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, mostNewSites)
    .map(([domain, time]) => ({ domain, firstSeen: new Date(time) }));
}

export type CertificateOptions = { fetch?: typeof fetch; timeoutMs?: number; mostBytes?: number };

async function readText(response: Response, mostBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = await reader?.read();
    if (!part || part.done) return Buffer.concat(parts).toString("utf8");
    size += part.value.byteLength;
    if (size > mostBytes) {
      await reader?.cancel();
      throw new NewSitesError("the answer is too big");
    }
    parts.push(part.value);
  }
}

/** Reads the public certificate records at crt.sh. One request for each run, because the service is free and shared. */
export function createCertificateSource(options: CertificateOptions = {}): NewSiteSource {
  const { fetch: send = fetch, timeoutMs = 30_000, mostBytes = 5_000_000 } = options;
  return {
    name: "certificates",
    async find(word, { now, signal }) {
      const url = new URL("https://crt.sh/");
      url.search = new URLSearchParams({ q: `%${word}%`, output: "json", exclude: "expired" }).toString();
      const timeout = AbortSignal.timeout(timeoutMs);
      try {
        const response = await send(url, {
          headers: { Accept: "application/json" },
          redirect: "error",
          cache: "no-store",
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        if (!response.ok) {
          await response.body?.cancel();
          throw new NewSitesError(`answer ${response.status}`);
        }
        return newSitesFrom(JSON.parse(await readText(response, mostBytes)), now);
      } catch (error) {
        throw error instanceof NewSitesError ? error : new NewSitesError(timeout.aborted ? "too slow" : "no answer");
      }
    },
  };
}

export const fakeNewSites = ["northpine-apparel.example", "fresh-loop-streetwear.example"] as const;

export function createFakeNewSites(): NewSiteSource {
  return {
    name: "fake",
    async find(_word, { now }) {
      return fakeNewSites.map((domain, index) => ({ domain, firstSeen: new Date(now.getTime() - (index + 1) * 24 * 60 * 60 * 1000) }));
    },
  };
}

export const getNewSiteSource = (): NewSiteSource => (fakesAreOn() ? createFakeNewSites() : createCertificateSource());
