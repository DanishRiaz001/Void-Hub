// Checks supabase/website.sql on an in-memory Postgres (PGlite) with small stand-ins
// for the Supabase and VOID HUB tables it uses. Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const sqlFile = process.argv[2] ?? fileURLToPath(new URL("./website.sql", import.meta.url));
const db = new PGlite();
const q = async (s, p) => (await db.query(s, p)).rows;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
const fails = async (fn, m, code) => { try { await fn(); ok(false, m + " (no error)"); } catch (e) { ok(!code || String(e.message).includes(code), m + " -> " + e.message); } };

// Stand-ins for Supabase and VOID HUB.
await db.exec(readFileSync(fileURLToPath(new URL("./test-stubs.sql", import.meta.url)), "utf8"));

await db.exec(readFileSync(sqlFile, "utf8"));
ok(true, "website.sql applied");

const [ws] = await q(`insert into workspaces (name) values ('VOID') returning id`);
const [other] = await q(`insert into workspaces (name) values ('Other') returning id`);
const [p1] = await q(`insert into products (workspace_id, name, category, description, fabric, sizes, minimum_order, lead_time_days) values ($1, 'Heavyweight hoodie', 'clothing', 'Desk description', '400 gsm fleece', '{S,M,L}', 300, 30) returning id`, [ws.id]);
const [p2] = await q(`insert into products (workspace_id, name, category, minimum_order) values ($1, 'Hidden product', 'clothing', 100) returning id`, [ws.id]);
const [p3] = await q(`insert into products (workspace_id, name, category, is_active) values ($1, 'Inactive', 'clothing', false) returning id`, [ws.id]);
await q(`insert into price_tiers values ($1, 300, 18.5), ($1, 1000, 14)`, [p1.id]);
await q(`insert into website_products (product_id, workspace_id, slug, line, colours, options, show_on_website, show_price_guide) values ($1, $2, 'heavyweight-hoodie', 'clothing', '{#151515,#e9e4da}', '{label,print}', true, true)`, [p1.id, ws.id]);
await q(`insert into website_products (product_id, workspace_id, slug, line, show_on_website) values ($1, $2, 'hidden', 'clothing', false)`, [p2.id, ws.id]);
await q(`insert into website_products (product_id, workspace_id, slug, line, show_on_website) values ($1, $2, 'inactive', 'clothing', true)`, [p3.id, ws.id]);
await q(`insert into website_certificates (workspace_id, name, lines, number, valid_until, verify_url) values
  ($1, 'OEKO-TEX Standard 100', '{clothing}', 'SH025 123', current_date + 300, 'https://www.oeko-tex.com/en/label-check'),
  ($1, 'Expired cert', '{clothing}', 'X1', current_date - 1, null),
  ($1, 'No number yet', '{clothing}', null, null, null)`, [ws.id]);

await fails(() => q(`insert into website_products (product_id, workspace_id, slug, line, colours) values ($1, $2, 'bad', 'clothing', '{red}')`, [p2.id, other.id]), "rejects a colour that is not hex");

// As the website (anon).
await db.exec(`set role anon`);
const [{ website_catalogue: cat }] = await q(`select public.website_catalogue($1)`, [ws.id]);
ok(cat.products.length === 1 && cat.products[0].slug === "heavyweight-hoodie", "catalogue lists only shown, active products");
const hp = cat.products[0];
ok(hp.moq === 300 && hp.bulk_weeks === 5 && hp.summary === "Desk description", "catalogue fills moq, bulk weeks and summary from the desk");
ok(JSON.stringify(hp.specs) === JSON.stringify([["Fabric", "400 gsm fleece"], ["Sizes", "S, M, L"]]), "specs fall back to fabric and sizes");
ok(hp.price_guide.length === 2 && hp.price_guide[0].price === "18.50 USD", "price guide shown only when switched on: " + JSON.stringify(hp.price_guide));
ok(!("sample_price" in hp) && !("certificate_path" in hp), "no private columns in the catalogue");
ok(cat.certificates.length === 1 && cat.certificates[0].name === "OEKO-TEX Standard 100", "only numbered, unexpired certificates");
const [{ website_catalogue: cat2 }] = await q(`select public.website_catalogue($1)`, [other.id]);
ok(cat2.products.length === 0, "another workspace sees nothing of this one");

