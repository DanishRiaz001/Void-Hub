import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  approve, asUser, claim, cleanUp, db, messageStatus, newApproved, newLead, newMessage, newReply, newUser, newWorkspace, one, rows,
} from "./helpers";

let user = "";
beforeAll(async () => {
  user = (await newUser()).id;
});
afterAll(cleanUp);

describe("1. sending is off, or the sender is not filled in", () => {
  test("1. a new workspace starts with sending off and a limit of 10", async () => {
    const workspace = await one("insert into workspaces (name) values ('Database test') returning id, send_mode, daily_cap");
    await rows("delete from workspaces where id = $1", [workspace.id]);
    expect(workspace).toMatchObject({ send_mode: "off", daily_cap: 10 });
  });

  test.each([
    ["sending is off", { send_mode: "off" }],
    ["there is no sender name", { sender_name: null }],
    ["there is no postal address", { postal_address: null }],
  ])("1. nothing sends while %s, and the same message sends once that is fixed", async (_, settings) => {
    const workspace = await newWorkspace(user, settings);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    expect(await claim(workspace)).toEqual([]);
    expect(await messageStatus(message)).toBe("approved");
    await rows("update workspaces set send_mode = 'test', sender_name = 'Test Sender', postal_address = '1 Sample Street' where id = $1", [workspace]);
    expect(await claim(workspace)).toMatchObject([{ id: message }]);
  });
});

describe("2. editing after approval", () => {
  test.each(["subject", "body"])("2. changing the %s removes the approval", async (field) => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    await rows(`update messages set ${field} = 'Different words' where id = $1`, [message]);
    expect(await one("select status, approved_by, approved_at, approved_hash from messages where id = $1", [message])).toEqual({
      status: "draft", approved_by: null, approved_at: null, approved_hash: null,
    });
    expect(await claim(workspace)).toEqual([]);
  });

  test("2. approving and changing the words in one step does not keep the approval", async () => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    await rows(
      "update messages set body = 'New', status = 'approved', approved_by = $2, approved_hash = message_hash(subject, 'New') where id = $1",
      [message, user],
    );
    expect(await messageStatus(message)).toBe("draft");
  });
});

describe("3. claimed once, and no second first message", () => {
  test("3. an approved message is claimed once and never again", async () => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    const claimed = await claim(workspace);
    expect(claimed).toMatchObject([{ id: message, status: "sending", subject: "Hi", body: "Hello" }]);
    expect(claimed[0].claimed_at).not.toBeNull();
    expect(await claim(workspace)).toEqual([]);
  });

  test("3. two workers claiming at the same moment: the second waits, then gets nothing", async () => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    const [first, second] = [await db.connect(), await db.connect()];
    try {
      for (const worker of [first, second]) await worker.query("begin; set local role service_role");
      const { rows: won } = await first.query("select id from claim_next_message($1)", [workspace]);
      expect(won).toEqual([{ id: message }]);

      const { rows: [{ pid }] } = await second.query("select pg_backend_pid() as pid");
      const waiting = second.query("select id from claim_next_message($1)", [workspace]);
      await expect.poll(async () => (await one("select wait_event_type from pg_stat_activity where pid = $1", [pid])).wait_event_type).toBe("Lock");
      await first.query("commit");
      expect((await waiting).rows).toEqual([]);
      await second.query("commit");
    } finally {
      for (const worker of [first, second]) {
        await worker.query("rollback");
        worker.release();
      }
    }
  });

  test("3. ten workers at once share one message: exactly one gets it", async () => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    const results = await Promise.all(Array.from({ length: 10 }, () => claim(workspace)));
    expect(results.flat().map((row) => row.id)).toEqual([message]);
  });

  test("3. a second first message to the same contact is refused", async () => {
    const workspace = await newWorkspace(user);
    const { contact } = await newLead(workspace);
    await newMessage(workspace, contact);
    await expect(newMessage(workspace, contact)).rejects.toThrow("one_outreach_per_step");
  });
});

describe("4. a placeholder or a missing person blocks approval", () => {
  test.each([["subject"], ["body"]])("4. a placeholder in the %s blocks approval", async (field) => {
    const workspace = await newWorkspace(user);
    const message = await newMessage(workspace, (await newLead(workspace)).contact);
    await rows(`update messages set ${field} = 'It costs [YOUR PRICE]' where id = $1`, [message]);
    await expect(approve(message, user)).rejects.toThrow("fill in the placeholders first");
    expect(await messageStatus(message)).toBe("draft");
  });

  test("4. approval without a person is refused, on a change and on a new message", async () => {
    const workspace = await newWorkspace(user);
    const { contact } = await newLead(workspace);
    const message = await newMessage(workspace, contact);
    await expect(rows("update messages set status = 'approved' where id = $1", [message])).rejects.toThrow("approval needs a person");
    await expect(
      rows("insert into messages (workspace_id, contact_id, step, subject, body, status) values ($1, $2, 2, 'Hi', 'Hello', 'approved')", [workspace, contact]),
    ).rejects.toThrow("approval needs a person");
  });
});

