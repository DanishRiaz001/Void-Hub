import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  asUser, claim, cleanUp, newApproved, newLead, newReply, newUser, newWorkspace, one, rows, server, visitor, type Lead, type Row,
} from "./helpers";

let owner: SupabaseClient;
let other: SupabaseClient;
let ownerId = "";
let otherId = "";
let workspace = "";
let otherWorkspace = "";
let lead: Lead;
let product = "";
let search = "";

const png = Buffer.from("89504e470d0a1a0a", "hex");
const buckets = ["product-photos", "certificates"];

beforeAll(async () => {
  const [first, second] = [await newUser(), await newUser()];
  [ownerId, otherId] = [first.id, second.id];
  [owner, other] = [await first.client(), await second.client()];
  workspace = await newWorkspace(ownerId);
  otherWorkspace = await newWorkspace(otherId);
  lead = await newLead(workspace);
  product = (await one("insert into products (workspace_id, name, category) values ($1, 'Hoodie', 'clothing') returning id", [workspace])).id as string;
  await rows("insert into price_tiers (product_id, min_quantity, unit_price) values ($1, 50, 18)", [product]);
  search = (await one("insert into searches (workspace_id, buyer_type, country, query) values ($1, 'brand', 'US', 'hoodies') returning id", [workspace])).id as string;
  await rows(
    "insert into social_profiles (workspace_id, search_id, network, profile_url, handle, name) values ($1, $2, 'instagram', 'https://www.instagram.com/seeded', 'seeded', 'Seeded')",
    [workspace, search],
  );
  await rows("insert into scout_settings (workspace_id) values ($1)", [workspace]);
  await rows("insert into scout_days (workspace_id, day, used) values ($1, current_date, 1)", [workspace]);
  await rows("insert into scout_finds (workspace_id, company_id, source, first_seen, reason) values ($1, $2, 'web_search', now(), 'Seeded')", [workspace, lead.company]);
  await rows("insert into suppressions (workspace_id, email) values ($1, 'stopped@stopped.example')", [workspace]);
  await newApproved(workspace, lead.contact, ownerId);
  await newReply(workspace, (await newLead(workspace)).contact, "question");
  await rows("insert into orders (workspace_id, company_id, quantity) values ($1, $2, 10)", [workspace, lead.company]);
  await rows("insert into jobs (workspace_id, type, dedupe_key) values ($1, 'run_search', 'one')", [workspace]);
  await rows("insert into activity (workspace_id, action) values ($1, 'added')", [workspace]);
  for (const bucket of buckets) {
    const { error } = await server.storage.from(bucket).upload(`${workspace}/file.png`, png, { contentType: "image/png" });
    if (error) throw error;
  }
});
afterAll(async () => {
  for (const bucket of buckets) {
    for (const folder of [workspace, otherWorkspace]) {
      const { data } = await server.storage.from(bucket).list(folder);
      if (data?.length) await server.storage.from(bucket).remove(data.map((file) => `${folder}/${file.name}`));
    }
  }
  await cleanUp();
});

