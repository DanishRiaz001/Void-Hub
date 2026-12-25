import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { missingSettings, requiredSettings, setting } from "@/lib/settings";

beforeEach(() => requiredSettings.forEach((name) => vi.stubEnv(name, "filled".repeat(8))));
afterEach(() => vi.unstubAllEnvs());

test("nothing is missing when every setting is filled in", () => {
  expect(missingSettings()).toEqual([]);
});

test.each(requiredSettings)("%s is reported when it is empty, and has no default", (name) => {
  vi.stubEnv(name, " ");
  expect(missingSettings()).toEqual([name]);
  expect(() => setting(name)).toThrow(name);
});