await fails(() => q(`select * from public.products`), "anon cannot read products", "permission denied");
await fails(() => q(`select * from public.website_enquiries`), "anon cannot read enquiries", "permission denied");
await fails(() => q(`insert into public.website_enquiries (workspace_id, reference, kind, name, email) values ($1, 'x', 'quote', 'a', 'a@b.co')`, [ws.id]), "anon cannot insert enquiries directly", "permission denied");

const quote = { kind: "quote", need: "Both", name: " Sam Example ", company: "North Studio", email: "Sam@Example.com", country: "United Kingdom", lines: ["clothing"], styles: [{ slug: "heavyweight-hoodie", name: "Heavyweight hoodie" }], marketing: true };
const [{ submit_website_enquiry: ref }] = await q(`select public.submit_website_enquiry($1, $2)`, [ws.id, quote]);
ok(/^W-[0-9A-F]{8}$/.test(ref), "enquiry saved with reference " + ref);
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { ...quote, email: "not-an-email" }]), "rejects a bad email", "bad_email");
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { ...quote, company: "" }]), "rejects a quote without company", "missing_fields");
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { kind: "message", name: "A", email: "a@example.com", message: "" }]), "rejects an empty message", "missing_fields");
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, ["00000000-0000-0000-0000-000000000000", quote]), "rejects an unknown workspace", "unknown_workspace");
const up = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { ...quote, uploadId: up, files: [{ path: `enquiries/${up}/1-pack.pdf`, name: "pack.pdf", size: 10 }] }]), "rejects a file that was never uploaded", "file_missing");
await q(`insert into storage.objects (bucket_id, name) values ('enquiry-uploads', $1)`, [`enquiries/${up}/1-pack.pdf`]);
ok(true, "anon may upload into a fresh enquiry folder");
await fails(() => q(`insert into storage.objects (bucket_id, name) values ('enquiry-uploads', 'elsewhere/x.pdf')`), "anon may not upload outside enquiry folders", "row-level security");
await fails(() => q(`insert into storage.objects (bucket_id, name) values ('website-photos', $1)`, [`${ws.id}/x.jpg`]), "anon may not upload website photos", "row-level security");
const seen = await q(`select name from storage.objects`);
ok(seen.length === 0, "anon cannot list uploaded files");
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { ...quote, uploadId: "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e50", files: [{ path: `enquiries/${up}/1-pack.pdf`, name: "pack.pdf", size: 10 }] }]), "rejects a file from another enquiry's folder", "file_missing");
const [{ submit_website_enquiry: ref2 }] = await q(`select public.submit_website_enquiry($1, $2)`, [ws.id, { ...quote, uploadId: up, files: [{ path: `enquiries/${up}/1-pack.pdf`, name: "pack.pdf", size: 10 }] }]);
ok(!!ref2, "enquiry with an uploaded file saved");
for (let i = 0; i < 3; i++) await q(`select public.submit_website_enquiry($1, $2)`, [ws.id, quote]);
await fails(() => q(`select public.submit_website_enquiry($1, $2)`, [ws.id, quote]), "sixth enquiry from one email in a day is refused", "too_many_enquiries");
await db.exec(`reset role`);

const rows = await q(`select name, email, company, marketing_opt_in, styles, files from website_enquiries order by created_at limit 2`);
ok(rows[0].name === "Sam Example" && rows[0].email === "sam@example.com", "name trimmed and email lower-cased");
ok(rows[1].files[0].path === `enquiries/${up}/1-pack.pdf`, "file path stored with the enquiry");

// As a signed-in member and a stranger.
const member = "11111111-1111-1111-1111-111111111111", stranger = "22222222-2222-2222-2222-222222222222";
await q(`insert into members values ($1, $2)`, [ws.id, member]);
await db.exec(`set role authenticated; set test.uid = '${member}'`);
ok((await q(`select count(*)::int n from public.website_enquiries`))[0].n === 5, "member sees the workspace's enquiries");
ok((await q(`select name from storage.objects`)).length === 1, "member can read files attached to enquiries");
await q(`update public.website_enquiries set status = 'handled' where reference = $1`, [ref]);
ok(true, "member can mark an enquiry handled");
await db.exec(`set test.uid = '${stranger}'`);
ok((await q(`select count(*)::int n from public.website_enquiries`))[0].n === 0, "a stranger sees no enquiries");
ok((await q(`select name from storage.objects`)).length === 0, "a stranger sees no files");
await db.exec(`reset role`);
console.log(process.exitCode ? "SOME CHECKS FAILED" : "ALL CHECKS PASSED");
