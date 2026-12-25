import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  asUser, claim, cleanUp, messageStatus, newApproved, newLead, newReply, newUser, newWorkspace, one, rows, server,
} from "./helpers";

let user: Awaited<ReturnType<typeof newUser>>;
let stranger: Awaited<ReturnType<typeof newUser>>;
beforeAll(async () => {
  [user, stranger] = [await newUser(), await newUser()];
});
afterAll(cleanUp);

const modeOf = async (id: string) => (await one("select send_mode from workspaces where id = $1", [id])).send_mode;

async function realWorkspace(settings = {}) {
  const id = await newWorkspace(user.id, { send_mode: "off", ...settings });
  await rows("update workspaces set is_test = false where id = $1", [id]);
  return id;
}

async function goLive(workspace: string, word: string | null, person = user.id) {
  const { data, error } = await server.rpc("go_live", { p_workspace: workspace, p_user: person, p_word: word });
  if (error) throw error;
  return data;
}

describe("going live", () => {
  test("a signed-in member cannot write live through the API, but can write test and off", async () => {
    const id = await realWorkspace();
    const client = await user.client();
    for (const values of [{ send_mode: "live" }, { send_mode: "live", daily_cap: 50 }]) {
      const { error } = await client.from("workspaces").update(values).eq("id", id);
      expect(error?.code).toBe("42501");
      expect(await one("select send_mode, daily_cap from workspaces where id = $1", [id])).toEqual({ send_mode: "off", daily_cap: 10 });
    }
    for (const mode of ["test", "off"]) {
      expect((await client.from("workspaces").update({ send_mode: mode }).eq("id", id)).error).toBeNull();
      expect(await modeOf(id)).toBe(mode);
    }
  });

  test("a signed-in member cannot write live with SQL as their own role", async () => {
    const id = await realWorkspace({ send_mode: "test" });
    await expect(
      asUser(user.id, (client) => client.query("update workspaces set send_mode = 'live' where id = $1", [id])),
    ).rejects.toThrow("typed word");
    expect(await modeOf(id)).toBe("test");
  });

  test("a signed-in member cannot call go_live, even with the right word", async () => {
    const id = await realWorkspace();
    const { error } = await (await user.client()).rpc("go_live", { p_workspace: id, p_user: user.id, p_word: "LIVE" });
    expect(error?.code).toBe("42501");
    expect(await modeOf(id)).toBe("off");
  });

  test.each(["live", "Live", "LIVE ", " LIVE", "LIVE\n", "", null])("the word %j is refused", async (word) => {
    const id = await realWorkspace();
    expect(await goLive(id, word)).toBe("wrong_word");
    expect(await modeOf(id)).toBe("off");
  });

  test("the server can go live with the word LIVE, and only this workspace changes", async () => {
    const [id, other] = [await realWorkspace(), await realWorkspace()];
    expect(await goLive(id, "LIVE")).toBe("live");
    expect([await modeOf(id), await modeOf(other)]).toEqual(["live", "off"]);
  });

  test("a live workspace can still change its limit and be switched off by a member", async () => {
    const id = await realWorkspace();
    await goLive(id, "LIVE");
    const client = await user.client();
    expect((await client.from("workspaces").update({ daily_cap: 12 }).eq("id", id)).error).toBeNull();
    expect(await modeOf(id)).toBe("live");
    expect((await client.from("workspaces").update({ send_mode: "off" }).eq("id", id)).error).toBeNull();
    expect(await modeOf(id)).toBe("off");
    expect((await client.from("workspaces").update({ send_mode: "live" }).eq("id", id)).error?.code).toBe("42501");
  });

  test("a test workspace, a stranger and a missing sender are refused", async () => {
    expect(await goLive(await newWorkspace(user.id), "LIVE")).toBe("test_workspace");
    const id = await realWorkspace();
    expect(await goLive(id, "LIVE", stranger.id)).toBe("not_a_member");
    for (const settings of [{ sender_name: null }, { postal_address: null }, { sender_name: "  " }, { postal_address: "[YOUR ADDRESS]" }]) {
      const missing = await realWorkspace(settings);
      expect(await goLive(missing, "LIVE")).toBe("no_sender");
      expect(await modeOf(missing)).toBe("off");
    }
  });
});

test("a member cannot save a blank or bracketed sender through the API", async () => {
  const id = await realWorkspace();
  const client = await user.client();
  for (const values of [{ sender_name: "[YOUR NAME]" }, { sender_name: " " }, { sender_name: "A\nBcc: x" }, { postal_address: "\n" }]) {
    expect((await client.from("workspaces").update(values).eq("id", id)).error?.code).toBe("23514");
  }
  const address = "2 Made-up Road\nSampletown";
  expect((await client.from("workspaces").update({ postal_address: address }).eq("id", id)).error).toBeNull();
  expect((await one("select postal_address from workspaces where id = $1", [id])).postal_address).toBe(address);
});

test("turning sending off makes an approved message unclaimable at once, and another workspace still sends", async () => {
  const [id, other] = [await newWorkspace(user.id), await newWorkspace(user.id)];
  const message = await newApproved(id, (await newLead(id)).contact, user.id);
  const second = await newApproved(other, (await newLead(other)).contact, user.id);
  expect((await (await user.client()).from("workspaces").update({ send_mode: "off" }).eq("id", id)).error).toBeNull();
  expect(await claim(id)).toEqual([]);
  expect(await messageStatus(message)).toBe("approved");
  expect(await claim(other)).toMatchObject([{ id: second }]);
});

describe("today_numbers", () => {
  const numbers = async (person: typeof user, id: string) => {
    const { data, error } = await (await person.client()).rpc("today_numbers", { p_workspace: id });
    expect(error).toBeNull();
    return data;
  };

  test("counts more than 1000 rows exactly", async () => {
    const id = await newWorkspace(user.id);
    await rows(
      "insert into companies (workspace_id, name, domain, status) select $1, 'Made-up', 'c' || n || '.example', case when n <= 1203 then 'new' else 'won' end from generate_series(1, 1210) n",
      [id],
    );
    expect(await numbers(user, id)).toMatchObject({ stages: { new: 1203, won: 7 }, done: [{ kind: "leads", total: 1210 }] });
  });

  test("a company that was found but not saved is not counted", async () => {
    const id = await newWorkspace(user.id);
    await rows("insert into companies (workspace_id, name, domain, is_finding) values ($1, 'A', 'found.example', true), ($1, 'B', 'saved.example', false)", [id]);
    expect(await numbers(user, id)).toMatchObject({ stages: { new: 1 }, done: [{ kind: "leads", total: 1 }] });
  });

  test("the day starts at midnight in Pakistan", async () => {
    const id = await newWorkspace(user.id);
    const start = "(date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi')";
    await rows(
      `insert into companies (workspace_id, name, domain, created_at) values
         ($1, 'A', 'before.example', ${start} - interval '1 second'), ($1, 'B', 'after.example', ${start})`,
      [id],
    );
    expect((await numbers(user, id)).done).toMatchObject([{ kind: "leads", total: 1 }]);
  });

  test("an auto-reply and a stop need no answer, and a stranger sees only zeros", async () => {
    const id = await newWorkspace(user.id);
    for (const label of ["interested", "question", null, "auto_reply", "stop"]) await newReply(id, (await newLead(id)).contact, label);
    expect(await numbers(user, id)).toMatchObject({ replies: 3, reply_labels: { interested: 1, question: 1, unsorted: 1 } });
    expect(await numbers(stranger, id)).toMatchObject({ replies: 0, drafts: 0, quotes: 0, stages: {}, done: [], failed_jobs: {} });
  });
});
