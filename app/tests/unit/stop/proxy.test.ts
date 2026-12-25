// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { proxy } from "@/proxy";

const signedIn = vi.hoisted(() => ({ claims: null as object | null }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: { claims: signedIn.claims } }) } }),
}));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "not-a-key");
  signedIn.claims = null;
});

const open = async (path: string, method = "GET") => {
  const response = await proxy(new NextRequest(`http://localhost:3100${path}`, { method }));
  return response.headers.get("location") ?? "passes";
};

const stopLinks: [string, string][] = [
  ["/stop/v1.m.abc", "GET"],
  ["/stop/v1.m.abc", "HEAD"],
  ["/stop/v1.m.abc?failed=1", "GET"],
  ["/api/stop/v1.m.abc", "POST"],
  ["/api/stop/v1.m.abc?from=page", "POST"],
];

test.each(stopLinks)("%s with %s passes signed out and signed in", async (path, method) => {
  expect(await open(path, method)).toBe("passes");
  signedIn.claims = { sub: "someone" };
  expect(await open(path, method)).toBe("passes");
});

test("the stop link is never stored, listed or passed on", async () => {
  const { headers } = await proxy(new NextRequest("http://localhost:3100/stop/abc"));
  expect(headers.get("referrer-policy")).toBe("no-referrer");
  expect(headers.get("x-robots-tag")).toBe("noindex, nofollow");
  expect(headers.get("cache-control")).toContain("no-store");
});

test.each([
  ["/stop", "GET"], ["/stop/", "GET"], ["/stop/a/b", "GET"], ["/stop/a/", "GET"], ["/stop/a", "POST"], ["/stop/a", "PUT"],
  ["/stops/a", "GET"], ["/xstop/a", "GET"], ["/leads/stop/a", "GET"], ["/Stop/a", "GET"], ["/stop/../leads", "GET"],
  ["/api/stop", "POST"], ["/api/stop/", "POST"], ["/api/stop/a/b", "POST"], ["/api/stopped/a", "POST"], ["/api", "GET"],
  ["/api/other/a", "POST"], ["/leads?next=/stop/a", "GET"], ["/leads/import", "GET"], ["/leads/import/export", "GET"],
  ["/leads/import/save", "POST"],
])("%s with %s still needs a sign-in", async (path, method) => {
  expect(await open(path, method)).toBe("http://localhost:3100/sign-in");
});
