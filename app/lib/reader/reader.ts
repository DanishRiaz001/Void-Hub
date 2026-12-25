import { toPlainDomain } from "@/lib/search/domain";
import { checkDomain, checkUrl } from "./address";
import { realNetwork, requestOnce, robotsName, type Answer, type Budget, type Limits, type Network } from "./fetch-page";
import { readHtml, tidyText, type PageLink } from "./html";
import { parseRobots, readAnything, readNothing, type RobotsRules } from "./robots";
import { realClock, SiteSpacing, type Clock } from "./spacing";
import { ReadError, type CompanyReader, type ReadPage, type SiteReading } from "./types";

export const maxPages = 5;
export const gapMs = 2_000;
const longestDelaySeconds = 10;

export const normalLimits: Limits = { timeoutMs: 10_000, maxBytes: 2 * 1024 * 1024, maxRedirects: 5 };

export type ReaderParts = { network?: Network; clock?: Clock; limits?: Partial<Limits> };

type PageKind = "contact" | "about" | "wholesale";

const kinds: { kind: PageKind; words: RegExp; usualPath: string }[] = [
  {
    kind: "contact",
    words: /contact|get[-_ ]in[-_ ]touch|kontakt|contatt|impressum/i,
    usualPath: "/contact",
  },
  {
    kind: "about",
    words: /about|our[-_ ]story|who[-_ ]we[-_ ]are|our[-_ ]team|over[-_ ]ons|om[-_ ]oss|a[-_ ]propos|chi[-_ ]siamo/i,
    usualPath: "/about",
  },
  {
    kind: "wholesale",
    words: /wholesale|stockist|dealer|distributor|b2b|private[-_ ]label|become[-_ ]a[-_ ]retailer|trade[-_ ]account/i,
    usualPath: "/wholesale",
  },
];

const notPages =
  /\.(?:pdf|jpe?g|png|gif|webp|avif|svg|mp4|mov|zip|docx?|xlsx?|css|js|json|xml|ics|vcf)$|\/(?:cart|checkout|login|log-in|signin|sign-in|register|account|customer|wp-admin|wp-login\.php|cdn-cgi)(?:\/|$)/i;

function siteOf(url: URL): string {
  return toPlainDomain(url.hostname) ?? url.hostname;
}

