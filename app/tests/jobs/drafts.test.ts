import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import { cleanUp, newUser, newWorkspace, one, rows, server } from "../db/helpers";
import { enqueueDue, work } from "@/lib/jobs";
import { jobHandlers } from "@/lib/jobs/register";

let user: string;
let workspace: string;
let product: string;

type Extra = Partial<{ country: string | null; score: number; status: string; finding: boolean; email: string | null; permission: boolean; product: string }>;
const details = [
  "heavyweight fleece hoodies", "loose fit tracksuits", "printed cotton hoodies", "soft everyday hoodies", "graphic streetwear shirts",
  "embroidered varsity jackets", "washed vintage sweatshirts", "organic cotton hoodies", "relaxed skate clothing", "bold colour tracksuits",
];
async function lead(extra: Extra = {}, detail = details[0]) {
  const domain = `${randomUUID()}.example`;
  const company = await one(
    `insert into companies (workspace_id, name, domain, country, status, fit_score, what_they_sell, offer_product_id, is_finding)
     values ($1, 'Made-up Brand', $2, $3, $4, $5, $6, $7, $8) returning id`,
    [workspace, domain, extra.country === undefined ? "US" : extra.country, extra.status ?? "new", extra.score ?? 9,
      `They sell ${detail} under their own name.`, extra.product ?? product, extra.finding ?? false],
  );
  const contact = await one(
    "insert into contacts (workspace_id, company_id, full_name, email, source_url, permission_ok) values ($1, $2, 'Dana Sample', $3, 'https://x.example', $4) returning id",
    [workspace, company.id, extra.email === undefined ? `buyer@${domain}` : extra.email, extra.permission ?? false],
  );
  return { company: company.id as string, contact: contact.id as string, email: `buyer@${domain}`, detail };
}
async function write() {
  await rows("select enqueue_drafts($1)", [workspace]);
  return work(server, { handlers: jobHandlers, workspaceId: workspace, types: ["write_draft"] });
}
const messages = () =>
  rows("select m.*, c.company_id from messages m join contacts c on c.id = m.contact_id where m.workspace_id = $1", [workspace]);

beforeEach(async () => {
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
  product = (await one("insert into products (workspace_id, name, category) values ($1, 'Heavyweight hoodie', 'clothing') returning id", [workspace])).id as string;
});
afterAll(cleanUp);

test("10 drafts have 50 to 110 words, one true detail and a placeholder for the missing price", async () => {
  const leads = [];
  for (const detail of details) leads.push(await lead({}, detail));
  expect(await write()).toMatchObject({ done: 10, failed: 0, retried: 0 });
  const written = await messages();
  expect(written).toHaveLength(10);
  for (const { company, detail } of leads) {
    const message = written.find(({ company_id }) => company_id === company)!;
    const body = message.body as string;
    const words = body.trim().split(/\s+/).length;
    expect(words).toBeGreaterThanOrEqual(50);
    expect(words).toBeLessThanOrEqual(110);
    expect(body).toContain(detail);
    expect(body).toContain("[YOUR PRICE]");
    expect(body).not.toMatch(/\d/);
    expect(message).toMatchObject({ status: "draft", step: 1, kind: "outreach", approved_by: null, product_id: product });
  }
  expect((await write()).done).toBe(0);
  expect(await messages()).toHaveLength(10);
});

test("a saved price is used instead of the placeholder", async () => {
  await rows("insert into price_tiers values ($1, 50, 18)", [product]);
  await lead();
  await write();
  const [{ body }] = await messages();
  expect(body).toContain("USD 18 per piece for 50 pieces");
  expect(body).not.toContain("[");
});

test("nobody gets a draft who must not get one", async () => {
  await lead({ status: "contacted" });
  await lead({ status: "replied" });
  await lead({ country: "DE" });
  await lead({ country: "DE", permission: true });
  await lead({ country: "AT", permission: true });
  await lead({ country: "CA" });
  await lead({ country: null });
  await lead({ email: null });
  await lead({ score: 6 });
  await lead({ finding: true });
  const suit = await one("insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Suit', 'motorbike', true) returning id", [workspace]);
  await lead({ product: suit.id as string });
  const blocked = await lead();
  await rows("insert into suppressions (workspace_id, email) values ($1, $2)", [workspace, blocked.email]);
  const written = await lead();
  await rows("insert into messages (workspace_id, contact_id, subject, body, status) values ($1, $2, 'Hi', 'Old', 'cancelled')", [workspace, written.contact]);

  await write();
  // Also when a job was planned before the rule began to apply.
  await rows(
    `insert into jobs (workspace_id, type, payload, dedupe_key)
     select $1, 'write_draft', jsonb_build_object('company_id', id), 'forced:' || id from companies where workspace_id = $1`, [workspace]);
  expect((await work(server, { handlers: jobHandlers, workspaceId: workspace })).done).toBe(13);
  expect((await messages()).map(({ body }) => body)).toEqual(["Old"]);
});

test("a country that waits gets a draft after permission is given, planned by the worker", async () => {
  const { contact } = await lead({ country: "CA" });
  await write();
  expect(await messages()).toHaveLength(0);
  await rows("update contacts set permission_ok = true where id = $1", [contact]);
  await enqueueDue(server, { write_draft: jobHandlers.write_draft }, { workspaceId: workspace });
  await work(server, { handlers: jobHandlers, workspaceId: workspace, types: ["write_draft"] });
  expect(await messages()).toHaveLength(1);
});

test("a person's edits are never overwritten", async () => {
  const { company } = await lead();
  await write();
  await rows("update messages set body = 'My own words' where workspace_id = $1", [workspace]);
  await rows("update jobs set status = 'waiting' where workspace_id = $1", [workspace]);
  await work(server, { handlers: jobHandlers, workspaceId: workspace, types: ["write_draft"] });
  expect((await messages()).map(({ body, company_id }) => [body, company_id])).toEqual([["My own words", company]]);
});
