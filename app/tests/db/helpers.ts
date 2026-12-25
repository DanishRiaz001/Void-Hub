import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";

const local = (name: string) => {
  const value = process.env[name] ?? "";
  if (!URL.canParse(value) || new URL(value).hostname !== "127.0.0.1") {
    throw new Error(`${name} must point to this computer. Run: npm run test:db`);
  }
  return value;
};
const apiUrl = local("NEXT_PUBLIC_SUPABASE_URL");
const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const db = new pg.Pool({ connectionString: local("LOCAL_DB_URL"), max: 12 });
export const server = createClient(apiUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!, options);
export const visitor = () => createClient(apiUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, options);

export type Row = Record<string, unknown>;
export const rows = async (sql: string, values: unknown[] = []): Promise<Row[]> => (await db.query(sql, values)).rows;
export const one = async (sql: string, values: unknown[] = []): Promise<Row> => (await rows(sql, values))[0];

const users: string[] = [];
const workspaces: string[] = [];

export async function newUser(): Promise<{ id: string; client: () => Promise<SupabaseClient> }> {
  const email = `db-test-${randomUUID()}@void-hub.example`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await server.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  return {
    id: data.user.id,
    client: async () => {
      const client = visitor();
      const { error: refused } = await client.auth.signInWithPassword({ email, password });
      if (refused) throw refused;
      return client;
    },
  };
}

export async function newWorkspace(userId: string, settings: Row = {}): Promise<string> {
  const { send_mode = "test", sender_name = "Test Sender", postal_address = "1 Sample Street", daily_cap = 10 } = settings;
  const { id } = await one(
    `insert into workspaces (name, is_test, send_mode, sender_name, postal_address, daily_cap)
     values ('Database test', true, $1, $2, $3, $4) returning id`,
    [send_mode, sender_name, postal_address, daily_cap],
  );
  workspaces.push(id as string);
  await rows("insert into members (workspace_id, user_id) values ($1, $2)", [id, userId]);
  return id as string;
}

export type Lead = { company: string; contact: string; email: string };

export async function newLead(workspace: string, country: string | null = "US", permission = false): Promise<Lead> {
  const domain = `${randomUUID()}.example`;
  const email = `buyer@${domain}`;
  const company = await one(
    "insert into companies (workspace_id, name, domain, country) values ($1, 'Made-up Company', $2, $3) returning id",
    [workspace, domain, country],
  );
  const contact = await one(
    `insert into contacts (workspace_id, company_id, email, source_url, permission_ok)
     values ($1, $2, $3, 'https://source.example', $4) returning id`,
    [workspace, company.id, email, permission],
  );
  return { company: company.id as string, contact: contact.id as string, email };
}

export async function newMessage(workspace: string, contact: string, extra: Row = {}): Promise<string> {
  const { step = 1, body = "Hello", product_id = null, kind = "outreach" } = extra;
  const { id } = await one(
    `insert into messages (workspace_id, contact_id, step, subject, body, product_id, kind)
     values ($1, $2, $3, 'Hi', $4, $5, $6) returning id`,
    [workspace, contact, step, body, product_id, kind],
  );
  return id as string;
}

export const approve = (message: string, userId: string) =>
  rows("update messages set status = 'approved', approved_by = $2 where id = $1", [message, userId]);

export async function newApproved(workspace: string, contact: string, userId: string, extra: Row = {}) {
  const id = await newMessage(workspace, contact, extra);
  await approve(id, userId);
  return id;
}

export const newReply = (workspace: string, contact: string, label: string | null, providerId: string = randomUUID()) =>
  rows("insert into replies (workspace_id, contact_id, provider_id, body, label) values ($1, $2, $3, 'text', $4)", [
    workspace,
    contact,
    providerId,
    label,
  ]);

export async function claim(workspace: string): Promise<Row[]> {
  const { data, error } = await server.rpc("claim_next_message", { p_workspace: workspace });
  if (error) throw error;
  return data;
}

export const messageStatus = async (id: string) => (await one("select status from messages where id = $1", [id])).status;

export async function asUser<T>(userId: string, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
    await client.query("set local role authenticated");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function cleanUp() {
  await rows("delete from workspaces where id = any($1::uuid[])", [workspaces]);
  for (const id of users) {
    const { error } = await server.auth.admin.deleteUser(id);
    if (error) throw error;
  }
  await db.end();
}
