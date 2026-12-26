import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { cleanUp, newUser, newWorkspace, one, rows } from "./helpers";

let workspace = "";
beforeAll(async () => {
  workspace = await newWorkspace((await newUser()).id);
});
afterAll(cleanUp);

describe("searches.specialty", () => {
  test("is null when not given", async () => {
    const search = await one(
      "insert into searches (workspace_id, buyer_type, country, query) values ($1, 'Medical suppliers', 'US', 'x') returning specialty",
      [workspace],
    );
    expect(search.specialty).toBeNull();
  });

  test("accepts a specialty", async () => {
    const search = await one(
      "insert into searches (workspace_id, buyer_type, country, query, specialty) values ($1, 'Medical suppliers', 'GB', 'x', 'Neurosurgeons') returning specialty",
      [workspace],
    );
    expect(search.specialty).toBe("Neurosurgeons");
  });

  test("a search can repeat for each specialty on the same buyer, country and product", async () => {
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, specialty, query) values ($1, 'Medical suppliers', 'US', 'scissors', 'Neurosurgeons', 'x')",
      [workspace],
    );
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, specialty, query) values ($1, 'Medical suppliers', 'US', 'scissors', 'Spine surgeons', 'x')",
      [workspace],
    );
    const found = await rows(
      "select specialty from searches where workspace_id = $1 and buyer_type = 'Medical suppliers' and product_text = 'scissors' order by specialty",
      [workspace],
    );
    expect(found.map((row) => row.specialty)).toEqual(["Neurosurgeons", "Spine surgeons"]);
  });

  test("a null specialty does not collide, so the same choices without a specialty can be saved again", async () => {
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, query) values ($1, 'Clothing brands', 'CA', 'hoodie', 'x')",
      [workspace],
    );
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_text, query) values ($1, 'Clothing brands', 'CA', 'hoodie', 'y')",
      [workspace],
    );
    const found = await rows(
      "select specialty from searches where workspace_id = $1 and buyer_type = 'Clothing brands' and country = 'CA' and product_text = 'hoodie'",
      [workspace],
    );
    expect(found).toHaveLength(2);
    expect(found.every((row) => row.specialty === null)).toBe(true);
  });

  test("the same buyer, country, product and specialty cannot be saved twice", async () => {
    // product_id, unlike product_text, is never coalesced in the unique index, so it must be a real
    // (non-null) value here for the duplicate to actually collide.
    const product = await one(
      "insert into products (workspace_id, name, category) values ($1, 'Scissors', 'clothing') returning id",
      [workspace],
    );
    await rows(
      "insert into searches (workspace_id, buyer_type, country, product_id, specialty, query) values ($1, 'Medical suppliers', 'AT', $2, 'Dental surgeons', 'x')",
      [workspace, product.id],
    );
    await expect(
      rows(
        "insert into searches (workspace_id, buyer_type, country, product_id, specialty, query) values ($1, 'Medical suppliers', 'AT', $2, 'Dental surgeons', 'y')",
        [workspace, product.id],
      ),
    ).rejects.toThrow(/duplicate key|unique/i);
  });
});
