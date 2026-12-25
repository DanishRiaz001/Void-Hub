// Fills the Supabase on this computer with sample data. It refuses any other address.
import { randomBytes } from "node:crypto";
import { chmodSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const apiUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const dbUrl = process.env.LOCAL_DB_URL ?? "";
for (const address of [apiUrl, dbUrl]) {
  if (!URL.canParse(address) || new URL(address).hostname !== "127.0.0.1" || new URL(address).search) {
    console.error("Sample data is only for the Supabase on this computer (127.0.0.1). Nothing was changed.");
    process.exit(1);
  }
}

const REAL = "00000000-0000-4000-8000-000000000001";
const TEST = "00000000-0000-4000-8000-000000000002";
const email = "test-user@void-hub.example";
const password = randomBytes(24).toString("base64url");
const passwordFile = fileURLToPath(new URL("../.env.seed.local", import.meta.url));

const products = [
  ["Sample heavyweight hoodie", "clothing", "Cotton fleece, 400 gsm", ["S", "M", "L", "XL"], 50, 40, 25, false, [[50, 18], [200, 15]]],
  ["Sample tracksuit", "clothing", "Poly-cotton fleece, 320 gsm", ["S", "M", "L", "XL"], 50, 55, 30, false, [[50, 27], [200, 23]]],
  ["Sample staff uniform set", "uniform", "Poly-cotton twill, 240 gsm", ["S", "M", "L"], 100, 35, 30, false, [[100, 16]]],
  ["Sample motorbike suit", "motorbike", "Cowhide leather, 1.2 mm", ["48", "50", "52", "54"], 10, 280, 45, true, [[10, 190]]],
];

const leads = [
  ["Northpine Test Apparel", "northpine-apparel.example", "US", "Portland", "clothing brand", 9, "new", "Avery Sample", "Founder"],
  ["Copper Finch Test Co", "copper-finch.example", "US", "Austin", "clothing brand", 8, "new", "Jordan Sample", "Owner"],
  ["Harbor Lane Test Studio", "harbor-lane.example", "US", "Boston", "clothing brand", 7, "contacted", "Riley Sample", "Buyer"],
  ["Signal Row Test Goods", "signal-row.example", "US", "Denver", "streetwear shop", 8, "replied", "Casey Sample", "Owner"],
  ["Tall Oak Test Clothing", "tall-oak.example", "US", "Chicago", "clothing brand", 9, "sample", "Morgan Sample", "Head of product"],
  ["Paper Kite Test Wear", "paper-kite.example", "US", "Seattle", "clothing brand", 10, "won", "Quinn Sample", "Founder"],
  ["Low Tide Test Supply", "low-tide.example", "US", "San Diego", "surf shop", 5, "lost", "Drew Sample", "Buyer"],
  ["Maple Yard Test Outfitters", "maple-yard.example", "CA", "Toronto", "clothing brand", 8, "new", "Emery Sample", "Owner"],
  ["Fennel Street Test Label", "fennel-street.example", "GB", "Leeds", "clothing brand", 7, "new", "Rowan Sample", "Founder"],
  ["Blaue Laterne Test Mode", "blaue-laterne.example", "DE", "Berlin", "clothing shop", 7, "new", "Kim Sample", "Buyer"],
  ["Unknown Harbour Test Trading", "unknown-harbour.example", null, null, "clothing shop", 4, "new", "Sky Sample", "Owner"],
  ["Quiet Mill Test Store", "quiet-mill.example", "US", "Nashville", "clothing shop", 6, "stopped", "Reese Sample", "Owner"],
];

const orders = [
  { lead: 4, product: 0, quantity: 100, price: null, delivery: null, stage: "quote", done: 0 },
  { lead: 5, product: 1, quantity: 200, price: 23, delivery: 40, stage: "making", done: 2 },
  { lead: 5, product: 0, quantity: 150, price: 18, delivery: 5, stage: "shipped", done: 4 },
];

const db = new pg.Client(dbUrl);
await db.connect();
const admin = createClient(apiUrl, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
let userId;
try {
  const { rows: found } = await db.query("select 1 from workspaces where id in ($1, $2)", [REAL, TEST]);
  if (found.length) throw new Error("Sample data is already there. To start again, run: npm run db:reset");

  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;

  await db.query("begin");
  const id = async (sql, values) => (await db.query(`${sql} returning id`, values)).rows[0].id;

  await db.query("insert into workspaces (id, name, is_test) values ($1, 'VOID SUPPLY CO.', false)", [REAL]);
  await db.query(
    `insert into workspaces (id, name, is_test, sender_name, postal_address)
     values ($1, 'Test workspace', true, 'Test Sender', '1 Sample Street, Testville')`,
    [TEST],
  );
  await db.query("insert into members (workspace_id, user_id) values ($1, $2)", [TEST, userId]);

  const productIds = [];
  for (const [name, category, fabric, sizes, minimum, samplePrice, days, certificate, tiers] of products) {
    const productId = await id(
      `insert into products (workspace_id, name, category, description, fabric, sizes, minimum_order, sample_price, lead_time_days, certificate_needed)
       values ($1, $2, $3, 'Made-up product for testing. The prices are not real.', $4, $5, $6, $7, $8, $9)`,
      [TEST, name, category, fabric, sizes, minimum, samplePrice, days, certificate],
    );
    for (const [quantity, price] of tiers) {
      await db.query("insert into price_tiers (product_id, min_quantity, unit_price) values ($1, $2, $3)", [productId, quantity, price]);
    }
    productIds.push(productId);
  }

  const companyIds = [];
  for (const [name, domain, country, city, buyerType, score, status, person, role] of leads) {
    const companyId = await id(
      `insert into companies (workspace_id, name, domain, country, city, buyer_type, fit_score, fit_reason, offer_product_id, status, source_url, notes)
       values ($1, $2, $3, $4, $5, $6, $7, 'Made-up score for testing.', $8, $9, $10, 'Made-up company for testing.')`,
      [TEST, name, domain, country, city, buyerType, score, productIds[0], status, `https://${domain}/about`],
    );
    const address = `${person.split(" ")[0].toLowerCase()}@${domain}`;
    await db.query(
      "insert into contacts (workspace_id, company_id, full_name, role, email, source_url) values ($1, $2, $3, $4, $5, $6)",
      [TEST, companyId, person, role, address, `https://${domain}/contact`],
    );
    if (status === "stopped") {
      await db.query("insert into suppressions (workspace_id, email) values ($1, $2)", [TEST, address]);
    }
    companyIds.push(companyId);
  }

  for (const { lead, product, quantity, price, delivery, stage, done } of orders) {
    const at = (step) => (done >= step ? new Date() : null);
    await db.query(
      `insert into orders (workspace_id, company_id, product_id, quantity, unit_price, delivery_date, stage,
         quote_approved_at, deposit_received_at, quality_approved_at, balance_received_at)
       values ($1, $2, $3, $4, $5, current_date + $6::int, $7, $8, $9, $10, $11)`,
      [TEST, companyIds[lead], productIds[product], quantity, price, delivery, stage, at(1), at(2), at(3), at(4)],
    );
  }

  writeFileSync(passwordFile, `SEED_USER_EMAIL=${email}\nSEED_USER_PASSWORD=${password}\n`, { mode: 0o600 });
  chmodSync(passwordFile, 0o600);
  await db.query("commit");
  console.log("Added 1 real workspace and 1 test workspace: 12 leads, 4 products, 3 orders, 1 test user.");
  console.log("The test user's sign-in is in .env.seed.local, which git ignores.");
} catch (error) {
  await db.query("rollback");
  if (userId) await admin.auth.admin.deleteUser(userId);
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
