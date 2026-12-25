import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { cleanUp, newUser, newWorkspace, one, rows } from "./helpers";

let workspace = "";
beforeAll(async () => {
  workspace = await newWorkspace((await newUser()).id);
});
afterAll(cleanUp);

describe("searches.size", () => {
  test("defaults to small when not given", async () => {
    const search = await one(
      "insert into searches (workspace_id, buyer_type, country, query) values ($1, 'Clothing brands', 'US', 'x') returning size",
      [workspace],
    );
    expect(search.size).toBe("small");
  });

  test("accepts 'any'", async () => {
    const search = await one(
      "insert into searches (workspace_id, buyer_type, country, query, size) values ($1, 'Clothing brands', 'GB', 'x', 'any') returning size",
      [workspace],
    );
    expect(search.size).toBe("any");
  });

  test("refuses anything else", async () => {
    await expect(
      rows(
        "insert into searches (workspace_id, buyer_type, country, query, size) values ($1, 'Clothing brands', 'CA', 'x', 'huge') returning id",
        [workspace],
      ),
    ).rejects.toThrow(/check/i);
  });

  test("a search can repeat for each size on the same buyer, country and product", async () => {
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, size, query) values ($1, 'Online stores', 'US', 'hoodie', 'small', 'x')",
      [workspace],
    );
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, size, query) values ($1, 'Online stores', 'US', 'hoodie', 'any', 'x')",
      [workspace],
    );
    const found = await rows(
      "select size from searches where workspace_id = $1 and buyer_type = 'Online stores' and product_text = 'hoodie' order by size",
      [workspace],
    );
    expect(found.map((row) => row.size)).toEqual(["any", "small"]);
  });
});
