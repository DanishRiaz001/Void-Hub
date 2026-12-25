// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SearchError } from "@/lib/search";
import { createBraveSearch } from "@/lib/search/brave";

const key = "secret-test-key";
const request = { phrase: 'streetwear "wholesale inquiries" USA', country: "US" };
const page = { web: { results: [{ title: "One", url: "https://one.example/", description: "Hoodies", extra: 1 }] } };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const problem = (code: string, status: number, headers = {}) => json({ type: "ErrorResponse", error: { code } }, status, headers);

function setup(...answers: (Response | Error)[]) {
  const send = vi.fn<typeof fetch>(async () => {
    const answer = answers.shift();
    if (!answer) throw new Error("No more answers");
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const waits: number[] = [];
  const provider = createBraveSearch({ fetch: send, sleep: async (ms) => void waits.push(ms) });
  return { provider, send, waits };
}

beforeEach(() => vi.stubEnv("BRAVE_API_KEY", key));
afterEach(() => vi.unstubAllEnvs());

test("sends the request in Brave's documented form", async () => {
  const { provider, send } = setup(json(page));
  expect(await provider.search(request)).toEqual([{ title: "One", url: "https://one.example/", description: "Hoodies" }]);
  const [address, options] = send.mock.calls[0];
  const url = new URL(String(address));
  expect(url.origin + url.pathname).toBe("https://api.search.brave.com/res/v1/web/search");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: request.phrase,
    country: "US",
    search_lang: "en",
    count: "20",
    result_filter: "web",
    text_decorations: "false",
  });
  expect(new Headers(options?.headers).get("x-subscription-token")).toBe(key);
  expect(url.href).not.toContain(key);
  expect(options?.redirect).toBe("error");
});

test("can ask for new pages only", async () => {
  const { provider, send } = setup(json(page));
  await provider.search({ ...request, freshness: "week" });
  expect(new URL(String(send.mock.calls[0][0])).searchParams.get("freshness")).toBe("pw");
});

test("asks for all countries when Brave does not know the country", async () => {
  const { provider, send } = setup(json(page));
  await provider.search({ ...request, country: "IE" });
  expect(new URL(String(send.mock.calls[0][0])).searchParams.get("country")).toBe("ALL");
});

test("an answer without web results is an empty list", async () => {
  expect(await setup(json({ type: "search" })).provider.search(request)).toEqual([]);
});

test("waits and tries again when Brave says it is too fast", async () => {
  const { provider, waits } = setup(problem("RATE_LIMITED", 429, { "X-RateLimit-Reset": "2, 1419704" }), json(page));
  expect(await provider.search(request)).toHaveLength(1);
  expect(waits).toEqual([2000]);
});

test("gives up after 3 tries", async () => {
  const busy = () => problem("RATE_LIMITED", 429);
  const { provider, send, waits } = setup(busy(), busy(), busy(), busy());
  await expect(provider.search(request)).rejects.toMatchObject({ code: "rate_limited" });
  expect(send).toHaveBeenCalledTimes(3);
  expect(waits).toEqual([1000, 2000]);
});

test("pauses before the next search when this second is used up", async () => {
  const { provider, waits } = setup(
    json(page, 200, { "X-RateLimit-Remaining": "0, 900", "X-RateLimit-Reset": "1, 1419704" }),
    json(page, 200, { "X-RateLimit-Remaining": "49, 0" }),
    json(page),
  );
  await provider.search(request);
  await provider.search(request);
  await provider.search(request);
  expect(waits).toEqual([1000]);
});

test.each([
  ["QUOTA_LIMITED", 429, "quota_used"],
  ["CREDIT_EXHAUSTED", 402, "quota_used"],
  ["SUBSCRIPTION_TOKEN_INVALID", 422, "bad_key"],
  ["SUBSCRIPTION_NOT_FOUND", 404, "bad_key"],
  ["VALIDATION", 422, "bad_request"],
  ["INTERNAL", 500, "unavailable"],
])("%s is not tried again", async (code, status, expected) => {
  const { provider, send } = setup(problem(code, status), json(page));
  const error = await provider.search(request).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(SearchError);
  expect(error).toMatchObject({ code: expected });
  expect(String(error)).not.toContain(key);
  expect(send).toHaveBeenCalledTimes(1);
});

test("a broken answer and a lost connection give clear errors", async () => {
  await expect(setup(new Response("<html>")).provider.search(request)).rejects.toMatchObject({ code: "bad_answer" });
  await expect(setup(json({ web: { results: [{}] } })).provider.search(request)).rejects.toMatchObject({ code: "bad_answer" });
  await expect(setup(new TypeError("fetch failed")).provider.search(request)).rejects.toMatchObject({ code: "unavailable" });
});

test("stops waiting for a slow answer", async () => {
  const slow: typeof fetch = (_url, options) =>
    new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
  await expect(createBraveSearch({ fetch: slow, timeoutMs: 20 }).search(request)).rejects.toMatchObject({ code: "timeout" });
  const stop = new AbortController();
  const search = createBraveSearch({ fetch: slow }).search({ ...request, signal: stop.signal });
  stop.abort();
  await expect(search).rejects.toMatchObject({ code: "stopped" });
});

test("a missing key is a clear error", () => {
  vi.stubEnv("BRAVE_API_KEY", " ");
  expect(() => createBraveSearch()).toThrow("Web search is not set up yet. Add SERPER_API_KEY or BRAVE_API_KEY to the settings file.");
});
