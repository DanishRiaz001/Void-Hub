import { z } from "zod";
import { SearchError, type SearchProvider, type SearchRequest, type SearchResult } from "./provider";

const endpoint = "https://api.search.brave.com/res/v1/web/search";
const timeoutMs = 10_000;
const maxTries = 3;
const longestWaitMs = 5_000;

const braveCountries = new Set(
  "AR AU AT BE BR CA CL DK FI FR DE GR HK IN ID IT JP KR MY MX NL NZ NO CN PL PT PH RU SA ZA ES SE CH TW TR GB US".split(" "),
);

const answerShape = z.object({
  web: z
    .object({
      results: z.array(z.object({ title: z.string(), url: z.string(), description: z.string().nullish() })),
    })
    .nullish(),
});

const errorShape = z.object({ error: z.object({ code: z.string() }) });

const quotaCodes = new Set(["QUOTA_LIMITED", "USAGE_LIMIT_EXCEEDED", "CREDIT_EXHAUSTED"]);
const keyCodes = new Set([
  "SUBSCRIPTION_NOT_FOUND",
  "SUBSCRIPTION_TOKEN_INVALID",
  "RESOURCE_NOT_ALLOWED",
  "OPTION_NOT_IN_PLAN",
]);

export type BraveOptions = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

function firstNumber(headers: Headers, name: string): number | null {
  const text = headers.get(name)?.split(",")[0].trim();
  return text && /^\d+$/.test(text) ? Number(text) : null;
}

function resetMs(headers: Headers): number {
  return (firstNumber(headers, "x-ratelimit-reset") ?? 1) * 1000;
}

async function failure(response: Response): Promise<SearchError> {
  const body = errorShape.safeParse(await response.json().catch(() => null));
  const code = body.success ? body.data.error.code : "";
  if (quotaCodes.has(code) || response.status === 402) return new SearchError("quota_used");
  if (keyCodes.has(code) || response.status === 401 || response.status === 403) return new SearchError("bad_key");
  if (response.status === 429) return new SearchError("rate_limited");
  if (response.status >= 500) return new SearchError("unavailable");
  return new SearchError("bad_request");
}

export function createBraveSearch(options: BraveOptions = {}): SearchProvider {
  const key = process.env.BRAVE_API_KEY?.trim();
  if (!key) throw new SearchError("missing_key");
  const send = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  let pauseMs = 0;

  async function once(request: SearchRequest): Promise<SearchResult[] | { retryAfterMs: number; error: SearchError }> {
    const url = new URL(endpoint);
    const country = request.country.toUpperCase();
    url.search = new URLSearchParams({
      q: request.phrase,
      country: braveCountries.has(country) ? country : "ALL",
      search_lang: "en",
      count: "20",
      result_filter: "web",
      text_decorations: "false",
      ...(request.freshness && { freshness: `p${request.freshness[0]}` }),
    }).toString();

    const timeout = AbortSignal.timeout(options.timeoutMs ?? timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    try {
      const response = await send(url, {
        headers: { Accept: "application/json", "X-Subscription-Token": key! },
        // A followed redirect would hand the key to another server.
        redirect: "error",
        cache: "no-store",
        signal,
      });
      if (!response.ok) {
        const error = await failure(response);
        if (error.code === "rate_limited") return { retryAfterMs: resetMs(response.headers), error };
        throw error;
      }
      if (firstNumber(response.headers, "x-ratelimit-remaining") === 0) pauseMs = resetMs(response.headers);
      const answer = answerShape.safeParse(await response.json());
      if (!answer.success) throw new SearchError("bad_answer");
      return (answer.data.web?.results ?? []).map(({ title, url, description }) => ({
        title,
        url,
        description: description ?? "",
      }));
    } catch (error) {
      if (error instanceof SearchError) throw error;
      if (request.signal?.aborted) throw new SearchError("stopped");
      if (timeout.aborted) throw new SearchError("timeout");
      if (error instanceof SyntaxError) throw new SearchError("bad_answer");
      throw new SearchError("unavailable");
    }
  }

  return {
    name: "brave",
    async search(request) {
      for (let attempt = 1; ; attempt++) {
        if (request.signal?.aborted) throw new SearchError("stopped");
        if (pauseMs > 0) {
          const wait = Math.min(pauseMs, longestWaitMs);
          pauseMs = 0;
          await sleep(wait);
        }
        const answer = await once(request);
        if (Array.isArray(answer)) return answer;
        const wait = Math.max(answer.retryAfterMs, 1000 * 2 ** (attempt - 1));
        if (attempt === maxTries || wait > longestWaitMs) throw answer.error;
        await sleep(wait);
      }
    },
  };
}
