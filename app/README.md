# VOID HUB, new version

The plan is in `../docs/new-version`. The old app outside this folder is separate.

Needs Node.js 24.15 or later.

| Job | Command |
| --- | --- |
| Install | `npm install`, then `npx playwright install chromium --only-shell` |
| Start on this computer | `npm run dev` |
| Check code style | `npm run lint` |
| Logic tests | `npm test` |
| Website tests | `npm run build`, then `npm run test:e2e` |

Copy `.env.example` to `.env.local` and put real values only in `.env.local`. This repository is public.
