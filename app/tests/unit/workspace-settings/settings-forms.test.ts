import { afterEach, describe, expect, test, vi } from "vitest";
import { blockForm, limitForm, modeForm, readForm, searchPattern, senderForm } from "@/lib/workspace-settings/forms";
import { liveProblems } from "@/lib/workspace-settings/live";
import { hasTestInbox, listServices, mailboxIsConnected, stopLinkIsReady } from "@/lib/workspace-settings/services";

vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

describe("sender", () => {
  const good = { sender_name: " Made-up Sender ", postal_address: "1 Sample Street\r\nTestville" };
  test("real values are trimmed and kept", () => {
    expect(readForm(senderForm, form(good))).toEqual({
      ok: true, data: { sender_name: "Made-up Sender", postal_address: "1 Sample Street\nTestville" },
    });
  });
  test.each([
    ["sender_name", ""], ["sender_name", "[YOUR NAME]"], ["sender_name", "{name}"], ["sender_name", "A\nBcc: b"], ["sender_name", "x".repeat(81)],
    ["postal_address", "   "], ["postal_address", "[YOUR POSTAL ADDRESS]"], ["postal_address", "Lahore"], ["postal_address", "<address goes here>"],
  ])("%s refuses %j", (field, value) => {
    const read = readForm(senderForm, form({ ...good, [field]: value }));
    expect(read).toMatchObject({ ok: false, state: { errors: { [field]: expect.any(String) } } });
  });
});

test.each(["0", "51", "-1", "1.5", "ten", "", "1e1", "100"])("a daily limit of %j is refused", (daily_cap) => {
  expect(readForm(limitForm, form({ daily_cap })).ok).toBe(false);
});
test.each([["1", 1], ["10", 10], [" 50 ", 50]])("a daily limit of %j is saved", (daily_cap, saved) => {
  expect(readForm(limitForm, form({ daily_cap }))).toEqual({ ok: true, data: { daily_cap: saved } });
});

test.each(["live", "Live", "LIVE ", " LIVE", "LIVE.", "", undefined])("live is refused with the word %j", (word) => {
  expect(modeForm.safeParse({ mode: "live", word }).success).toBe(false);
});
test("live needs exactly LIVE, and an unknown mode is refused", () => {
  expect(modeForm.safeParse({ mode: "live", word: "LIVE" }).success).toBe(true);
  expect(modeForm.safeParse({ mode: "LIVE", word: "LIVE" }).success).toBe(false);
});

test("a blocked email is cleaned, and half an email is refused", () => {
  expect(blockForm.parse({ email: "  Buyer@Shop.Example " })).toEqual({ email: "buyer@shop.example" });
  for (const email of ["shop.example", "@shop.example", "a@b", "a b@shop.example"]) expect(blockForm.safeParse({ email }).success).toBe(false);
});
test("search signs are searched as written", () => {
  expect(searchPattern("a_b%c\\*")).toBe("%a\\_b\\%c\\\\%");
});

describe("live and services", () => {
  const workspace = { is_test: false, sender_name: "Made-up Sender", postal_address: "1 Sample Street" };
  const ready = { mailbox: true, stopLink: true, practice: false };
  test("live needs a real workspace, a sender, the mailbox and the stop link", () => {
    expect(liveProblems(workspace, ready)).toEqual([]);
    expect(liveProblems({ ...workspace, is_test: true }, ready)).toHaveLength(1);
    expect(liveProblems({ ...workspace, sender_name: null }, ready)).toEqual(["Add the sender name."]);
    expect(liveProblems({ ...workspace, postal_address: "[ADDRESS]" }, ready)).toEqual(["Add the postal address."]);
    expect(liveProblems(workspace, { ...ready, mailbox: false })).toEqual(["The mailbox is not connected."]);
    expect(liveProblems(workspace, { ...ready, stopLink: false })).toEqual(["The stop link is not set up."]);
    expect(liveProblems(workspace, { ...ready, practice: true })).toEqual(["Practice services are on."]);
  });

  test("a service counts as connected only when every value is there, and no value is returned", () => {
    const names = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "TEST_INBOX", "SERPER_API_KEY", "BRAVE_API_KEY", "ANTHROPIC_API_KEY", "AI_MODEL_SMALL", "AI_MODEL_WRITING", "STOP_LINK_SECRET", "USE_FAKES", "SITE_URL", "VERCEL_PROJECT_PRODUCTION_URL"];
    for (const name of names) vi.stubEnv(name, "");
    expect(listServices().some(({ connected }) => connected)).toBe(false);
    vi.stubEnv("GOOGLE_CLIENT_ID", "made-up-1");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "made-up-2");
    expect(mailboxIsConnected()).toBe(false);
    vi.stubEnv("GOOGLE_REFRESH_TOKEN", "made-up-3");
    vi.stubEnv("STOP_LINK_SECRET", "too short");
    expect([mailboxIsConnected(), hasTestInbox(), stopLinkIsReady()]).toEqual([true, false, false]);
    expect(JSON.stringify(listServices())).not.toContain("made-up");
    vi.stubEnv("STOP_LINK_SECRET", "x".repeat(32));
    expect(stopLinkIsReady()).toBe(false);
    vi.stubEnv("SITE_URL", "http://hub.example");
    expect(stopLinkIsReady()).toBe(false);
    vi.stubEnv("SITE_URL", "https://hub.example");
    expect(stopLinkIsReady()).toBe(true);
    vi.stubEnv("TEST_INBOX", "not an address");
    expect(hasTestInbox()).toBe(false);
    vi.stubEnv("TEST_INBOX", "inbox@test.example");
    expect(hasTestInbox()).toBe(true);
    const connected = () => listServices().filter((service) => service.connected).map(({ name }) => name);
    vi.stubEnv("AI_MODEL_SMALL", "made-up-4");
    vi.stubEnv("AI_MODEL_WRITING", "made-up-5");
    expect(connected()).toEqual(["Mailbox", "Test inbox"]);
    vi.stubEnv("SERPER_API_KEY", "made-up-6");
    expect(connected()).toEqual(["Mailbox", "Test inbox", "Web search"]);
    vi.stubEnv("ANTHROPIC_API_KEY", "made-up-7");
    expect(connected()).toEqual(["Mailbox", "Test inbox", "Web search", "Claude AI (optional)"]);
    expect(listServices().filter(({ optional }) => optional).map(({ name }) => name)).toEqual(["Claude AI (optional)"]);
    vi.stubEnv("USE_FAKES", "true");
    expect(mailboxIsConnected()).toBe(false);
  });
});
