# Start here

This folder holds the plan for a new version of VOID HUB. Nothing in it has been built yet.

| File | What it is |
| --- | --- |
| `BUILD_PLAN.md` | The full plan: safety rules, screens, database, AI tasks, steps A to Z, and the final test |
| `WHERE_TO_SEARCH.md` | 12 places to find buyers, with the exact words to search |
| `database/schema.sql` | The database script, for Postgres |
| `database/safety-tests.mjs` | 32 checks that the script passed. Run: `npm i @electric-sql/pglite && node safety-tests.mjs` in that folder |
| `design/screens` | A picture of each screen |
| `design/source` | The design files behind the pictures |

## First message for the coding agent

> Read docs/new-version/START_HERE.md and docs/new-version/BUILD_PLAN.md completely. Work through steps A to Z in order. Do one step at a time: build it, run its test, show me the result, then stop and wait for me to say "next". Never skip a test, never weaken a safety rule in section 3, and never turn on real email sending yourself.

## How this fits with the app that is already here

The app in `public/`, `functions/` and `schema.sql` is the **old app**. It runs on Cloudflare Pages and D1, in one HTML file. It has contacts, import, compose, bulk email, templates and Gmail sending. It does not have products, orders, automatic search, approval before sending, a stop link, reading of replies, or tests.

The plan builds the **new app** next to it, on Next.js and Supabase:

1. Build the new app in `/app`. Leave the old app working and unchanged until step Z.
2. The design rules in the main `CLAUDE.md` ("no framework", "no build step", D1, one HTML file) describe the old app only.
3. Do not deploy the new app over the old one. Use a separate address until the owner switches.
4. Do not delete the old app. After step Z the owner decides.

If the owner would rather extend the old app on Cloudflare, stop before step A. The screens, safety rules, AI tasks and tests still apply, but the technology table and `database/schema.sql` must first be rewritten for Cloudflare and D1.

## Moving the old data

Use the old app's CSV export of contacts. Build the import in step G, show a preview first, and import into the test workspace before the real one.

| Old field | New place | Note |
| --- | --- | --- |
| `company` | `companies.name` | |
| `website` | `companies.domain` | Reduce it to the plain domain. If empty, use the email's domain, but never a free mail provider such as gmail.com. If there is still none, put the row on a list for the owner |
| `name` | `contacts.full_name` | |
| `email` | `contacts.email` | Lower case |
| `phone`, `instagram` | `contacts.phone`, `contacts.social_url` | |
| `country` | `companies.country` | Convert names to two-letter codes. Leave empty if unsure, which makes sending wait |
| `type` | `companies.buyer_type` | |
| `source` | `contacts.source_url` | If it is not a web address, write "Imported from the old app" and keep the text in notes |
| `priority`, `market`, `notes` | `companies.notes` | |
| `added` | `companies.created_at` | Old times are in milliseconds |

| Old status | New result |
| --- | --- |
| New | `new` |
| Email Sent | `contacted`. Never send a first message again |
| Replied, Meeting Set | `replied` |
| Closed | Ask the owner: won or lost |
| Bounced | Block the email address, with the reason "bounced" |
| Opt-Out | Block the email address and set `stopped` |

The CSV export does not contain old emails. Read them from the old `emails_sent` table and add them to `activity`, so the history is visible. Do not add them to `messages`.

**Old templates:** use them only for tone. They contain claims, such as a minimum of 50 pieces, samples in 7 to 10 days and margin figures. The owner must confirm each one and enter it in Products before any message may use it. Do not import the sent and reply counts: they are sample numbers from the setup script.

**Countries:** many old contacts are in Europe. Under safety rule 4, Germany and Austria are blocked, and other European contacts wait until the owner confirms permission.

## Sign-in and secrets

- The new app must refuse to start if a required secret is missing. No default password and no default signing key, in any environment.
- This repository is public. Never commit customer data, exports, price lists, certificates or keys. Add `*.csv` and `.env*` (except `.env.example`) to `.gitignore` in step A.