describe("5. country rules", () => {
  test.each(["DE", "AT"])("5. %s is blocked, even with permission", async (country) => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace, country);
    const message = await newApproved(workspace, lead.contact, user);
    expect(await claim(workspace)).toEqual([]);
    await rows("update contacts set permission_ok = true where id = $1", [lead.contact]);
    expect(await claim(workspace)).toEqual([]);
    expect(await messageStatus(message)).toBe("approved");
  });

  test.each([["Canada", "CA"], ["Great Britain", "GB"], ["a country with no rule", "FR"], ["an unknown country", null]])(
    "5. %s waits for permission",
    async (_, country) => {
      const workspace = await newWorkspace(user);
      const lead = await newLead(workspace, country);
      const message = await newApproved(workspace, lead.contact, user);
      expect(await claim(workspace)).toEqual([]);
      await rows("update contacts set permission_ok = true where id = $1", [lead.contact]);
      expect(await claim(workspace)).toMatchObject([{ id: message }]);
    },
  );
});

describe("6. stop", () => {
  test("6. a stop cancels waiting messages, blocks the address and stops the company", async () => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    const approved = await newApproved(workspace, lead.contact, user);
    const draft = await newMessage(workspace, lead.contact, { step: 2 });
    await newReply(workspace, lead.contact, "stop");
    expect([await messageStatus(approved), await messageStatus(draft)]).toEqual(["cancelled", "cancelled"]);
    expect(await rows("select email from suppressions where workspace_id = $1", [workspace])).toEqual([{ email: lead.email }]);
    expect(await one("select status from companies where id = $1", [lead.company])).toEqual({ status: "stopped" });
  });

  test("6. a reply relabelled as stop later also blocks the address", async () => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    await newReply(workspace, lead.contact, null);
    await rows("update replies set label = 'stop' where contact_id = $1", [lead.contact]);
    expect(await rows("select email from suppressions where workspace_id = $1", [workspace])).toEqual([{ email: lead.email }]);
  });

  test("6. after the stop nothing can be approved, and the company cannot be reopened", async () => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    await rows("insert into suppressions (workspace_id, email) values ($1, $2)", [workspace, lead.email]);
    await rows("update companies set status = 'new' where id = $1", [lead.company]);
    expect(await rows("select status from companies where id = $1", [lead.company])).toEqual([{ status: "stopped" }]);
    await expect(newApproved(workspace, lead.contact, user)).rejects.toThrow("do not contact");
    expect(await claim(workspace)).toEqual([]);
  });

  test("6. deleting the contact keeps the blocked address", async () => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    await newReply(workspace, lead.contact, "stop");
    await rows("delete from contacts where id = $1", [lead.contact]);
    expect(await rows("select email from suppressions where workspace_id = $1", [workspace])).toEqual([{ email: lead.email }]);
  });
});

describe("7. replies and follow-ups", () => {
  test.each(["interested", "question", "later", "not_interested", null])("7. a reply labelled %s cancels follow-ups", async (label) => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    const approved = await newApproved(workspace, lead.contact, user, { step: 2 });
    const draft = await newMessage(workspace, lead.contact, { step: 3 });
    await newReply(workspace, lead.contact, label);
    expect([await messageStatus(approved), await messageStatus(draft)]).toEqual(["cancelled", "cancelled"]);
    expect(await one("select status from companies where id = $1", [lead.company])).toEqual({ status: "replied" });
    expect(await claim(workspace)).toEqual([]);
  });

  test("7. an auto-reply does not cancel follow-ups", async () => {
    const workspace = await newWorkspace(user);
    const lead = await newLead(workspace);
    const message = await newApproved(workspace, lead.contact, user, { step: 2 });
    await newReply(workspace, lead.contact, "auto_reply");
    expect(await one("select status from companies where id = $1", [lead.company])).toEqual({ status: "new" });
    expect(await claim(workspace)).toMatchObject([{ id: message }]);
  });
});

describe("8. replies are stored once", () => {
  test("8. the same reply is stored once per workspace", async () => {
    const workspace = await newWorkspace(user);
    const { contact } = await newLead(workspace);
    await newReply(workspace, contact, "question", "same-id");
    await expect(newReply(workspace, contact, "question", "same-id")).rejects.toThrow("replies_workspace_id_provider_id_key");
    expect(await rows("select provider_id from replies where workspace_id = $1", [workspace])).toHaveLength(1);
  });
});

describe("9. certificates", () => {
  test("9. a product that needs a certificate is held until the file is recorded", async () => {
    const workspace = await newWorkspace(user);
    const product = await one(
      "insert into products (workspace_id, name, category, certificate_needed) values ($1, 'Suit', 'motorbike', true) returning id",
      [workspace],
    );
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user, { product_id: product.id });
    expect(await claim(workspace)).toEqual([]);
    await rows("update products set certificate_path = $2 where id = $1", [product.id, `${workspace}/certificate.pdf`]);
    expect(await claim(workspace)).toMatchObject([{ id: message }]);
  });
});

