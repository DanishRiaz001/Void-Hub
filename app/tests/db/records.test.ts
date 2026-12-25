import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { cleanUp, newLead, newUser, newWorkspace, one, rows } from "./helpers";

let user = "";
let workspace = "";
beforeAll(async () => {
  user = (await newUser()).id;
  workspace = await newWorkspace(user);
});
afterAll(cleanUp);

describe("11. one website per workspace", () => {
  const add = (to: string, domain: string) =>
    rows("insert into companies (workspace_id, name, domain) values ($1, 'Made-up Company', $2)", [to, domain]);

  test("11. the same website is saved once per workspace, and another workspace may save it too", async () => {
    await add(workspace, "same-site.example");
    await expect(add(workspace, "same-site.example")).rejects.toThrow("companies_workspace_id_domain_key");
    await add(await newWorkspace(user), "same-site.example");
  });

  test.each(["https://site.example", "http://site.example", "www.site.example", "Site.example"])(
    "11. %s is refused, so one website cannot be saved in two spellings",
    async (domain) => {
      await expect(add(workspace, domain)).rejects.toThrow("companies_domain_check");
    },
  );
});

describe("12. order steps", () => {
  const newOrder = async () => {
    const { company } = await newLead(workspace);
    return (await one("insert into orders (workspace_id, company_id, quantity) values ($1, $2, 150) returning id", [workspace, company])).id;
  };
  const change = (order: unknown, set: string) => rows(`update orders set ${set} where id = $1`, [order]);
  const quoted = "unit_price = 20, delivery_date = '2030-01-01', quote_approved_at = now()";

  test("12. a quote needs a price and a date", async () => {
    const order = await newOrder();
    await expect(change(order, "quote_approved_at = now()")).rejects.toThrow("quote_needs_price");
    await expect(change(order, "quote_approved_at = now(), unit_price = 20")).rejects.toThrow("quote_needs_price");
    await expect(change(order, "quote_approved_at = now(), delivery_date = '2030-01-01'")).rejects.toThrow("quote_needs_price");
    await change(order, quoted);
  });

  test("12. no later stage without an approved quote", async () => {
    const order = await newOrder();
    for (const stage of ["sample", "deposit"]) {
      await expect(change(order, `stage = '${stage}'`)).rejects.toThrow("later_stage_needs_quote");
    }
  });

  test("12. making needs a deposit", async () => {
    const order = await newOrder();
    await change(order, `${quoted}, stage = 'deposit'`);
    await expect(change(order, "stage = 'making'")).rejects.toThrow("making_needs_deposit");
    await change(order, "stage = 'making', deposit_received_at = now()");
  });

  test.each(["shipped", "done"])("12. %s needs quality approval and the balance", async (stage) => {
    const order = await newOrder();
    await change(order, `${quoted}, stage = 'making', deposit_received_at = now()`);
    await expect(change(order, `stage = '${stage}'`)).rejects.toThrow("shipping_needs_checks");
    await expect(change(order, `stage = '${stage}', quality_approved_at = now()`)).rejects.toThrow("shipping_needs_checks");
    await expect(change(order, `stage = '${stage}', balance_received_at = now()`)).rejects.toThrow("shipping_needs_checks");
    await change(order, `stage = '${stage}', quality_approved_at = now(), balance_received_at = now()`);
  });
});