type Table = { key: string; change: Row; add: () => Row; ownerMay: string };
const all = "select insert update delete";
const tables: Record<string, Table> = {
  workspaces: { key: "id", change: { name: "Changed" }, add: () => ({ name: "New" }), ownerMay: "select update" },
  members: { key: "workspace_id", change: { user_id: "$other" }, add: () => ({ workspace_id: workspace, user_id: otherId }), ownerMay: "select" },
  products: { key: "workspace_id", change: { name: "Changed" }, add: () => ({ workspace_id: workspace, name: "New", category: "clothing" }), ownerMay: all },
  price_tiers: { key: "product_id", change: { unit_price: 1 }, add: () => ({ product_id: product, min_quantity: 999, unit_price: 1 }), ownerMay: all },
  searches: { key: "workspace_id", change: { query: "Changed" }, add: () => ({ workspace_id: workspace, buyer_type: "brand", country: "US", query: "new" }), ownerMay: all },
  companies: { key: "workspace_id", change: { notes: "Changed" }, add: () => ({ workspace_id: workspace, name: "New", domain: "new-company.example" }), ownerMay: all },
  contacts: { key: "workspace_id", change: { phone: "000" }, add: () => ({ workspace_id: workspace, company_id: lead.company, source_url: "https://new.example" }), ownerMay: all },
  suppressions: { key: "workspace_id", change: { reason: "Changed" }, add: () => ({ workspace_id: workspace, email: "new@new.example" }), ownerMay: "select insert" },
  messages: { key: "workspace_id", change: { error: "Changed" }, add: () => ({ workspace_id: workspace, contact_id: lead.contact, step: 3, subject: "New", body: "New" }), ownerMay: "select insert update" },
  replies: { key: "workspace_id", change: { body: "Changed" }, add: () => ({ workspace_id: workspace, contact_id: lead.contact, provider_id: "new", body: "New", label: "auto_reply" }), ownerMay: all },
  orders: { key: "workspace_id", change: { quantity: 11 }, add: () => ({ workspace_id: workspace, company_id: lead.company, quantity: 1 }), ownerMay: all },
  jobs: { key: "workspace_id", change: { status: "failed" }, add: () => ({ workspace_id: workspace, type: "run_search", dedupe_key: "new" }), ownerMay: "select" },
  activity: { key: "workspace_id", change: { action: "Changed" }, add: () => ({ workspace_id: workspace, action: "new" }), ownerMay: "select" },
  social_profiles: {
    key: "workspace_id", change: { name: "Changed" },
    add: () => ({ workspace_id: workspace, search_id: search, network: "facebook", profile_url: "https://www.facebook.com/new", handle: "new", name: "New" }),
    ownerMay: "select",
  },
  // One row per workspace, so adding one means adding or replacing it.
  scout_settings: { key: "workspace_id", change: { daily_searches: 30 }, add: () => ({ workspace_id: workspace, is_on: false, daily_searches: 25 }), ownerMay: "select insert update" },
  scout_days: { key: "workspace_id", change: { used: 99 }, add: () => ({ workspace_id: workspace, day: "2000-01-01", used: 1 }), ownerMay: "select" },
  scout_finds: {
    key: "workspace_id", change: { reason: "Changed" },
    add: () => ({ workspace_id: workspace, company_id: lead.company, source: "web_search", first_seen: new Date().toISOString(), reason: "New" }),
    ownerMay: "select",
  },
};
const names = Object.keys(tables);
const keyOf = (table: string) => (table === "price_tiers" ? product : workspace);
const changeOf = (table: string) => (table === "members" ? { user_id: otherId } : tables[table].change);
const snapshot = (table: string) =>
  rows(`select to_jsonb(t) as row from ${table} t where ${tables[table].key} = $1 order by to_jsonb(t)::text`, [keyOf(table)]);

const attempt = async (client: SupabaseClient, table: string, action: string) => {
  const { key, add } = tables[table];
  if (action === "select") return client.from(table).select("*").eq(key, keyOf(table));
  if (action === "insert" && table === "scout_settings") return client.from(table).upsert(add(), { onConflict: "workspace_id" });
  if (action === "insert") return client.from(table).insert(add());
  if (action === "update") return client.from(table).update(changeOf(table)).eq(key, keyOf(table)).select();
  return client.from(table).delete().eq(key, keyOf(table)).select();
};

