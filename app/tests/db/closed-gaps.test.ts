import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { gaps, openScene } from "./gaps";
import { cleanUp, db, newUser } from "./helpers";

// The original schema had these holes. Each must stay closed.
let me = "";
let someoneElse = "";
beforeAll(async () => {
  [me, someoneElse] = [(await newUser()).id, (await newUser()).id];
});
afterAll(cleanUp);

// raise exception, check or foreign key failure, no permission
const refusals = ["P0001", "23514", "23503", "42501"];

describe("closed gap", () => {
  test.each(gaps)("$name", async ({ name, breached }) => {
    const client = await db.connect();
    try {
      await client.query("begin");
      const scene = await openScene(client, me, someoneElse);
      const result = await breached(scene).catch((error: { code?: string; message: string }) => {
        if (!refusals.includes(error.code ?? "")) throw error;
        if (process.env.SHOW_REFUSALS) console.log(`${name}\n   -> ${error.message}`);
        return false;
      });
      expect(result).toBe(false);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});
