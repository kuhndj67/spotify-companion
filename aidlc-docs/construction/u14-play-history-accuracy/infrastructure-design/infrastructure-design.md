# U14 Infrastructure Design — Play History Accuracy

**Unit**: U14 · **Date**: 2026-12-22 · **Plan**: [`u14-infrastructure-design-plan.md`](../../plans/u14-infrastructure-design-plan.md) — Q1–Q2 A (assumed, standing approval)
**Allocates**: **IN-U14-1…5**

## IN-U14-1 — Inside the existing database; no new file, mount or setting

The running record lives in `app_meta` (two keys) and `observation_gap` (a new cause); the removal is migration 11.
No file in `state/` or `config/`, no compose change, no environment variable. The 60 s and 30 min values are code
constants (U12's P-111 precedent: fixed values are code, not configuration).

## IN-U14-2 — One release with #42 (Q1 = A)

`1.0.0-beta.12` carries migration 10 (issue #42, `play.isrc_lookup`) and migration 11 (U14's removal). A start on
Machine 2's schema-9 database applies both, after **one** before-change backup (U10, FR-76). Order: PR #45, PR #46,
PR #47, then U14's pull request; the release from `main` after all four.

## IN-U14-3 — Rollback

- **Code**: `1.0.0-beta.11` opening a v11 database applies nothing and records plays as before (both migrations are
  additive or deletions; the test `migration011.test.ts` runs schema-9 code against a v11 database, as
  `migration010.test.ts` does for v10).
- **The four removed rows** come back only from the before-change backup. That is intended: they were removed because
  they are wrong.
- `app_meta.alive_at` / `tracking_since` and `not-running` rows are harmless to older code (U12's code keeps gap causes
  as text: no CHECK on `observation_gap.causes`, read by `split(',')` with a cast and no validation, so a
  `not-running` row is passed through to its export unchanged; checked in `migrations.ts` v9 and
  `SqliteHistoryRepository.ts`, 2026-12-22).

## IN-U14-4 — The rehearsal on `:3011` (Q2 = A; NFR Q3 = A)

1. The owner takes **Settings → Create backup** on Machine 2 (or names the scheduled one to use).
2. `npm run verify:up -- --candidate` (placeholder Spotify credentials, as always: no request on the shared
   registration).
3. Restore the archive into `:3011` through its own **Restore backup**. Observed: the before-change backup appears and
   verifies; schema 11; the log reads *removed 4 of 4 plays recorded in error*; the play count equals the archive's
   less four; none of the four digests matches a remaining row.
4. Stop and start the verification container: one closed `not-running` gap whose start is the stop time.
5. `npm run verify:down`, which proves the live setup unchanged.

## IN-U14-5 — Release and deploy (the owner's)

`npm run release -- --apply --no-deploy` from `main`; the owner pushes the tag; CI publishes; a GitHub Release with
notes; then `npm run deploy:remote -- deploy 1.0.0-beta.12` on the owner's request. Live check: the startup log
(*removed 4 of 4*; `[labels]` ISRC copied / recovered); the next catch-up's verdict counts (`npm run deploy:remote --
logs`); a backup's `history.db` read-only for the four digests and the gap rows.