describe("13. another workspace", () => {
  test("13. this list covers every table, and every table has row security on", async () => {
    const found = await rows(
      "select c.relname as name, c.relrowsecurity as secured from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f') order by 1",
    );
    expect(found).toEqual([...names, "country_rules", "send_log"].sort().map((name) => ({ name, secured: true })));
  });

  test.each(names.flatMap((table) => all.split(" ").map((action) => [action, table])))(
    "13. a signed-in user of another workspace cannot %s %s here",
    async (action, table) => {
      const before = await snapshot(table);
      expect(before.length).toBeGreaterThan(0);
      const { data, error } = await attempt(other, table, action);
      expect(await snapshot(table)).toEqual(before);
      if (action === "insert") expect(error?.code).toBe("42501");
      else if (error) expect(error.code).toBe("42501");
      else expect(data).toEqual([]);
    },
  );

  test("13. reading a table with no filter shows only the reader's own workspace", async () => {
    for (const table of names) {
      const { data, error } = await other.from(table).select("*");
      expect(error, table).toBeNull();
      const seen = (data as Row[]).map((row) => row[tables[table].key]);
      expect(seen.every((key) => key === otherWorkspace), table).toBe(true);
    }
  });

  test("13. a user cannot move their own row into this workspace", async () => {
    const own = await newLead(otherWorkspace);
    const { error } = await other.from("companies").update({ workspace_id: workspace }).eq("id", own.company);
    expect(error?.code).toBe("42501");
  });

  test("13. nobody signed in can change the country rules", async () => {
    const before = await rows("select * from country_rules order by country");
    const results = [
      await other.from("country_rules").insert({ country: "ZZ", rule: "allowed" }),
      await other.from("country_rules").update({ rule: "allowed" }).eq("country", "DE"),
      await other.from("country_rules").delete().eq("country", "DE"),
    ];
    expect(results.map((result) => result.error?.code)).toEqual(["42501", "42501", "42501"]);
    expect(await rows("select * from country_rules order by country")).toEqual(before);
    expect((await other.from("country_rules").select("*")).data).toHaveLength(before.length);
  });

  test("13. the owner is not locked out: they can do exactly what each table allows", async () => {
    for (const table of names) {
      for (const action of ["select", "insert", "update"]) {
        const { data, error } = await attempt(owner, table, action);
        if (!tables[table].ownerMay.includes(action)) expect(error?.code, `${action} ${table}`).toBe("42501");
        else {
          expect(error, `${action} ${table}`).toBeNull();
          if (action !== "insert") expect((data as Row[]).length, `${action} ${table}`).toBeGreaterThan(0);
        }
      }
    }
    for (const table of ["orders", "replies", "contacts", "companies", "price_tiers", "products", "searches"]) {
      expect((await attempt(owner, table, "delete")).error, `delete ${table}`).toBeNull();
      expect(await snapshot(table), table).toEqual([]);
    }
    expect(await snapshot("messages"), "messages go with their contact").toEqual([]);
    for (const table of ["workspaces", "members", "jobs", "activity"]) {
      expect((await attempt(owner, table, "delete")).error?.code, `delete ${table}`).toBe("42501");
    }
  });

  test("13. the owner may change only the scout's switch and allowance, not what it remembers", async () => {
    const before = await snapshot("scout_settings");
    for (const change of [{ last_result: { done: true } }, { word_turn: 9 }, { last_run_at: new Date().toISOString() }, { daily_searches: 101 }]) {
      const { error } = await owner.from("scout_settings").update(change).eq("workspace_id", workspace);
      expect(error?.code, JSON.stringify(change)).toMatch(/^(42501|23514)$/);
    }
    expect(await snapshot("scout_settings")).toEqual(before);
  });

  test("13. a visitor who is not signed in can read and change nothing", async () => {
    const client = visitor();
    for (const table of [...names, "country_rules", "send_log"]) {
      const results = [
        await client.from(table).select("*"),
        await client.from(table).insert({}),
        await client.from(table).update({ created_at: null }).not("ctid", "is", null),
        await client.from(table).delete().not("ctid", "is", null),
      ];
      expect(results.every((result) => result.error !== null), table).toBe(true);
    }
    expect(
      await rows(`select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
        and (case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage, select, update')
             else has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger') end)`),
    ).toEqual([]);
    expect(
      await rows("select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')"),
    ).toEqual([]);
  });

  test.each(buckets)("13. files in %s are private to the workspace", async (bucket) => {
    const path = `${workspace}/file.png`;
    const theirs = other.storage.from(bucket);
    expect((await one("select public from storage.buckets where id = $1", [bucket])).public).toBe(false);
    expect((await theirs.download(path)).error).not.toBeNull();
    expect((await theirs.createSignedUrl(path, 60)).error).not.toBeNull();
    expect((await theirs.list(workspace)).data).toEqual([]);
    expect((await theirs.upload(`${workspace}/new.png`, png, { contentType: "image/png" })).error).not.toBeNull();
    expect((await theirs.upload(path, png, { contentType: "image/png", upsert: true })).error).not.toBeNull();
    expect((await theirs.upload("new.png", png, { contentType: "image/png" })).error).not.toBeNull();
    await theirs.remove([path]);
    expect((await theirs.upload(`${otherWorkspace}/own.png`, png, { contentType: "image/png" })).error).toBeNull();
    expect((await theirs.move(`${otherWorkspace}/own.png`, `${workspace}/moved.png`)).error).not.toBeNull();
    expect((await fetch(theirs.getPublicUrl(path).data.publicUrl)).ok).toBe(false);
    expect((await visitor().storage.from(bucket).download(path)).error).not.toBeNull();

    const own = owner.storage.from(bucket);
    expect((await own.list(workspace)).data?.map((file) => file.name)).toEqual(["file.png"]);
    expect((await own.download(path)).error).toBeNull();
    expect((await own.upload(path, png, { contentType: "image/png", upsert: true })).error).toBeNull();
    expect((await own.remove([path])).data).toHaveLength(1);
  });
});

describe("14. claim_next_message is for the server only", () => {
  test("14. a signed-in user cannot call it, not even for their own workspace", async () => {
    const message = await newApproved(otherWorkspace, (await newLead(otherWorkspace)).contact, otherId);
    const { data, error } = await other.rpc("claim_next_message", { p_workspace: otherWorkspace });
    expect([data, error?.code]).toEqual([null, "42501"]);
    await expect(asUser(otherId, (client) => client.query("select * from claim_next_message($1)", [otherWorkspace]))).rejects.toThrow(
      "permission denied for function claim_next_message",
    );
    expect(await claim(otherWorkspace)).toMatchObject([{ id: message }]);
  });

  test("14. a visitor who is not signed in cannot call it", async () => {
    const { data, error } = await visitor().rpc("claim_next_message", { p_workspace: otherWorkspace });
    expect([data, error?.code]).toEqual([null, "42501"]);
  });
});
