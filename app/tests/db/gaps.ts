import type { PoolClient } from "pg";

type Row = Record<string, unknown>;

export type Scene = {
  me: string;
  someoneElse: string;
  mine: string;
  theirs: string;
  admin: (sql: string, values?: unknown[]) => Promise<Row[]>;
  signedIn: (sql: string, values?: unknown[]) => Promise<Row[]>;
  claim: () => Promise<Row[]>;
  lead: (workspace: string, country?: string, email?: string | null, permission?: boolean) => Promise<{ company: string; contact: string; email: string }>;
  message: (workspace: string, contact: string, extra?: Row) => Promise<string>;
  approve: (message: string) => Promise<Row[]>;
};

export type Gap = { name: string; breached: (scene: Scene) => Promise<boolean> };

export async function openScene(client: PoolClient, me: string, someoneElse: string): Promise<Scene> {
  let count = 0;
  const run = async (sql: string, values: unknown[] = []): Promise<Row[]> => (await client.query(sql, values)).rows;
  const as = async (role: string, claims: Row, sql: string, values: unknown[] = []) => {
    await run("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await run(`set local role ${role}`);
    const result = await run(sql, values);
    await run("reset role");
    await run("select set_config('request.jwt.claims', '{}', true)");
    return result;
  };
  const signedIn = (sql: string, values?: unknown[]) => as("authenticated", { sub: me, role: "authenticated" }, sql, values);
  const workspace = async (user: string) => {
    const [{ id }] = await run(
      "insert into workspaces (name, is_test, send_mode, sender_name, postal_address, daily_cap) values ('Gap test', true, 'test', 'S', 'P', 10) returning id",
    );
    await run("insert into members (workspace_id, user_id) values ($1, $2)", [id, user]);
    return id as string;
  };
  const mine = await workspace(me);
  const theirs = await workspace(someoneElse);
  return {
    me,
    someoneElse,
    mine,
    theirs,
    admin: run,
    signedIn,
    claim: () => as("service_role", { role: "service_role" }, "select * from claim_next_message($1)", [mine]),
    lead: async (owner, country = "US", email = `buyer${++count}@gap${count}.example`, permission = false) => {
      const [company] = await run(
        "insert into companies (workspace_id, name, domain, country) values ($1, 'Made-up Company', $2, $3) returning id",
        [owner, `${crypto.randomUUID()}.example`, country],
      );
      const [contact] = await run(
        "insert into contacts (workspace_id, company_id, email, source_url, permission_ok) values ($1, $2, $3, 'https://s.example', $4) returning id",
        [owner, company.id, email, permission],
      );
      return { company: company.id as string, contact: contact.id as string, email: email ?? "" };
    },
    message: async (owner, contact, { step = 1, body = "Hello", kind = "outreach", product_id = null } = {}) =>
      (
        await run(
          "insert into messages (workspace_id, contact_id, step, subject, body, kind, product_id) values ($1, $2, $3, 'Hi', $4, $5, $6) returning id",
          [owner, contact, step, body, kind, product_id],
        )
      )[0].id as string,
    approve: (message) => signedIn("update messages set status = 'approved', approved_by = $2 where id = $1 returning id", [message, me]),
  };
}

const reply = (s: Scene, contact: string, label: string) =>
  s.admin("insert into replies (workspace_id, contact_id, provider_id, body, label) values ($1, $2, gen_random_uuid()::text, 'text', $3)", [s.mine, contact, label]);

export const gaps: Gap[] = [
  {
    name: "rule 4: a first message marked as a reply goes to Germany, though nobody replied",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine, "DE");
      await s.approve(await s.message(s.mine, contact, { kind: "reply" }));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 4: an approved message to Germany goes out after its kind is changed to reply",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine, "DE");
      const id = await s.message(s.mine, contact);
      await s.approve(id);
      await s.signedIn("update messages set kind = 'reply' where id = $1", [id]);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 4: Germany written as 'de' counts as an unlisted country, so permission lets it through",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine, "de", undefined, true);
      await s.approve(await s.message(s.mine, contact));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 7: a message that was already sent can be approved again and is sent twice",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      await s.approve(id);
      await s.claim();
      await s.admin("update messages set status = 'sent', sent_at = now() where id = $1", [id]);
      await s.approve(id);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 1: a signed-in user can mark a draft as sent with no approval",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      const changed = await s.signedIn("update messages set status = 'sent', sent_at = now() where id = $1 returning status, approved_by", [id]);
      return changed[0]?.status === "sent" && changed[0].approved_by === null;
    },
  },
  {
    name: "rule 1: a signed-in user can record somebody else as the person who approved",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      await s.signedIn("update messages set status = 'approved', approved_by = $2 where id = $1", [id, s.someoneElse]);
      return (await s.claim())[0]?.approved_by === s.someoneElse;
    },
  },
  {
    name: "rule 1: an approved message keeps its approval when it is moved to another contact",
    breached: async (s) => {
      const id = await s.message(s.mine, (await s.lead(s.mine)).contact);
      const { contact } = await s.lead(s.mine);
      await s.approve(id);
      await s.signedIn("update messages set contact_id = $2 where id = $1", [id, contact]);
      return (await s.claim())[0]?.contact_id === contact;
    },
  },
  {
    name: "rule 1: an approved message keeps its approval when the contact's email address changes",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      await s.approve(await s.message(s.mine, contact));
      await s.signedIn("update contacts set email = 'someone-new@gap.example' where id = $1", [contact]);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 1: the words of a message can be changed while it is being sent and after it was sent",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      await s.approve(id);
      await s.claim();
      const during = await s.signedIn("update messages set body = 'Other words' where id = $1 returning body", [id]);
      await s.admin("update messages set status = 'sent' where id = $1", [id]);
      const after = await s.signedIn("update messages set body = 'Yet other words' where id = $1 returning body", [id]);
      return during.length === 1 && after.length === 1;
    },
  },
  {
    name: "rule 3: a signed-in user can delete a stop, and the address gets email again",
    breached: async (s) => {
      const { contact, company, email } = await s.lead(s.mine);
      await s.admin("insert into suppressions (workspace_id, email) values ($1, $2)", [s.mine, email]);
      await s.signedIn("delete from suppressions where email = $1", [email]);
      await s.signedIn("update companies set status = 'new' where id = $1", [company]);
      await s.approve(await s.message(s.mine, contact));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 3: a signed-in user can change the address on a stop, and the old address gets email again",
    breached: async (s) => {
      const { contact, company, email } = await s.lead(s.mine);
      await s.admin("insert into suppressions (workspace_id, email) values ($1, $2)", [s.mine, email]);
      await s.signedIn("update suppressions set email = 'other@gap.example' where email = $1", [email]);
      await s.signedIn("update companies set status = 'new' where id = $1", [company]);
      await s.approve(await s.message(s.mine, contact));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 3: a blocked address saved with a space after it is not recognised",
    breached: async (s) => {
      await s.admin("insert into suppressions (workspace_id, email) values ($1, 'stopped@gap.example')", [s.mine]);
      const { contact } = await s.lead(s.mine, "US", "stopped@gap.example ");
      await s.approve(await s.message(s.mine, contact));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 3: a stop from a contact with no saved email blocks nothing",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine, "US", null);
      await reply(s, contact, "stop");
      await s.signedIn("update contacts set email = 'later@gap.example' where id = $1", [contact]);
      await s.approve(await s.message(s.mine, contact));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "step C point 7: a follow-up written after a real reply is still sent",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      await reply(s, contact, "not_interested");
      await s.approve(await s.message(s.mine, contact, { step: 2 }));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 6: clearing claimed_at gets round the daily limit",
    breached: async (s) => {
      await s.admin("update workspaces set daily_cap = 1 where id = $1", [s.mine]);
      for (const { contact } of [await s.lead(s.mine), await s.lead(s.mine)]) await s.approve(await s.message(s.mine, contact));
      const first = await s.claim();
      if ((await s.claim()).length !== 0) throw new Error("the limit did not hold before the change");
      await s.signedIn("update messages set claimed_at = null where id = $1", [first[0].id]);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 6: deleting a contact that was just emailed gets round the daily limit",
    breached: async (s) => {
      await s.admin("update workspaces set daily_cap = 1 where id = $1", [s.mine]);
      for (const { contact } of [await s.lead(s.mine), await s.lead(s.mine)]) await s.approve(await s.message(s.mine, contact));
      const first = await s.claim();
      if ((await s.claim()).length !== 0) throw new Error("the limit did not hold before the change");
      await s.signedIn("delete from contacts where id = $1", [first[0].contact_id]);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 13: deleting a product with no certificate releases the message that was held for it",
    breached: async (s) => {
      const [{ id: product }] = await s.admin(
        "insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Suit', 'motorbike', true) returning id",
        [s.mine],
      );
      await s.approve(await s.message(s.mine, (await s.lead(s.mine)).contact, { product_id: product }));
      if ((await s.claim()).length !== 0) throw new Error("the message was not held before the change");
      await s.signedIn("delete from products where id = $1", [product]);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 13: a medical product is offered with no certificate, because 'needed' starts as no",
    breached: async (s) => {
      const [{ id: product }] = await s.signedIn("insert into products (workspace_id, name, category) values ($1, 'Forceps', 'medical') returning id", [s.mine]);
      await s.approve(await s.message(s.mine, (await s.lead(s.mine)).contact, { product_id: product }));
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "step C point 13: a reply saved in one workspace cancels another workspace's messages and changes its company",
    breached: async (s) => {
      const { contact, company } = await s.lead(s.theirs);
      const id = await s.message(s.theirs, contact);
      await s.signedIn("insert into replies (workspace_id, contact_id, provider_id, body, label) values ($1, $2, 'x', 'x', 'question')", [s.mine, contact]);
      const [message] = await s.admin("select status from messages where id = $1", [id]);
      const [changed] = await s.admin("select status from companies where id = $1", [company]);
      return message.status === "cancelled" && changed.status === "replied";
    },
  },
  {
    name: "step C point 13: a message saved in one workspace takes another workspace's first-message place",
    breached: async (s) => {
      const { contact } = await s.lead(s.theirs);
      await s.signedIn("insert into messages (workspace_id, contact_id, subject, body) values ($1, $2, 'x', 'x')", [s.mine, contact]);
      await s.admin("savepoint place");
      const refused = await s.message(s.theirs, contact).then(() => "", (error: Error) => error.message);
      await s.admin("rollback to savepoint place");
      return refused.includes("one_outreach_per_step");
    },
  },
  {
    name: "step C point 13: an order saved in one workspace stops another workspace deleting its company",
    breached: async (s) => {
      const { company } = await s.lead(s.theirs);
      await s.signedIn("insert into orders (workspace_id, company_id, quantity) values ($1, $2, 1)", [s.mine, company]);
      await s.admin("savepoint company");
      const refused = await s.admin("delete from companies where id = $1", [company]).then(() => "", (error: Error) => error.message);
      await s.admin("rollback to savepoint company");
      return refused.includes("orders");
    },
  },
  {
    name: "rule 2: a test workspace can be switched to live",
    breached: async (s) => (await s.signedIn("update workspaces set send_mode = 'live' where id = $1 and is_test returning send_mode", [s.mine])).length === 1,
  },
  {
    name: "rule 8: a placeholder with small letters or a number does not block approval",
    breached: async (s) => {
      const approved = [];
      for (const body of ["It costs [Your price]", "It costs [PRICE 1]"]) {
        approved.push(...(await s.approve(await s.message(s.mine, (await s.lead(s.mine)).contact, { body }))));
      }
      return approved.length === 2;
    },
  },
];

gaps.push(
  {
    name: "rule 7: a message with an unknown result can go back to draft and be sent again",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      await s.approve(id);
      await s.claim();
      await s.admin("update messages set status = 'needs_check' where id = $1", [id]);
      await s.signedIn("update messages set status = 'draft' where id = $1", [id]);
      await s.approve(id);
      return (await s.claim()).length === 1;
    },
  },
  {
    name: "rule 7: a sent message can be deleted, so the same first email can be sent again",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact);
      await s.approve(id);
      await s.claim();
      await s.admin("update messages set status = 'sent', sent_at = now() where id = $1", [id]);
      await s.signedIn("delete from messages where id = $1", [id]);
      return (await s.admin("select 1 from messages where id = $1", [id])).length === 0;
    },
  },
  {
    name: "rule 8: other bracketed words, such as [your price?], do not stop approval",
    breached: async (s) => {
      const { contact } = await s.lead(s.mine);
      const id = await s.message(s.mine, contact, { body: "It costs [your price?]" });
      await s.approve(id);
      return (await s.claim()).length === 1;
    },
  },
);

gaps.push({
  name: "rule 3: after a stop from a person with no saved email, a colleague at that company still gets email",
  breached: async (s) => {
    const { company, contact } = await s.lead(s.mine, "US", null);
    const [colleague] = await s.admin(
      "insert into contacts (workspace_id, company_id, email, source_url) values ($1, $2, 'colleague@gap.example', 'https://s.example') returning id",
      [s.mine, company],
    );
    await s.approve(await s.message(s.mine, colleague.id as string));
    await s.admin("insert into replies (workspace_id, contact_id, provider_id, body, label) values ($1, $2, 'stop-1', 'Stop', 'stop')", [s.mine, contact]);
    const [{ status }] = await s.admin("select status from companies where id = $1", [company]);
    return status !== "stopped" || (await s.claim()).length === 1;
  },
});
