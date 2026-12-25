# Catalogue sync and enquiry pipeline: a public B2B catalogue site fed by the VOID HUB Products table (Next.js + Supabase), as of late 2026

Research date: 2026-12-25. Next.js docs checked were last updated Oct–Dec 2026 (Next.js 16.x line; the upgrade guide mentions flags removed as late as 16.5.0). Supabase, Vercel, Cloudflare, Netlify, Sanity and Resend pricing pages were fetched on the research date.

> **Context flag for the report writer:** The repo this research was run from (`CLAUDE.md` in the worktree) describes the *current* VOID HUB as a single vanilla-JS HTML file on **Cloudflare Pages Functions + D1**, with Gmail API and JWT auth, not Next.js + Supabase. The brief says the desk is being (re)built in Next.js + Supabase. The findings below assume the brief's target stack. Where the existing Cloudflare footprint matters (hosting choice), it is noted.

---

## 1. Architecture options: (a) same Next.js app, (b) separate Next.js site reading Supabase with RLS, (c) static build rebuilt on change

### Takeaway
For a non-technical owner, **(a) one Next.js app with `(public)` and `(admin)` route groups** is the lowest-maintenance option: product saves in the desk can call `updateTag`/`revalidateTag` directly, with no webhook plumbing. It needs strict per-action auth because Server Actions are public endpoints and proxy/middleware is not a safe sole auth layer. **(b) A separate site** isolates admin code and secrets better, but freshness then depends on a Supabase Database Webhook. **(c) Static export** is the weakest fit: no ISR, no `use cache`, and a full rebuild/deploy on every product edit.

