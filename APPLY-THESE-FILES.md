# Twiggy Genie — bonus features update

Copy every file and folder in this archive into your project folder
(`twiggy_review`, the one with `package.json`), keeping the paths exactly as
they are here. Overwrite when asked. Nothing else in your project changes, and
your `.git` history and `.env.local` are untouched — neither is in this archive.

## What is new

| Feature | Where |
| --- | --- |
| Dataset CSVs the brief ships | `twiggy_genie_v1/*.csv` |
| Hinglish | `src/lib/hinglish.ts`, wired into `src/lib/genie.ts` and the agent prompt |
| Voice ordering | `src/lib/voice.ts`, controls in `src/app/(frontend)/GenieHome.tsx` |
| Group orders | `src/lib/group.ts`, `src/components/GroupOrder.tsx`, `src/app/(frontend)/group/[token]/page.tsx` |
| Time-of-day and weather suggestions | `src/lib/context.ts`, `get_suggestions` tool |
| "Order my usual" from real history | `src/lib/genie.ts` |
| Postgres adapter actually selected + connection-string normalising | `src/payload.config.ts` |
| Connection-string diagnostics | `src/app/api/health/route.ts` |

## After copying

```bash
pnpm install          # no new dependencies, but refreshes the lockfile state
pnpm exec tsc --noEmit
node --import tsx --test tests/unit.test.ts
```

The group-order feature adds a database collection, so the schema needs to be
pushed once. Locally that happens automatically on the next `pnpm dev`. On
Neon it happens on the next deployment, or run the seed again:

```bash
pnpm exec tsx scripts/seed.ts
```

Then commit and push, and Vercel redeploys.

## Verified before packaging

- typecheck: 0 errors
- lint: clean, 65 files
- unit tests: 25/25
- integration tests: 24/24
- eval: 40/40 task success, 0 system failures, 7 dataset gaps, 0 constraint violations
- production build: passes, including `/group/[token]`

## Not verified

- Voice input has not been tested with a real microphone, and recognition only
  works in Chrome and Edge.
- The Open-Meteo weather call has not been exercised from the build
  environment. The fail-open path and the time-of-day logic are unit-tested, so
  a weather outage degrades to time-of-day suggestions rather than failing.
