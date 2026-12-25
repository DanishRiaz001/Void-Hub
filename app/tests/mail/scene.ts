import { afterAll, afterEach } from "vitest";
import { createFakeMailbox, type FakeMailbox } from "@/lib/mail";
import { nextSendingTime } from "@/lib/sending-hours";
import { cleanUp, newApproved, newLead, newUser, newWorkspace, one, rows, type Lead } from "../db/helpers";

export const testInbox = "owner@test-inbox.example";
export const minute = 60_000;
export const hour = 60 * minute;
export const day = 24 * hour;

// A Tuesday at 10:00 in New York, at least two days from now.
export const workingTime = (() => {
  let at = new Date(Date.now() + 2 * day);
  while (at.getUTCDay() !== 2) at = new Date(at.getTime() + day);
  return new Date(nextSendingTime(new Date(at.toISOString().slice(0, 10)), "America/New_York").getTime() + hour);
})();

export type Scene = { workspace: string; user: string; product: string; box: FakeMailbox; options: { mailbox: FakeMailbox; now: () => Date } };

const made: string[] = [];

export async function newScene(settings: Record<string, unknown> = {}): Promise<Scene> {
  const { id: user } = await newUser();
  const workspace = await newWorkspace(user, { ...settings, send_mode: "test" });
  made.push(workspace);
  if (settings.send_mode && settings.send_mode !== "test") {
    await rows("update workspaces set is_test = false, send_mode = $2 where id = $1", [workspace, settings.send_mode]);
  }
  const product = await one(
    `insert into products (workspace_id, name, category, description, minimum_order, sample_price, lead_time_days)
     values ($1, 'Test Hoodie', 'clothing', 'Made-up product', 50, 45, 30) returning id`,
    [workspace],
  );
  await rows("insert into price_tiers (product_id, min_quantity, unit_price) values ($1, 50, 20), ($1, 100, 18.5)", [product.id]);
  const box = createFakeMailbox();
  return { workspace, user, product: product.id as string, box, options: { mailbox: box, now: () => workingTime } };
}

export async function lead(scene: Scene, country = "US"): Promise<Lead> {
  const made = await newLead(scene.workspace, country);
  await rows("update companies set what_they_sell = 'Heavy cotton hoodies for skaters', offer_product_id = $2 where id = $1", [made.company, scene.product]);
  return made;
}

export async function approved(scene: Scene, contact: string): Promise<string> {
  return newApproved(scene.workspace, contact, scene.user, { product_id: scene.product });
}

export const message = (id: string) => one("select * from messages where id = $1", [id]);
export const company = (id: string) => one("select * from companies where id = $1", [id]);
export const blocked = (workspace: string) => rows("select email, reason from suppressions where workspace_id = $1 order by email", [workspace]);
export const makeDue = (id: string) => rows("update messages set send_after = now() - interval '1 minute' where id = $1", [id]);

afterEach(async () => {
  await rows("delete from workspaces where id = any($1::uuid[])", [made.splice(0)]);
});
afterAll(cleanUp);
