// A stand-in for Supabase, for trying the connected website on your own computer.
// It runs website.sql on an in-memory Postgres with a few sample products and
// answers the same three requests the website makes. Nothing leaves your machine.
//
//   npm run mock:supabase        (then, in another terminal)
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-anon \
//   VOID_WORKSPACE_ID=00000000-0000-4000-8000-000000000001 npm run dev
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const PORT = Number(process.env.MOCK_PORT ?? 54399);
const WS = "00000000-0000-4000-8000-000000000001";
const file = (n) => readFileSync(fileURLToPath(new URL(n, import.meta.url)), "utf8");

const db = new PGlite();
await db.exec(file("./test-stubs.sql"));
await db.exec(file("./website.sql"));
await db.query(`insert into workspaces (id, name) values ($1, 'VOID SUPPLY CO.')`, [WS]);
const add = async (name, line, extra, web) => {
  const { rows: [p] } = await db.query(
    `insert into products (workspace_id, name, category, description, fabric, sizes, minimum_order, lead_time_days)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [WS, name, line === "moto" ? "motorbike" : line === "medical" ? "medical" : "clothing", extra.description, extra.fabric ?? null, extra.sizes ?? [], extra.moq ?? null, extra.lead ?? null]);
  await db.query(
    `insert into website_products (product_id, workspace_id, slug, line, summary, colours, options, drawing, sample_days, show_price_guide, show_on_website, sort)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11)`,
    [p.id, WS, web.slug, line, web.summary ?? "", web.colours ?? [], web.options ?? [], web.drawing ?? null, web.sampleDays ?? null, web.prices ?? false, web.sort ?? 0]);
  return p.id;
};
const hoodie = await add("Heavyweight hoodie (from VOID HUB)", "clothing",
  { description: "Brushed fleece hoodie saved in VOID HUB.", fabric: "400 gsm cotton fleece", sizes: ["S", "M", "L", "XL"], moq: 150, lead: 35 },
  { slug: "heavyweight-hoodie", colours: ["#151515", "#e9e4da"], options: ["label", "print", "thread"], drawing: { t: "top", neck: "hood", pocket: "kanga" }, sampleDays: 10, prices: true });
await db.query(`insert into price_tiers values ($1, 150, 21.5), ($1, 500, 17.25)`, [hoodie]);
await add("Club socks", "hosiery", { description: "Socks saved in VOID HUB without a drawing.", moq: 500 }, { slug: "club-socks", sort: 1 });
await db.query(`insert into website_certificates (workspace_id, name, lines, what, for_whom, number, issuer, valid_until, verify_url)
  values ($1, 'OEKO-TEX Standard 100', '{clothing,hosiery}', 'Tested for harmful substances.', 'Clothing and socks', 'TEST-123', 'OEKO-TEX', current_date + 200, 'https://www.oeko-tex.com/en/label-check')`, [WS]);

const asAnon = async (sql, params) => {
  await db.exec("set role anon");
  try { return await db.query(sql, params); } finally { await db.exec("reset role"); }
};
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-upsert", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const send = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json", ...cors }); res.end(JSON.stringify(body)); };
const read = (req) => new Promise((ok) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c))); });

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (url.pathname === "/debug/enquiries") return send(res, 200, (await db.query("select reference, kind, name, email, company, styles, files, marketing_opt_in from website_enquiries order by created_at")).rows);
  if (!req.headers.apikey) return send(res, 401, { message: "No API key found in request" });
  try {
    if (req.method === "GET" && url.pathname === "/rest/v1/rpc/website_catalogue") {
      const { rows: [r] } = await asAnon("select public.website_catalogue($1) as v", [url.searchParams.get("p_workspace")]);
      return send(res, 200, r.v);
    }
    if (req.method === "POST" && url.pathname === "/rest/v1/rpc/submit_website_enquiry") {
      const b = JSON.parse((await read(req)).toString() || "{}");
      const { rows: [r] } = await asAnon("select public.submit_website_enquiry($1, $2) as v", [b.p_workspace, b.p_enquiry]);
      return send(res, 200, r.v);
    }
    const up = url.pathname.match(/^\/storage\/v1\/object\/(enquiry-uploads)\/(.+)$/);
    if (req.method === "POST" && up) {
      await read(req);
      await asAnon("insert into storage.objects (bucket_id, name) values ($1, $2)", [up[1], decodeURIComponent(up[2])]);
      return send(res, 200, { Key: `${up[1]}/${up[2]}` });
    }
    return send(res, 404, { message: "not found" });
  } catch (e) {
    return send(res, 400, { code: e.code, message: e.message });
  }
}).listen(PORT, () => console.log(`Mock Supabase on http://localhost:${PORT}, workspace ${WS}`));