### Cited Findings
- `revalidateTag` "can be called in Server Functions and Route Handlers" and "cannot be called in Client Components or Proxy." — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- `updateTag` is a new Server Actions-only API with "read-your-writes" semantics: it expires and refreshes data in the same request. In a same-app design, a desk "Save product" Server Action can call it directly. — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- When the invalidation comes from outside a Server Action, e.g. "a webhook or another service calling a Route Handler", `updateTag` is unavailable. Use `revalidateTag(tag, { expire: 0 })` instead. This is the separate-site case. — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- Next.js 16 deprecates the `middleware` filename and renames it `proxy`. The proxy runtime is `nodejs` and cannot be configured; "The `edge` runtime is **NOT** supported in `proxy`." — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- "Proxy won't be executed for on-demand ISR requests." Rewrites and logic in Proxy are not applied, so revalidate the exact path. — [Next.js ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
- CVE-2025-29927 (CVSS 9.1, CWE-285) let a crafted `x-middleware-subrequest` header skip Next.js middleware checks. Fixed in 15.2.3 / 14.2.25 among other versions. Remediation advice is to upgrade and "implement fallback access controls at the route/controller level"; middleware "should supplement, not replace" security closer to the data. — [NVD](https://nvd.nist.gov/vuln/detail/CVE-2025-29927); [Fastly](https://fastly.com/blog/cve-2025-29927-authorization-bypass-in-next-js); [Zscaler](https://zscaler.com/blogs/security-research/cve-2025-29927-next-js-middleware-authorization-bypass-flaw); [OffSec](https://offsec.com/blog/cve-2025-29927)
- Server Actions have a built-in CSRF check: Next.js compares the `Origin` header host to `x-forwarded-host`/`host`. However, "Requests without an `Origin` header bypass this comparison." — [Next.js serverActions config](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)
- Next.js 16 offers a `taint` API "to prevent accidentally passing sensitive server values to Client Components." This is relevant when admin and public code share an app and rows contain internal prices. — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- Static export: ISR is "not supported when creating a Static Export", and `use cache` is listed as "No" for static export. — [Next.js ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration); [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Supabase keys: publishable keys (`sb_publishable_…`) are "safe to ship in browsers" and are limited by RLS (they run as the `anon` role). Secret keys (`sb_secret_…`) bypass RLS (`service_role` has `BYPASSRLS`) and must stay on the backend. A secret key sent from a browser User-Agent gets HTTP 401. — [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)
- Supabase is "deprecating the `anon` and `service_role` keys in early 2027". New builds should use publishable/secret keys from day one. — [Supabase API keys](https://supabase.com/docs/guides/api/api-keys)
- Rebuild cost on static hosts: Netlify charges 15 credits per production deploy, and the Free plan has a 300-credit limit. — [Netlify pricing](https://www.netlify.com/pricing/)
- Vercel Hobby allows 100 deployments/day; Pro allows 6,000. — [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)

### Inferences
- **Option (a), same app.** Pros: one deploy, one codebase, one bill. Desk Server Actions call `updateTag('products')` / `updateTag('product-<slug>')` for instant freshness, so there is no webhook to maintain. Draft preview is easy (see Q2). Cons: the public site shares a runtime with admin code and the Supabase secret key. A bug or missing auth check in any Server Action is internet-reachable. Mitigations:
  - Auth-check every admin Server Action and Route Handler itself; proxy only redirects.
  - Read public data via a separate publishable-key client against a public-only view (Q3), so public pages cannot select internal columns even by mistake.
  - Use `taint` on internal price fields.
  - Optionally put the desk on a subdomain (`hub.`) with `allowedOrigins` left at default.
- **Option (b), separate site.** Pros: the public bundle/server holds only the publishable key (plus, optionally, a narrowly scoped secret for lead inserts). An admin compromise does not touch the public deploy, and the reverse holds too. Cons: two deploys to maintain. Cache freshness depends on a Supabase Database Webhook → `/api/revalidate` Route Handler (Q2), which adds a shared secret and has failure modes (no documented retries).
- **Option (c), static.** Only sensible if the catalogue changes rarely and the owner accepts "publish = trigger a deploy hook and wait for the build". It adds deploy-credit cost on Netlify and loses on-demand freshness. A static site also cannot host the enquiry Server Action, which would need a separate function anyway. Not recommended.
- **SEO:** all three produce server-rendered/prerendered HTML, so SEO parity is roughly equal. (a) and (b) add on-demand freshness and `generateSitemaps`. Note that in v16 the `id` passed to sitemap functions is a Promise.

### Gaps
- No official Next.js guidance was found on recommended layouts for "admin + public in one app" beyond route groups/proxy. The pattern recommendation is inference.
- Exact affected version ranges for CVE-2025-29927 differ between sources (Fastly vs JFrog on 13.x). Irrelevant if on 16.x, but noted.

---

## 2. Keeping pages fresh: ISR, `revalidate`, `revalidateTag`/`revalidatePath`, `use cache`/`cacheTag` (Next.js 16), triggered from Supabase webhooks

### Takeaway
On Next.js 16, wrap Supabase reads in `'use cache'` functions with `cacheTag('products')`, `cacheTag('product-<slug>')` and `cacheLife('max'` or `'days')`. Invalidate in one of two ways:
- In a desk Server Action, call `updateTag()`. This needs the same app.
- From a Supabase Database Webhook hitting a Route Handler, call `revalidateTag(tag, { expire: 0 })` or `revalidateTag(tag, 'max')`.

The single-argument `revalidateTag(tag)` is **deprecated**. `use cache` requires `cacheComponents: true`. On serverless/Cloudflare, runtime cache persistence depends on the platform's cache handler.

### Cited Findings
**Next.js caching APIs**
- `revalidateTag(tag: string, profile: string | { expire?: number }): void`. `profile="max"` is recommended: a one-year stale-while-revalidate window. `{ expire: 0 }` means a blocking revalidate on the next request. — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- "The single-argument form `revalidateTag(tag)` is deprecated… may be removed in a future version." Calling it with no second argument behaves like `{ expire: 0 }`. — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag); [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- "A revalidation is triggered by a request, not by the `revalidateTag` call, so pages using the tag revalidate as they are visited rather than all at once." — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- Route Handler calls invalidate server-side cached data "without immediately refreshing an open page's client cache." — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)
- Tags are case-sensitive, at most 256 characters. Longer tags are never assigned, so revalidating them silently does nothing. — [Next.js revalidateTag](https://nextjs.org/docs/app/api-reference/functions/revalidateTag)

**`use cache`, `cacheTag`, `cacheLife`**
- `use cache` was stabilized in v16.0.0 and is enabled via `cacheComponents: true` in `next.config.ts`. It was introduced as experimental in v15. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- `cacheLife` and `cacheTag` are stable in 16. Drop the `unstable_` prefix. The `experimental.dynamicIO` and `experimental.useCache` flags were removed in favour of top-level `cacheComponents`. — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- Enabling `cacheComponents` "is not a rename-only change: it can surface build errors for uncached data outside of `<Suspense>`." — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)
- Default `cacheLife` profile when omitted: stale 5 min (client), revalidate 15 min (server), expire never. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Cached functions "cannot access runtime APIs like `cookies()`, `headers()`, or `searchParams`". The restriction follows the call stack. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Runtime caching with the default in-memory handler: on serverless, "Cache entries typically don't persist across requests… Build-time caching works normally." Some hosts "do not store `use cache` output at runtime". `'use cache: remote'` uses a platform cache handler "and typically incurs platform fees." — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Cache keys include a hash of the cached module and the Next.js version, so a redeploy or upgrade invalidates entries. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Draft Mode: "all cached functions and components re-execute on every request, and results are not saved." `draftMode().isEnabled` can be read inside `use cache`. This allows previewing unpublished products. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)
- Next.js 16 also adds `refresh()` from `next/cache`, which refreshes the client router from a Server Action. — [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)

**ISR without Cache Components**
- `export const revalidate = N` plus `generateStaticParams` still works. Unknown slugs are generated on demand unless `dynamicParams` is changed. — [Next.js ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
- For DB/ORM reads without `fetch`, the ISR guide still shows `unstable_cache(fn, keys, { revalidate, tags })`. — [Next.js ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
- ISR caveats:
  - Node.js runtime only.
  - On self-host with multiple instances, "the default file-system cache is per-instance. On-demand revalidation only invalidates the instance that receives the call."
  - Background regeneration counts as extra compute on per-request-billed platforms.
  - The `x-nextjs-cache` header shows HIT/STALE/MISS/REVALIDATED.
  - If revalidation throws, the last good page keeps being served.

  — [Next.js ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration)

**Supabase Database Webhooks**
- Webhooks wrap DB triggers using `pg_net`, which is asynchronous, so requests don't block writes. They fire *after* the row change, on `INSERT`/`UPDATE`/`DELETE`. — [Supabase Database Webhooks](https://supabase.com/docs/guides/database/webhooks)
- Payload fields: `type`, `table`, `schema`, `record`, `old_record`. For an INSERT, `old_record` is null; for a DELETE, `record` is null. — [Supabase Database Webhooks](https://supabase.com/docs/guides/database/webhooks)
- Security caveats: the secret header "is visible to anyone who can read the trigger SQL". Any login-capable role can read it while queued in `net.http_request_queue`. The recommended migration pattern stores the URL/secret in Supabase Vault and reads it from a `security definer` trigger function. — [Supabase Database Webhooks](https://supabase.com/docs/guides/database/webhooks)
- The page does not document a default timeout or retries. Its SQL example passes `'1000'` (ms) as the timeout. Call history lives in the `net` schema. — [Supabase Database Webhooks](https://supabase.com/docs/guides/database/webhooks)

**OpenNext on Cloudflare caching**
- On-demand `revalidateTag`/`revalidatePath` needs a **Tag Cache**: D1 `d1NextTagCache`, or sharded Durable Objects for higher load. Recommended small-site config: `incrementalCache: r2IncrementalCache, queue: doQueue, tagCache: d1NextTagCache`. — [OpenNext Cloudflare caching](https://opennext.js.org/cloudflare/caching)
- KV is "not recommended… because it is eventually consistent." The static-assets cache does not support revalidation. — [OpenNext Cloudflare caching](https://opennext.js.org/cloudflare/caching)
- With Next.js 16+, `bypassTagCacheOnCacheHit` "is not compatible with stale-while-revalidate invalidations" (any `revalidateTag` other than `expire: 0`). — [OpenNext Cloudflare caching](https://opennext.js.org/cloudflare/caching)
- CDN cache purge needs a zone (custom domain) and `CACHE_PURGE_API_TOKEN`/`CACHE_PURGE_ZONE_ID`. It runs only on `revalidateTag`/`revalidatePath`, not time-based ISR. — [OpenNext Cloudflare caching](https://opennext.js.org/cloudflare/caching)
- OpenNext lists Composable Caching (`'use cache'`) and PPR as supported. Node middleware/`proxy.ts` has had "experimental support since `@opennextjs/cloudflare` 1.20.3". — [OpenNext Cloudflare](https://opennext.js.org/cloudflare)

### Inferences
**Recommended pattern on Next 16 with `cacheComponents: true`**
- In `lib/catalog.ts`:
  - `getProduct(slug)`: `'use cache'; cacheLife('days'); cacheTag('products', 'product-'+slug)`.
  - `getCategory(cat)`: same, with tag `'category-'+cat`.
- Use a **plain `@supabase/supabase-js` client created with the publishable key inside the cached function**. Do not use the cookie-reading `@supabase/ssr` server client, which would violate the `cookies()` restriction.
- `cacheLife('days')` is a safety net: if a webhook is lost, pages self-heal within a day.

**Same-app desk**
- The product save Server Action calls `updateTag('product-'+slug)`, `updateTag('category-'+cat)` and `updateTag('products')`. On slug change, also invalidate the old slug.

**Separate site**
- Webhook on `public.products`, all three events, POSTs to `https://site/api/revalidate` with header `x-revalidate-secret`.
- The Route Handler:
  1. Checks the secret (constant-time compare).
  2. Derives tags from both `record` and `old_record`. This covers slug renames, unpublishes (`published` true→false) and deletes.
  3. Calls `revalidateTag(t, { expire: 0 })` for unpublish/delete, so a withdrawn product disappears immediately, and `revalidateTag(t, 'max')` for edits.
- On OpenNext, prefer `{ expire: 0 }` everywhere, or keep `bypassTagCacheOnCacheHit` off. Use a custom domain so purge works.

**Tag hygiene**
- Use slug- or id-based tags (`product-<uuid>`) to avoid the 256-character limit and case issues. id-based tags survive slug renames.

### Gaps
- Supabase docs do not state whether failed webhook calls are retried. Assume no retries; `pg_net` is fire-and-forget per the docs' framing. A periodic `cacheLife` fallback or a nightly "revalidate all" cron is prudent. Unverified.
- Vercel's exact runtime persistence for `'use cache'` (default vs remote handler) on Vercel itself was not checked in this session.
- The page "ISR with Cache Components" exists ([link referenced from ISR guide](https://nextjs.org/docs/app/guides/incremental-static-regeneration-cache-components)) but was not fetched.

---

## 3. Data model for a public catalogue and Supabase RLS / views that expose only public fields

### Takeaway
Keep **one internal `products` table** as the source of truth, holding internal price, sample price, cost and notes. Expose the website only through **row filtering** (`status = 'published'`) **and column filtering**. The safest low-maintenance pattern: revoke `anon` on base tables and give `anon` a narrow public view or table. A `security_invoker` view alone does not hide columns if `anon` can also select the base table. Child tables cover MOQ tiers, images, certificates (with verification URL and expiry) and translations.

### Cited Findings
- Enable RLS on every table in an exposed schema. Policies alone don't remove default grants, so `revoke all on table … from anon, authenticated;` and re-grant only what is needed. — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Public-read pattern: `create policy … for select to anon, authenticated using ( true );`. Always name the role with `to`, because without it the policy applies to `public` (which includes `anon`). `anon` also needs a `select` grant. — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- "Views bypass RLS by default because they're usually created as the `postgres` user." On Postgres 15+ use `create view … with(security_invoker = true)`. On older versions, revoke anon access or put the view in an unexposed schema. — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- "A security definer function in an exposed schema is callable over the Data API with the creator's privileges." Never put one in an exposed schema. Set `search_path = ''` and schema-qualify names. — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Performance:
  - Index every column a policy filters on.
  - A partial index whose predicate matches the policy (e.g. `not is_archived`) can be used.
  - Wrap `auth.uid()` as `(select auth.uid())` for initPlan caching.

  — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- Supabase has a separate Column Level Security guide. The RLS page itself only shows table-level grants. — [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
- With the publishable key, requests run as `anon`. Once RLS is on, the API returns no data until policies exist. — [Supabase API keys](https://supabase.com/docs/guides/api/api-keys); [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

### Inferences
**Suggested schema (illustrative, not from a source)**

`products` (internal, RLS on, no anon grant):
- Identity and publishing: `id uuid`, `slug text unique`, `status text check in ('draft','published','archived')`, `published_at`.
- Category: `category text check in ('clothing','hosiery','uniforms_teamwear','motorbike_suits','medical_tools')`, `subcategory`.
- Public content: `name`, `short_description`, `description_md`.
- Specs: `fabric`, `composition`, `gsm int`, `sizes text[]`, `colours jsonb` (`[{name, hex, pantone}]`).
- Terms: `moq int`, `moq_unit` ('pcs/colour/style'), `lead_time_sample_days`, `lead_time_bulk_days_min/max`, `customisation text[]` (e.g. sublimation, embroidery, private label).
- Internal only: `internal_price`, `sample_price`, `cost`, `internal_notes`.
- Housekeeping: `updated_at`.

`product_moq_tiers(product_id, min_qty, max_qty, lead_time_days, public_price_band text null)`.
- Show tiers publicly as quantity/lead-time only, or a band like "price on request". Never expose internal unit prices.

`certificates(id, type, standard, issuer, cert_number, verify_url, valid_from, expires_at, file_path, is_public)`, plus a `product_certificates` join table. The type examples are OEKO-TEX, ISO 9001, ISO 13485, CE/EN 17092 for motorbike suits, and FDA/CE for medical tools.
- The public view should hide certs where `expires_at < now()`, or flag them "expired". This avoids advertising lapsed certification, which is a real compliance risk for medical tools and PPE.
- A desk "expiring in 60 days" alert reuses the existing Follow-Ups idea.

`product_images(product_id, storage_path, alt_text, sort, is_primary, width, height)`.

**Translations**
- With 1–2 extra locales (e.g. de, sv, fr for Scandinavia/Europe), per-locale columns are simplest for the owner to edit (`name_de`, `description_de`).
- With more locales, or for a CMS-like UI, use a `product_translations(product_id, locale, name, short_description, description_md, slug)` table keyed `(product_id, locale)`. The public view `LEFT JOIN`s it with a fallback to English.
- jsonb per-field (`name: {"en":…, "de":…}`) is a middle ground but is harder to validate.

**Exposure pattern, in order of safety and simplicity**
1. **Recommended.** Create a `public_products` view selecting only public columns `where status='published'`, with joined primary image, MOQ tiers and non-expired public certs. Create it with `security_invoker = true`. Grant `anon` select on the view.
   - Because security-invoker views check the base table's privileges and RLS, `anon` also needs select on the base table's public columns. Use a column-level grant (`grant select (id, slug, name, …) on products to anon`) plus an RLS policy `to anon using (status = 'published')`.
   - Then even a direct `/rest/v1/products?select=internal_price` call is refused.
2. **Simplest alternative.** Read the catalogue **server-side only** with the secret key and an explicit column list, never exposing Supabase to the browser.
   - This is safe only while no code path passes whole rows to Client Components. `taint` helps.
   - It also loses the defence-in-depth of DB-level column hiding.
3. **Belt and braces.** A trigger copies published rows into a `catalog_public` table that has no private columns at all. Anon gets `select` on that table only. It needs no column-level grants, at the cost of a sync trigger.
- Avoid the default (definer-rights) view in the exposed `public` schema unless anon is revoked on the base table. It works, but it bypasses RLS and is easy to misconfigure later.

**Indexes:** `(status, category)`, `slug`, and a partial index `where status='published'` matching the policy.

### Gaps
- The Supabase Column Level Security guide was not fetched. Exact behaviour of column grants combined with `security_invoker` views via PostgREST should be tested before relying on pattern 1.
- Whether Supabase's database linter flags definer-rights views as errors was not verified in this session.
- No authoritative source was found on B2B apparel catalogue field conventions (e.g. GSM, MOQ per colour). The schema is engineering inference.

---

## 4. Images: Supabase Storage transformations vs Next/Image (Vercel) vs Cloudflare Images — costs and limits

### Takeaway
Supabase image transformations are **Pro-only**: 100 origin images included, then $5 per 1,000. Vercel Image Optimization (Hobby 5K transformations/month; Pro $0.05/1K) and Cloudflare Images (5,000 unique transformations/month free, then $0.50/1K) are both cheap at catalogue scale. The cheapest, most predictable option for a few hundred products: **resize once at upload time** (in the desk) to 2–3 WebP widths, store them in a public Supabase bucket, and serve them with `next/image` `unoptimized` or a pass-through loader.

### Cited Findings
**Supabase**
- Image transformations are on Pro and above. Pro/Team include 100 origin images per billing cycle; overage is $5 per 1,000 origin images. — [Supabase image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations); [Supabase pricing](https://supabase.com/pricing)
- Free plan: "Not included". — [Supabase pricing](https://supabase.com/pricing)
- Limits: width/height 1–3000 px, source ≤ 50 MB, ≤ 110 MP. Options are `resize` (`cover` default, `contain`, `fill`) and `quality` 20–100 (default 80). — [Supabase image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations)
- Automatic WebP when the client supports it. AVIF is "coming in the near future". Use `format=origin` to keep the original format. — [Supabase image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations)
- Next.js integration uses a custom loader: `images.loader: 'custom'`, `loaderFile: './supabase-image-loader.js'`, building `https://<project>.supabase.co/storage/v1/render/image/public/<src>?width=…&quality=…`. — [Supabase image transformations](https://supabase.com/docs/guides/storage/serving/image-transformations)
- Storage quotas:
  - Free: 1 GB storage, 5 GB egress (uncached) plus 5 GB cached egress.
  - Pro: 100 GB storage (then $0.0213/GB) and 250 GB egress (then $0.09/GB uncached, $0.03/GB cached).

  — [Supabase pricing](https://supabase.com/pricing)

**Vercel Image Optimization**
- Hobby: 5K transformations/month, 300K cache reads, 100K cache writes. — [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines); [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- Pro on-demand: $0.05 per 1K transformations, $0.40 per 1M cache reads, $4.00 per 1M cache writes. — [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)

**Cloudflare Images**
- 5,000 unique transformations/month free. Paid: $0.50 / 1,000 unique transformations, $5 / 100,000 images stored, $1 / 100,000 images delivered. Stored images require a paid plan. — [Cloudflare Images pricing](https://developers.cloudflare.com/images/pricing/)
- OpenNext lists image optimization as supported, with a guide for Cloudflare Images. — [OpenNext Cloudflare](https://opennext.js.org/cloudflare)

**Next.js 16 `next/image` breaking changes**
- `images.qualities` now defaults to `[75]`; other `q` values return 400 on direct requests.
- `minimumCacheTTL` default changed from 60 s to 4 hours.
- `images.domains` is deprecated; use `remotePatterns`.
- Local-IP optimization is blocked by default.
- `maximumRedirects` defaults to 3.
- Local images with query strings need `localPatterns.search`.

— [Next.js 16 upgrade guide](https://nextjs.org/docs/app/guides/upgrading/version-16)

### Inferences
**Rough sizing (arithmetic from the cited rates, not a quote):** 200 products × 5 photos = 1,000 origin images.
- Supabase Pro: about 900 over the included 100 → about $4.50/month, provided all source images are transformed within a cycle.
- Cloudflare Images: 1,000 images × about 4 widths ≈ 4,000 unique transformations, inside the free 5,000.
- Vercel Hobby: similar, but Hobby is non-commercial (Q7).

**Recommendation**
- In the desk upload flow, generate WebP at 480/960/1600 px (browser-side canvas, or a one-off Edge Function). Store them in a public `catalog-images` bucket. Use `next/image` with a loader that picks the nearest pre-made width.
- This gives zero transformation fees on any host, is cacheable forever (immutable filenames), and works on Supabase Free.
- If the desk is on Cloudflare, Cloudflare Images via the OpenNext image config is the next-cheapest "no-code" choice.

**Tech packs and certificate PDFs** belong in a **private** bucket, not the public image bucket (Q5).

### Gaps
- Supabase's page does not describe CDN caching/Smart CDN behaviour for transformed images. Cached vs uncached egress rates differ ($0.03 vs $0.09/GB on Pro), but which requests count as "cached" was not verified.
- No current Vercel figure was found for how many "transformations" a single `next/image` src generates across device widths. The sizing above assumes about 4–5 widths per image.

---

## 5. Enquiry/quote/sample form → CRM lead (Server Actions/route handlers, uploads, spam, notifications, GDPR, product linkage)

### Takeaway
Use a **Server Action** that does five things in order: validates input with zod, verifies a **Cloudflare Turnstile** token server-side, applies a rate limit, inserts an `enquiries` row server-side, and records consent. Upload tech packs **directly from the browser to a private Supabase bucket via a signed upload URL**: Server Action bodies are capped at 1 MB by default, and signed upload URLs last 2 hours. Notify the owner and auto-reply via a Database Webhook → Edge Function sending email (e.g. Resend). WhatsApp owner alerts are possible but need an approved template and per-message fees outside a 24-hour window.

### Cited Findings
**Server Actions**
- Default Server Action request body limit is **1 MB**. It is configurable via `experimental.serverActions.bodySizeLimit` (still experimental), and the limit includes multipart overhead. — [Next.js serverActions config](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)
- CSRF: `Origin` host is compared to the host; requests lacking `Origin` bypass the comparison. — [Next.js serverActions config](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions)

**Signed upload URLs and Storage access control**
- `createSignedUploadUrl(path)` creates a URL that lets a client upload "without further authentication". It is valid for **2 hours**. Example: `supabase.storage.from('avatars').createSignedUploadUrl('folder/cat.jpg')`. — [Supabase createSignedUploadUrl](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl)
- Storage "denies every file operation until a policy on the `storage.objects` table allows it". Uploads use an `insert` policy. Secret-key requests "skip every policy". — [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- A public bucket "exposes every file to anyone who has the path", so use private buckets for per-user files. Signed URLs skip policy checks until expiry. — [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- Upload size: on Free, the global limit "can't exceed 50 MB". Pro can go to 500 GB. Per-bucket limits can't exceed the global one. Buckets can restrict allowed file types. — [Supabase file limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

**Cloudflare Turnstile**
- Server-side check: `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret`, `response`, optional `remoteip` and `idempotency_key`. Tokens are valid **300 seconds** and are single-use; replays return `timeout-or-duplicate`. — [Turnstile server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- "The client-side widget alone does not protect your forms." The secret must stay on the backend. — [Turnstile server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)
- Turnstile Free: up to 20 widgets, unlimited challenges, 10 hostnames per widget, no cost. — [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/)

**Rate limiting (Cloudflare)**
- The Workers Rate Limiting binding is configured in `wrangler.toml` `[[ratelimits]]` with `limit` and `period` (must be 10 or 60 s), and used as `env.MY_RATE_LIMITER.limit({ key })`.
- Counts are "eventually consistent" and enforced per Cloudflare location. Use Durable Objects for a strict global limit.

— [Workers Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

**Notifications**
- Database Webhooks can call Supabase Edge Functions, with a secret header added in the dashboard. — [Supabase Database Webhooks](https://supabase.com/docs/guides/database/webhooks)
- Edge Function invocations: Free 500,000 included; Pro 2 million, then $2 per million. — [Supabase pricing](https://supabase.com/pricing)
- Resend: Free 3,000 emails/month, 100/day, 3 domains. Pro $20/month for 50,000 emails. — [Resend pricing](https://resend.com/pricing)
- WhatsApp Business Platform pricing has been **per-message** since July 1, 2025 (conversation pricing deprecated):
  - Outside the 24-hour customer-service window, only template messages (marketing/utility/authentication) can be sent.
  - From Oct 1, 2026, utility templates sent inside an open window are charged at the published rates.
  - Each number gets 1,000 free service messages/month, then charges apply.
  - Messages may only go to users who opted in.

  — [WhatsApp pricing](https://developers.facebook.com/docs/whatsapp/pricing)

**GDPR principles**
- Purpose limitation (Art 5(1)(b)), data minimisation (5(1)(c)), storage limitation (5(1)(e): "no longer than is necessary"), and accountability (5(2): the controller must "be able to demonstrate compliance"). — [GDPR Art. 5](https://gdpr-info.eu/art-5-gdpr/)

### Inferences
**Suggested `enquiries` table**
- Identity and routing: `id`, `created_at`, `type` ('quote','sample','general').
- Contact: `company`, `contact_name`, `email`, `phone`, `whatsapp_opt_in bool`, `country`, `market` (derived), `website`, `business_type` (boutique/retailer/brand/club/distributor).
- Request: `message`, `quantities jsonb`, `target_price_band?`, `target_delivery_date?`.
- Linkage: `product_ids uuid[]`, `viewed_product_ids uuid[]`, `attachment_paths text[]`.
- Consent: `consent_privacy bool`, `consent_marketing bool`, `consent_text_version`, `consent_at`.
- Provenance: `ip_hash`, `user_agent`, `utm jsonb`, `referrer`, `locale`.
- CRM link: `status` ('new','converted','spam'), `contact_id` (FK to the desk's contacts once triaged).
- RLS: no anon access at all. Inserts happen server-side with the secret key inside the Server Action, so the publishable key can never read leads.

**Flow**
1. The product page has "Add to enquiry". It keeps a list of product ids in localStorage and also tracks recently viewed ids.
2. The form shows Turnstile and a hidden honeypot field (e.g. `company_website2`; reject if filled), and records a time-to-submit check (reject if under 3 s).
3. For an attachment, the browser calls a Server Action `getUploadUrl(fileName, size, mime)`. That action rate-limits by IP and validates the MIME allowlist (pdf, ai, png, jpg, zip) and size (≤ 20 MB). It then returns `createSignedUploadUrl('enquiries/<uuid>/<safe-name>')` on a **private** `tech-packs` bucket. The browser uploads with `uploadToSignedUrl`.
4. Submit Server Action:
   - Verify Turnstile (a single token, consumed once here; the upload step relies on rate limiting instead).
   - Apply the rate limit: CF binding if on Workers, or a Postgres check of "≤ 5 enquiries per ip_hash per hour".
   - Validate with zod and check that attachment paths start with the issued prefix.
   - Insert into `enquiries`.
   - Upsert into the CRM `contacts` table by email (`source='Website enquiry'`, `status='New'`, `priority='Warm'`), and add an `activity` row. This maps directly onto the existing VOID HUB contacts/activity tables.
5. A Database Webhook on `enquiries` INSERT calls an Edge Function that:
   - emails the owner a summary plus 7-day signed download links to attachments;
   - sends the buyer an auto-reply ("we reply within 1 business day", a line-sheet PDF link, the sample policy) via Resend from a verified domain;
   - optionally sends a WhatsApp **utility template** to the owner's number (requires Meta Business verification, template approval and per-message fees). For a non-technical owner, a free Telegram bot or email-to-phone push is lower friction. This is inference; Telegram pricing was not checked.
6. GDPR:
   - Show a privacy-notice link and a **separate, unticked** marketing checkbox. Store `consent_text_version` and a timestamp to demonstrate compliance (Art 5(2)).
   - Collect only fields needed to quote (5(1)(c)).
   - Run a scheduled job (pg_cron or a Cloudflare cron) that deletes or anonymises unconverted enquiries and their attachments after e.g. 24 months (5(1)(e)), with the period stated in the privacy notice.
   - Outreach emails sent from the desk to EU/UK B2B contacts also need an unsubscribe path. The desk already has an `Opt-Out` status.

**Lead quality signals:** record which products were viewed and added, plus UTM source. The desk can show "Enquired about: Motorbike suit MS-201 (2 colours, 300 pcs)" and auto-set priority: `Hot` if quantity ≥ MOQ and a delivery date is given.

### Gaps
- `uploadToSignedUrl` signature and options (e.g. `upsert`) were not shown on the fetched reference page. Verify against the current supabase-js docs.
- Pricing/availability of the Cloudflare Workers Rate Limiting binding on the Free plan was not stated on the fetched page.
- WhatsApp per-message rates for Pakistan (+92) recipients were not fetched. Rates vary by country.
- No legal source on lawful basis (consent vs legitimate interest) for B2B enquiry follow-up under GDPR, UK PECR or ePrivacy was fetched. Only Art. 5 principles are cited. The report should advise checking ICO/EDPB guidance for marketing to sole traders vs corporate subscribers.
- Honeypot and time-to-submit heuristics have no authoritative source; they are common practice, stated as inference.

---

## 6. PDF line sheet / catalogue generation from the same data

### Takeaway
Generating a PDF line sheet from the Products table is worth it for B2B buyers if it is **cheap to run**. `@react-pdf/renderer` in a Route Handler (no headless browser) is the lowest-cost path. Headless Chrome via Cloudflare Browser Rendering is viable for pixel-perfect HTML-to-PDF and fits the free and paid allowances at low volume. Generate on publish or on demand, then cache.

### Cited Findings
**react-pdf**
- Before Next.js 14.1.1, App Router could crash with `TypeError: ba.Component is not a constructor`. Fix by upgrading or adding `@react-pdf/renderer` to external packages. — [react-pdf compatibility](https://react-pdf.org/compatibility)
- React 19 is supported since react-pdf v4.1.0. — [react-pdf v4 compatibility](https://react-pdf.org/docs/v4/compatibility)
- Current Next.js has a top-level `serverExternalPackages` option, which opts a package out of Server Component/Route Handler bundling. — [Next.js serverExternalPackages](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverExternalPackages)
- A community guide shows a Route Handler calling `renderToBuffer(<Doc/>)` and returning `new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'application/pdf' } })`. — [skills.sh react-pdf-pro (community)](https://skills.sh/clownnvd/claude-code-skills/react-pdf-pro)
- A community comparison article contrasts Puppeteer and react-pdf in production. Its content was not fetched; listed for the writer's reference only. — [DEV Community comparison](https://dev.to/iurii_rogulia/pdf-generation-on-the-server-puppeteer-vs-react-pdfrenderer-a-production-comparison-44cg)

**Cloudflare Browser Rendering**
- Workers Free: 10 minutes/day, 3 concurrent browsers.
- Workers Paid: 10 hours/month included, then $0.09/hour; 10 concurrent browsers, then $2.00 per extra browser.

— [Cloudflare Browser Rendering pricing](https://developers.cloudflare.com/browser-rendering/pricing/)

### Inferences
**What and how**
- Build `/catalogue/[category].pdf` and `/catalogue/all.pdf` as Route Handlers. They read the same `public_products` view, so internal prices can never leak.
- Render with `@react-pdf/renderer`: cover, category pages, product grid with image, MOQ, sizes, GSM, certs, QR code back to the product URL.
- Cache with `'use cache'` + `cacheTag('products')`. Because the cached function must return serializable data, return a base64 string or Uint8Array; TypedArrays are listed as supported. The PDF regenerates on the same invalidation as the pages.
- Alternatively, an Edge Function writes the PDF to Storage on each publish and the site links to a stable URL.

**Where it runs**
- On Cloudflare Workers, check that react-pdf's font/image loading works under `nodejs_compat` and fits CPU limits. Workers Free has a 10 ms CPU per invocation limit, so a multi-page PDF render likely needs Workers Paid or pre-generation. Untested inference.
- Puppeteer on Vercel/Lambda needs a slim Chromium build and large function size. On Cloudflare, Browser Rendering avoids bundling Chromium, and a weekly catalogue regen fits the free 10 min/day.

**Worth it?** Yes, as a "Download line sheet" CTA. It doubles as an email attachment/link from the desk's outreach templates, with a merge-tag link to the market-specific PDF. Keep it to one template to limit maintenance.

### Gaps
- No official Next.js example combining `renderToBuffer` with a Route Handler was found. The pattern rests on a community guide.
- Whether `@react-pdf/renderer` runs on Cloudflare Workers via OpenNext was not verified. No source was found.
- Browser Rendering's PDF endpoint was not confirmed on the pricing page, which does not mention PDF.

---

## 7. Hosting costs and limits (Vercel, Cloudflare Workers/OpenNext, Netlify, Supabase Free vs Pro): cheapest reliable commercial setup

### Takeaway
**Vercel Hobby is personal/non-commercial only**, so a manufacturer's catalogue needs Vercel Pro ($20 per developer seat/month). **Cloudflare Workers + OpenNext** is the cheapest commercial-safe Next.js host: Free tier exists, Paid is $5/month, static asset requests are free, and egress is free. It also matches VOID HUB's existing Cloudflare footprint. **Supabase Free pauses after 1 week of inactivity** and has no backups, so for a lead-capturing business system **Supabase Pro ($25/month) is the reliable choice**.

Cheapest reliable stack: **~$30/month** (Cloudflare Workers Paid $5 + Supabase Pro $25). The Vercel equivalent is ~$45/month (Vercel Pro $20 + Supabase Pro $25), before usage overages.

### Cited Findings
**Vercel**
- Terms §4: "You shall only use the Services under a Hobby plan for your personal or non-commercial use." The Terms give no further definition of "commercial". — [Vercel Terms](https://vercel.com/legal/terms)
- Vercel docs also describe Hobby as restricted to non-commercial personal use, with all commercial usage requiring Pro or Enterprise. Community threads show ambiguity for internal tools, but a public business catalogue is plainly commercial. — [Vercel fair use policy (via search)](https://vercel.com/docs/v2/platform/fair-use-policy); [Vercel community examples](https://community.vercel.com/t/is-hobby-permitted-for-a-small-internal-reservation-app-with-2-3-users/51169)
- Hobby included usage: 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer, 1M CDN requests, 1M function invocations, 4 CPU-hrs Active CPU, 360 GB-hrs memory, 5K image transformations. — [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- "Vercel can pause a Hobby team that exceeds its included usage limits". Typically you must wait 30 days, and a paused team "doesn't resume on its own". — [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)
- Pro: "Developer seats cost **$20 per user / month**, while Viewer seats are free". — [Vercel Hobby (upgrade section)](https://vercel.com/docs/plans/hobby)
- Pro has spend management and email support. Pro overage examples: $0.60/1M function invocations, Active CPU from $0.128/hr. — [Vercel Hobby](https://vercel.com/docs/plans/hobby); [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)

**Cloudflare Workers**
- Free: 100,000 requests/day, 10 ms CPU per invocation.
- Paid: $5/account/month, 10M requests/month (+$0.30/M), 30M CPU-ms (+$0.02/M CPU-ms), up to 5 min CPU per invocation.
- "Requests to static assets are free and unlimited". No egress charges on Paid.
- "All Pages Functions are billed as Workers."

— [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

**Cloudflare storage used by OpenNext caching**
- R2 Free: 10 GB-month storage, 1M Class A ops, 10M Class B ops, free egress. The R2 storage rate "is scheduled to rise on January 1, 2027".
- D1 Free: 5M rows read/day, 100k rows written/day, 5 GB storage.

— [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)

**OpenNext on Cloudflare**
- Supports "All minor and patch versions of Next.js 16 and the latest minor of Next.js 15". Next.js 14 is no longer supported.
- Worker size limit "is 64 MiB on both the Workers Free and Workers Paid plans" (uncompressed).
- `@cloudflare/next-on-pages` "only supports the 'Edge' runtime"; OpenNext uses Node.js.

— [OpenNext Cloudflare](https://opennext.js.org/cloudflare)

**Netlify**
- Free $0 with a 300-credit limit; Personal $9/month for 1,000 credits; Pro $20/month for 3,000 credits.
- Credits are consumed at: production deploy 15 credits, bandwidth 20 credits/GB, web requests 2 credits/10k, compute 10 credits/GB-hr.

— [Netlify pricing](https://www.netlify.com/pricing/)

**Supabase**
- Free: $0, 500 MB DB, 5 GB egress, 1 GB storage, no image transforms, "Paused after 1 week of inactivity", 2 active projects, no daily backups.
- Pro: from $25/month, 8 GB disk, 250 GB egress, 100 GB storage, daily backups kept 7 days, never paused, spend cap on by default, $10/month compute credits (one Micro instance).

— [Supabase pricing](https://supabase.com/pricing)

### Inferences
**Recommended low-cost commercial stack**
- Next.js 16 on Cloudflare Workers via `@opennextjs/cloudflare`, on Workers Paid ($5). The 10 ms CPU cap on Free is likely too tight for uncached SSR renders and PDF generation.
- R2 incremental cache plus D1 tag cache (both well inside free allowances at this scale). Custom domain on Cloudflare DNS for cache purge.
- Turnstile (free).
- Supabase Pro ($25), with spend cap left on.
- Resend Free (3,000/month), which is ample for enquiry alerts and auto-replies.
- **Total ≈ $30/month + domain.** This also keeps the existing VOID HUB Cloudflare account and Gmail-API outreach in one place.

**Netlify Free** caps at 300 credits. That equals 20 production deploys with no traffic, or 15 GB bandwidth. Rebuild-on-change (option c) would burn credits fast. Not recommended for this use.

**Vercel** is the lowest-friction Next.js host (zero adapter config, first-party `use cache`/ISR support), but only at Pro, about $20/month more than Cloudflare. Choose it if the developer values DX over $15–20/month.

**Supabase Free risks for a business**
- Weekly pausing would break the public catalogue and silently drop enquiries if the desk isn't used for a week.
- No backups of CRM data.
- If the owner insists on $0, at minimum (a) prerender the whole catalogue at build so pages survive a pause, and (b) queue enquiries to a second store. This is complexity a non-technical owner shouldn't carry.

### Gaps
- What counts as "activity" for Supabase Free pausing (API requests vs dashboard use) was not stated on the pricing page.
- Netlify's policy on commercial use on the Free plan, and what happens when credits run out, was not stated on the pricing page.
- Vercel's full Pro plan page (included credit amount) was not fetched. Only the $20/seat figure and on-demand rates were captured.
- Cloudflare Workers Free CPU sufficiency for Next.js SSR was not measured. The 10 ms figure is the documented limit.

---

## 8. Alternatives: headless CMS (Sanity, Payload) vs reading directly from Supabase

### Takeaway
For **product data**, read directly from Supabase. The Products table is already the single source of truth that the desk edits, and a CMS would duplicate it and create sync bugs. A CMS is worth adding only for **marketing/editorial content** that a non-technical owner must edit without a developer, such as the home page, About/factory story, certifications page, blog and multilingual copy. Even then, a few Supabase-backed "pages" rows edited in the desk may be enough.

### Cited Findings
- Sanity Free: $0, 20 seats, 10k documents, 250k API requests/month, 1M API CDN requests/month, 100 GB bandwidth, 100 GB assets. Growth is $15 per seat/month. The pricing page does not state whether commercial use is allowed on Free. — [Sanity pricing](https://www.sanity.io/pricing)
- Payload: "Add Payload to a new or existing Next.js app and get the Admin Panel running in minutes". It is described as "an open-source TypeScript codebase you own and deploy anywhere" and supports MongoDB and Postgres. — [Payload docs](https://payloadcms.com/docs/getting-started/what-is-payload)
- Next.js Draft Mode works with `use cache` (cached functions re-execute when it is enabled). A custom "preview unpublished product" button in the desk can replicate the CMS preview feature. — [Next.js use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache)

### Inferences
**When a CMS is worth it**
- Several non-technical editors.
- Rich page-builder layouts.
- Many locales with translator workflows.
- A blog/news cadence.
- Need for scheduled publishing and revision history without building it.

**When it is not:** one owner, about 5 content pages, and products managed in the desk, which is VOID SUPPLY CO.'s case today.

**If a CMS is needed later**
- **Payload** can live inside the same Next.js app and use a Postgres database. It could in principle point at the same Supabase Postgres in a separate schema, which keeps one bill. Supabase compatibility is not confirmed on the fetched page.
- **Sanity** Free is generous, but it adds a second vendor and content lake, and its commercial-use terms on Free are unverified.

**Middle path:** add a `site_pages(slug, locale, title, body_md, seo_title, seo_description, updated_at)` table and a "Website" tab in VOID HUB, using the same `use cache` + tag invalidation as products. This needs no new vendor, uses one login, and is editable by the owner.

### Gaps
- Payload's license, its Supabase-Postgres compatibility, and whether it runs on Cloudflare Workers/OpenNext were not confirmed from the fetched page.
- Sanity's commercial-use terms on the Free plan were not found on the pricing page.
- No source was found comparing maintenance burden of CMS vs direct-DB for small manufacturers. This section's guidance is engineering inference.
