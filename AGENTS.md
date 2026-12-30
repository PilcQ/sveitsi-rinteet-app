# AGENTS.md

## Common rules (same in every PilcQ repo)

- Do not read the whole repository. Start with the files under "What to read first" and read more only when the task needs it.
- Search large files before reading them, and read only the relevant part.
- For bugs, find the cause first: read the failing code and every caller. For security reviews, read all related code.
- Make the smallest change that solves the task. No unrelated refactoring or new dependencies without asking.
- Run the tests before saying a change works. Say what you could not run.
- The repo is public: never commit secrets, private keys, tokens or personal data.
- Work on a branch and open a pull request. Do not push to `main`, tag or release without permission.
- Update `README.md` when behaviour, setup or files change.

## What to read first

Sveitsin rinteet web app: Cloudflare Worker and static phone app.

1. `CLAUDE.md` (project rules, in Finnish)
2. `README.md`
3. `src/index.ts`
4. `public/app.js`

## Where things are

- Page reading and status: `src/parser.ts`, `src/status.ts`, `src/weather.ts`
- App shell and offline: `public/index.html`, `public/sw.js`
- Push: `supabase/functions/push/index.ts`
- `public/sveitsi-rinteet-card.js` is copied from PilcQ/ha-sveitsi-rinteet; then run `npm run icons`

## Test

```bash
npm install
npm test
npm run check
npm run dev   # http://localhost:8787
```

## Do not break

- Follow `CLAUDE.md` (cache number in `public/sw.js`, version links).
- A merge to `main` publishes the app.
