// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createSerperSearch } from "@/lib/search/serper";

const key = "secret-test-key";
const request = { phrase: 'streetwear "wholesale inquiries" USA', country: "US" };
const page = { organic: [{ title: "One", link: "https://one.example/", snippet: "Hoodies", position: 1 }, { title: "Two", link: "https://two.example/" }] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function setup(...answers: (Response | Error)[]) {
  const send = vi.fn<typeof fetch>(async () => {
    const answer = answers.shift();
    if (!answer || answer instanceof Error) throw answer ?? new Error("No more answers");
    return answer;
  });
  const waits: number[] = [];
  return { provider: createSerperSearch({ fetch: send, sleep: async (ms) => void waits.push(ms) }), send, waits };
}

beforeEach(() => vi.stubEnv("SERPER_API_KEY", key));
afterEach(() => vi.unstubAllEnvs());

test("sends the phrase and country, and keeps the key in the header", async () => {
  const { provider, send } = setup(json(page));
  expect(await provider.search(request)).toEqual([
    { title: "One", url: "https://one.example/", description: "Hoodies" },
    { title: "Two", url: "https://two.example/", description: "" },
  ]);
  const [address, options] = send.mock.calls[0];
  expect(String(address)).toBe("https://google.serper.dev/search");
  expect(JSON.parse(String(options?.body))).toEqual({ q: request.phrase, gl: "us", hl: "en" });
  expect(new Headers(options?.headers).get("x-api-key")).toBe(key);
  expect(options?.redirect).toBe("error");
});

test("can ask for new pages only", async () => {
  const { provider, send } = setup(json(page));
  await provider.search({ ...request, freshness: "week" });
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({ tbs: "qdr:w" });
});

test("an answer without results is an empty list", async () => {
  expect(await setup(json({ searchParameters: {} })).provider.search(request)).toEqual([]);
});

test("waits when it is too fast, and gives up after 3 tries", async () => {
  const busy = () => json({ message: "Too many requests" }, 429);
  const { provider, send, waits } = setup(busy(), busy(), busy(), json(page));
  await expect(provider.search(request)).rejects.toMatchObject({ code: "rate_limited" });
  expect(send).toHaveBeenCalledTimes(3);
  expect(waits).toEqual([1000, 2000]);
});

test.each([
  ["Unauthorized.", 403, "bad_key"],
  ["Not enough credits", 400, "quota_used"],
  ["Missing query parameter", 400, "bad_request"],
  ["Internal error", 500, "unavailable"],
])("%s is not tried again", async (message, status, code) => {
  const { provider, send } = setup(json({ message }, status), json(page));
  const error = await provider.search(request).catch((caught: unknown) => caught);
  expect(error).toMatchObject({ code });
  expect(String(error)).not.toContain(key);
  expect(send).toHaveBeenCalledTimes(1);
});

test("a broken answer, a lost connection, a slow answer and a stop give clear errors", async () => {
  await expect(setup(new Response("<html>")).provider.search(request)).rejects.toMatchObject({ code: "bad_answer" });
  await expect(setup(json({ organic: [{}] })).provider.search(request)).rejects.toMatchObject({ code: "bad_answer" });
  await expect(setup(new TypeError("fetch failed")).provider.search(request)).rejects.toMatchObject({ code: "unavailable" });
  const slow: typeof fetch = (_url, options) =>
    new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(options.signal!.reason)));
  await expect(createSerperSearch({ fetch: slow, timeoutMs: 20 }).search(request)).rejects.toMatchObject({ code: "timeout" });
  await expect(createSerperSearch({ fetch: slow }).search({ ...request, signal: AbortSignal.abort() })).rejects.toMatchObject({ code: "stopped" });
});

test("a missing key is a clear error", () => {
  vi.stubEnv("SERPER_API_KEY", " ");
  expect(() => createSerperSearch()).toThrow("Web search is not set up yet.");
});