function pageKey(url: URL): string {
  return `${url.hostname.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
}

export function choosePages(home: URL, links: PageLink[], room: number): URL[] {
  const taken = new Set([pageKey(home)]);
  const found: Record<PageKind, { url: URL; score: number }[]> = { contact: [], about: [], wholesale: [] };

  for (const link of links) {
    if (/^\s*#/.test(link.href)) continue;
    let url: URL;
    try {
      url = checkUrl(link.href, home);
    } catch {
      continue;
    }
    if (siteOf(url) !== siteOf(home) || notPages.test(url.pathname) || taken.has(pageKey(url))) continue;
    const inPath = kinds.find(({ words }) => words.test(url.pathname));
    const match = inPath ?? kinds.find(({ words }) => link.text.length <= 40 && words.test(link.text));
    if (!match) continue;
    taken.add(pageKey(url));
    const depth = url.pathname.split("/").filter(Boolean).length;
    found[match.kind].push({ url, score: (inPath ? 0 : 5) + depth + (url.search ? 2 : 0) });
  }

  const first: URL[] = [];
  const later: URL[] = [];
  for (const { kind, usualPath } of kinds) {
    const [best, ...rest] = found[kind].sort((a, b) => a.score - b.score).map(({ url }) => url);
    first.push(best ?? new URL(usualPath, home));
    later.push(...rest);
  }
  return [...first, ...later].slice(0, room);
}

function pageCharset(contentType: string, body: Buffer): string {
  const named = /charset\s*=\s*["']?([\w-]+)/i;
  return named.exec(contentType)?.[1] ?? named.exec(body.subarray(0, 1024).toString("latin1"))?.[1] ?? "utf-8";
}

function bodyText(contentType: string, body: Buffer): string {
  try {
    return new TextDecoder(pageCharset(contentType, body)).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

function statusProblem(status: number): ReadError {
  if (status === 404 || status === 410) return new ReadError("not_found");
  if (status === 429 || status === 503) return new ReadError("busy");
  if (status >= 500) return new ReadError("unreachable");
  return new ReadError("refused");
}

export function createSafeReader(parts: ReaderParts = {}): CompanyReader {
  if (parts.network && process.env.NODE_ENV === "production") {
    throw new Error("The website reader's network cannot be replaced on a live website.");
  }
  const network = parts.network ?? realNetwork;
  const limits = { ...normalLimits, ...parts.limits };
  const spacing = new SiteSpacing(parts.clock ?? realClock);

  async function read(domain: string, options: { signal?: AbortSignal } = {}): Promise<SiteReading> {
    const { signal } = options;
    const reading: SiteReading = { domain, pages: [], skipped: [], problem: null };
    const robots = new Map<string, RobotsRules>();
    const seen = new Set<string>();

    const ask = async (url: URL, wanted: "page" | "robots", budget: Budget, delaySeconds: number): Promise<Answer> => {
      try {
        await spacing.wait(siteOf(url), Math.max(gapMs, delaySeconds * 1000), signal);
      } catch {
        throw new ReadError("stopped");
      }
      return requestOnce(url, wanted, network, budget, signal);
    };

    const newBudget = (): Budget => ({ msLeft: limits.timeoutMs, bytesLeft: limits.maxBytes });

    const loadRobots = async (origin: string): Promise<RobotsRules> => {
      const budget = newBudget();
      let url = checkUrl("/robots.txt", new URL(origin));
      for (let hop = 0; hop <= limits.maxRedirects; hop++) {
        const answer = await ask(url, "robots", budget, 0);
        if (answer.kind === "redirect") {
          url = checkUrl(answer.to, url);
          continue;
        }
        const { status } = answer;
        if (status >= 200 && status < 300) return parseRobots(answer.body.toString("utf8"), robotsName);
        if (status === 429 || status === 503) throw new ReadError("busy");
        // Stricter than the robots standard: "you may not see robots.txt" is taken as "do not read".
        if (status === 401 || status === 403) return readNothing;
        return status >= 400 && status < 500 ? readAnything : readNothing;
      }
      return readNothing;
    };

    const rulesFor = async (url: URL): Promise<RobotsRules> => {
      const known = robots.get(url.origin);
      if (known) return known;
      const rules = await loadRobots(url.origin);
      robots.set(url.origin, rules);
      return rules;
    };

    const readPage = async (start: URL): Promise<{ url: URL; page: ReadPage; links: PageLink[] } | null> => {
      const budget = newBudget();
      const visited = new Set<string>();
      let url = start;
      for (let hop = 0; hop <= limits.maxRedirects; hop++) {
        if (visited.has(url.href)) throw new ReadError("too_many_redirects");
        if (seen.has(url.href)) return null;
        visited.add(url.href);
        const rules = await rulesFor(url);
        if (!rules.allows(url.pathname + url.search) || rules.delaySeconds > longestDelaySeconds) {
          throw new ReadError("robots");
        }
        const answer = await ask(url, "page", budget, rules.delaySeconds);
        seen.add(url.href);
        if (answer.kind === "redirect") {
          url = checkUrl(answer.to, url);
          continue;
        }
        if (answer.status < 200 || answer.status > 299) throw statusProblem(answer.status);
        const text = bodyText(answer.contentType, answer.body);
        const isPlain = /^\s*text\/plain/i.test(answer.contentType);
        const readable = isPlain ? { text: tidyText(text), links: [], contactLinks: [] } : readHtml(text);
        return { url, page: { url: url.href, text: readable.text, links: readable.contactLinks }, links: readable.links };
      }
      throw new ReadError("too_many_redirects");
    };

    const readHome = async (host: string) => {
      const starts = [`https://${host}/`, `https://www.${host}/`, `http://${host}/`];
      let last = new ReadError("unreachable");
      for (const start of host.startsWith("www.") ? [starts[0], starts[2]] : starts) {
        try {
          return await readPage(checkUrl(start));
        } catch (error) {
          if (!(error instanceof ReadError)) throw error;
          last = error;
          if (error.code !== "unreachable" || robots.size > 0) throw error;
        }
      }
      throw last;
    };

    try {
      const home = await readHome(checkDomain(domain));
      if (!home) return reading;
      reading.pages.push(home.page);
      for (const url of choosePages(home.url, home.links, maxPages - 1)) {
        try {
          const result = await readPage(url);
          if (result) reading.pages.push(result.page);
        } catch (error) {
          if (!(error instanceof ReadError)) throw error;
          reading.skipped.push({ url: url.href, problem: error });
          if (error.code === "busy" || error.code === "stopped") {
            reading.problem = error;
            break;
          }
        }
      }
    } catch (error) {
      if (!(error instanceof ReadError)) throw error;
      reading.problem = error;
    }
    return reading;
  }

  return { name: "website", read };
}