describe("10. daily limit", () => {
  const fill = async (workspace: string, count: number) => {
    for (let index = 0; index < count; index++) await newApproved(workspace, (await newLead(workspace)).contact, user);
  };

  test("10. the daily limit holds, and raising it lets the next message go", async () => {
    const workspace = await newWorkspace(user, { daily_cap: 2 });
    await fill(workspace, 4);
    expect([(await claim(workspace)).length, (await claim(workspace)).length, (await claim(workspace)).length]).toEqual([1, 1, 0]);
    await rows("update workspaces set daily_cap = 3 where id = $1", [workspace]);
    expect([(await claim(workspace)).length, (await claim(workspace)).length]).toEqual([1, 0]);
  });

  test("10. the limit holds when ten workers claim at once", async () => {
    const workspace = await newWorkspace(user, { daily_cap: 3 });
    await fill(workspace, 6);
    const claimed = (await Promise.all(Array.from({ length: 10 }, () => claim(workspace)))).flat();
    expect(new Set(claimed.map((row) => row.id)).size).toBe(3);
    expect(claimed).toHaveLength(3);
  });

  test("10. only the last 24 hours count", async () => {
    const workspace = await newWorkspace(user, { daily_cap: 1 });
    await fill(workspace, 2);
    expect(await claim(workspace)).toHaveLength(1);
    await rows("update messages set claimed_at = now() - interval '23 hours 59 minutes' where workspace_id = $1 and claimed_at is not null", [workspace]);
    expect(await claim(workspace)).toEqual([]);
    await rows("update messages set claimed_at = now() - interval '24 hours 1 minute' where workspace_id = $1 and claimed_at is not null", [workspace]);
    expect(await claim(workspace)).toEqual([]);
    await rows("update send_log set claimed_at = now() - interval '24 hours 1 minute' where workspace_id = $1", [workspace]);
    expect(await claim(workspace)).toHaveLength(1);
  });

  test("10. the database refuses a limit above 50", async () => {
    const workspace = await newWorkspace(user, { daily_cap: 50 });
    await expect(rows("update workspaces set daily_cap = 51 where id = $1", [workspace])).rejects.toThrow("workspaces_daily_cap_check");
  });
});

describe("sent_mode when a send's result was unknown", () => {
  test("confirming it as sent records the mode it was attempted in, and a second confirm is refused", async () => {
    const workspace = await newWorkspace(user, { send_mode: "test" });
    const { contact, company } = await newLead(workspace);
    const message = await newApproved(workspace, contact, user);
    expect(await claim(workspace)).toMatchObject([{ id: message }]);
    await rows("update messages set attempt_mode = 'test' where id = $1", [message]);
    await rows("update messages set status = 'needs_check' where id = $1", [message]);

    await asUser(user, (client) => client.query("select confirm_uncertain_send($1, $2, true)", [workspace, message]));
    expect(await one("select status, sent_mode, sent_at from messages where id = $1", [message])).toMatchObject({
      status: "sent", sent_mode: "test",
    });
    expect(await one("select status from companies where id = $1", [company])).toMatchObject({ status: "contacted" });

    await expect(
      asUser(user, (client) => client.query("select confirm_uncertain_send($1, $2, true)", [workspace, message])),
    ).rejects.toThrow("message_not_waiting");
  });

  test("a signed-in user cannot set sent_mode directly, or to anything but its own attempt_mode", async () => {
    const workspace = await newWorkspace(user, { send_mode: "test" });
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    await claim(workspace);
    await rows("update messages set attempt_mode = 'live', status = 'needs_check' where id = $1", [message]);
    await expect(
      asUser(user, (client) => client.query("update messages set status = 'sent', sent_mode = 'test' where id = $1", [message])),
    ).rejects.toThrow("only the server records sending");
  });

  test("a signed-in user cannot set attempt_mode at all", async () => {
    const workspace = await newWorkspace(user);
    const message = await newApproved(workspace, (await newLead(workspace)).contact, user);
    await expect(
      asUser(user, (client) => client.query("update messages set attempt_mode = 'live' where id = $1", [message])),
    ).rejects.toThrow("only the server records sending");
  });

  test("the owner is never asked to confirm a message in another workspace", async () => {
    const mine = await newWorkspace(user);
    const theirsOwner = await newUser();
    const theirs = await newWorkspace(theirsOwner.id);
    const message = await newApproved(theirs, (await newLead(theirs)).contact, theirsOwner.id);
    await claim(theirs);
    await rows("update messages set attempt_mode = 'test', status = 'needs_check' where id = $1", [message]);
    await expect(
      asUser(user, (client) => client.query("select confirm_uncertain_send($1, $2, true)", [mine, message])),
    ).rejects.toThrow();
    expect(await messageStatus(message)).toBe("needs_check");
  });
});
