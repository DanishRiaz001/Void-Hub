// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import * as route from "@/app/api/stop/[token]/route";

const stop = vi.hoisted(() => vi.fn());
vi.mock("@/lib/stop", () => ({ stop }));

const press = (query = "") =>
  route.POST(new Request(`http://localhost/api/stop/abc${query}`, { method: "POST" }), { params: Promise.resolve({ token: "abc" }) });

beforeEach(() => {
  stop.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("only POST exists", () => expect(Object.keys(route)).toEqual(["POST"]));

test.each([["stopped", 200], ["gone", 200], ["refused", 400]])("%s answers a mail program with %i", async (state, status) => {
  stop.mockResolvedValue(state);
  const response = await press();
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(stop).toHaveBeenCalledWith("abc");
});

test("a failure is never reported as done", async () => {
  stop.mockRejectedValue(new Error("database is away"));
  const direct = await press();
  expect(direct.status).toBe(500);
  expect(await direct.text()).not.toContain("database");
  const fromPage = await press("?from=page");
  expect(fromPage.status).toBe(303);
  expect(fromPage.headers.get("location")).toBe("/stop/abc?failed=1");
});

test("the button goes back to the page", async () => {
  stop.mockResolvedValue("stopped");
  expect((await press("?from=page")).headers.get("location")).toBe("/stop/abc");
});
