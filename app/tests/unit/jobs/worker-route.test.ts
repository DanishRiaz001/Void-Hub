// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/worker/route";
import { proxy } from "@/proxy";

const calls = vi.hoisted(() => ({ plan: vi.fn(), work: vi.fn(), later: [] as (() => Promise<void>)[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async (load) => ({ ...(await load<object>()), after: (task: () => Promise<void>) => void calls.later.push(task) }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/jobs/register", () => ({ jobHandlers: {}, connectedHandlers: () => ({}) }));
vi.mock("@/lib/jobs", () => ({ enqueueDue: calls.plan, work: calls.work }));

const secret = "s".repeat(40);
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", secret);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "not-a-key");
  calls.plan.mockReset().mockResolvedValue({ added: 3, notConnected: ["remind_orders"] });
  calls.work.mockReset().mockResolvedValue({ failed: 0 });
  calls.later.length = 0;
});
const call = (authorization?: string) =>
  POST(new Request("http://localhost/api/worker", { method: "POST", headers: authorization ? { authorization } : {} }));

test.each([undefined, "", "Bearer", "Bearer ", `Bearer ${"x".repeat(40)}`, secret, `Bearer ${secret}x`, `Basic ${secret}`])(
  "a call with %j is refused and starts nothing",
  async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(calls.plan).not.toHaveBeenCalled();
    expect(calls.later).toHaveLength(0);
  },
);

test.each(["", "short-secret"])("a missing or short secret (%j) refuses everybody", async (value) => {
  vi.stubEnv("CRON_SECRET", value);
  expect((await call(`Bearer ${value}`)).status).toBe(401);
  expect(calls.plan).not.toHaveBeenCalled();
});

test("the right secret plans the work, answers at once and names what is not connected", async () => {
  const response = await call(`Bearer ${secret}`);
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({ started: true, added: 3, notConnected: ["remind_orders"] });
  expect(calls.work).not.toHaveBeenCalled();
  await calls.later[0]();
  expect(calls.work).toHaveBeenCalledOnce();
});

const open = async (path: string) =>
  (await proxy(new NextRequest(`http://localhost:3100${path}`, { method: "POST" }))).headers.get("location") ?? "passes";

test("only the exact worker address skips the sign-in", async () => {
  expect(await open("/api/worker")).toBe("passes");
  for (const path of ["/api/worker/", "/api/worker/x", "/api/workers", "/api/Worker", "/worker", "/x/api/worker", "/api", "/leads?next=/api/worker"]) {
    expect(await open(path), path).toBe("http://localhost:3100/sign-in");
  }
});
