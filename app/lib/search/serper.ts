import { z } from "zod";
import { SearchError, type SearchProvider, type SearchRequest, type SearchResult } from "./provider";

const endpoint = "https://google.serper.dev/search";
const timeoutMs = 10_000;
const maxTries = 3;

const answerShape = z.object({
  organic: z.array(z.object({ title: z.string(), link: z.string(), snippet: z.string().nullish() })).nullish(),
});
const errorShape = z.object({ message: z.string() });

export type SerperOptions = {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

async function failure(response: Response): Promise<SearchError> {
  const body = errorShape.safeParse(await response.json().catch(() => null));
  if (body.success && /credit/i.test(body.data.message)) return new SearchError("quota_used");
  if (response.status === 401 || response.status === 403) return new SearchError("bad_key");
  if (response.status === 429) return new SearchError("rate_limited");
  if (response.status >= 500) return new SearchError("unavailable");
  return new SearchError("bad_request");
}

export function createSerperSearch(options: SerperOptions = {}): SearchProvider {
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) throw new SearchError("missing_key");
  const send = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));

  async function once(request: SearchRequest): Promise<SearchResult[]> {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    try {
      const response = await send(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": key! },
        body: JSON.stringify({ q: request.phrase, gl: request.country.toLowerCase(), hl: "en", ...(request.freshness && { tbs: `qdr:${request.freshness[0]}` }) }),
        // A followed redirect would hand the key to another server.
        redirect: "error",
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw await failure(response);
      const answer = answerShape.safeParse(await response.json());
      if (!answer.success) throw new SearchError("bad_answer");
      return (answer.data.organic ?? []).map(({ title, link, snippet }) => ({ title, url: link, description: snippet ?? "" }));
    } catch (error) {
      if (error instanceof SearchError) throw error;
      if (request.signal?.aborted) throw new SearchError("stopped");
      if (timeout.aborted) throw new SearchError("timeout");
      if (error instanceof SyntaxError) throw new SearchError("bad_answer");
      throw new SearchError("unavailable");
    }
  }

  return {
    name: "serper",
    async search(request) {
      for (let attempt = 1; ; attempt++) {
        if (request.signal?.aborted) throw new SearchError("stopped");
        try {
          return await once(request);
        } catch (error) {
          if (!(error instanceof SearchError) || error.code !== "rate_limited" || attempt === maxTries) throw error;
          await sleep(1000 * 2 ** (attempt - 1));
        }
      }
    },
  };
}
