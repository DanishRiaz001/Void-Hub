# VOID SUPPLY CO. website

The public website for buyers: home, catalogue (clothing, uniforms and teamwear, hosiery,
motorbike suits, medical tools), a page for each product, private label process, samples
and quote form, factory, contact and privacy notice. It works on phones and computers, in
light and dark mode.

It is built but **not online yet**. Nothing has been deployed, and no domain, hosting or
accounts have been set up.

## For the owner: what to do next

1. **Fill in your details** in [`content/site.ts`](content/site.ts). Every `null` is a
   detail the site is waiting for: minimum orders, sample and bulk times, reply time,
   WhatsApp, email, address, registration numbers, team names and so on. The full list,
   in plain words, is in [`../website/PLACEHOLDERS.md`](../website/PLACEHOLDERS.md).
2. **Add photos and video** to the `public/` folder and put their names in
   `content/site.ts` (under `media`, `team` and `documents`). Product photos go into
   VOID HUB once the site is connected.
3. **Certificates:** add only the ones you hold today, with number, expiry date and the
   issuer's check link. Expired ones disappear by themselves.
4. When everything is filled in, change `ready: false` to `ready: true`. That removes
   the preview bar and the dashed boxes, hides anything still missing, and lets Google in.
5. Then a developer connects it to VOID HUB and puts it online (below).

Until step 4 the site tells search engines to stay away, so nothing half-finished gets
listed on Google.

## How it works

- **Catalogue.** Not connected, it shows the sample catalogue in
  [`lib/data.ts`](lib/data.ts). Connected, it reads VOID HUB's products through one
  database function that returns only what buyers may see. When you save a product in
  VOID HUB, the site updates on the next visit (VOID HUB calls `/api/revalidate`), and at
  the latest within an hour.
- **Enquiries.** The quote form and the quick message go to `/api/enquiry`. Connected,
  each one is saved in VOID HUB's database as a new website enquiry with a reference such
  as `W-1A2B3C4D`, and files are stored privately. Not connected (as now), nothing is
  saved or sent and the page says "Test mode". It never claims a message was sent when it
  was not.
- **Spam.** A hidden field, a minimum fill time, at most 5 enquiries a day per email
  address, and an optional Cloudflare Turnstile check.
- **Search engines.** Every page is prerendered with its own title and description,
  and the site has a sitemap and a robots file. It describes the company and products
  in structured data, with no prices or reviews made up.
- **Pictures.** Until you add photos, each product shows a drawing in its own colours.
  The drawings are code, so there are no other companies' photos and no AI images.

## For the developer

Stack: Next.js 16.5.3 (App Router), React 19.3.1, TypeScript, plain CSS, zod. These are
the same versions as VOID HUB, so this can later move into VOID HUB as a `(site)` route group.

```bash
npm install
npm run dev          # http://localhost:3000, sample catalogue, forms in test mode
npm run build && npm start
npm test             # unit tests (drawings, form rules)
npm run test:db      # checks supabase/website.sql on an in-memory Postgres
```

Try it connected, without a real Supabase project:

```bash
npm run mock:supabase
```

Then, in a second terminal:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-anon VOID_WORKSPACE_ID=00000000-0000-4000-8000-000000000001 npm run dev
```

### Connecting to VOID HUB

1. Copy [`supabase/website.sql`](supabase/website.sql) into VOID HUB's
   `supabase/migrations/` with a new timestamp and apply it. It adds:
   - `website_products`: slug, line, colours, specs, options, drawing, photos,
     sample days, bulk weeks, the price guide switch and the show-on-website switch.
   - `website_certificates`: number, issuer, expiry date and check link.
   - `website_enquiries`.
   - The two functions the site calls.
   - The storage buckets `website-photos` (public) and `enquiry-uploads` (private).
2. Set the environment variables listed in [`.env.example`](.env.example). The site
   needs only the public **anon** key. The anon role can call two functions and add
   files to a fresh enquiry folder, nothing else. Never give the site the service role key.
3. In VOID HUB, show `website_enquiries` as new leads, add the website fields to the
   product form, and call `POST /api/revalidate` with `Authorization: Bearer
   $REVALIDATE_SECRET` after a save. You can also use the optional database trigger at
   the end of `website.sql`.
4. Optional: delete files in `enquiry-uploads` that no enquiry refers to after a day,
   because anyone can upload to a new folder.

`npm run test:db` runs 32 checks on the SQL:
- Only switched-on, active products are listed, with no private columns.
- Expired or unnumbered certificates are hidden.
- Other workspaces stay separate.
- The anon role can't read or insert any table.
- Bad emails, missing fields and unknown workspaces are refused.
- Files must be uploaded into the enquiry's own folder.
- The daily limit per email works.
- Members can read their enquiries and files, and strangers can't.

### Hosting

The research report recommends Cloudflare Workers (with the OpenNext adapter) plus
Supabase Pro, about $30 a month. Vercel's free Hobby plan is for non-commercial use
only, so a business site there needs the Pro plan. Deploying needs the owner's accounts
and approval: it has not been done.
