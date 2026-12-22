# U14 — Play History Accuracy — Build & Test Summary

**Date**: 2026-12-22 · **Branch**: `u14-play-history-accuracy` (PR #48) · Code: [`../u14-play-history-accuracy/code/code-summary.md`](../u14-play-history-accuracy/code/code-summary.md)

## 1. Suite

`npm run verify`: **2,216 pass, 0 fail**; smoke and knip clean. 15 of 15 deliberate breakages caught (listed in the
code generation plan).

## 2. Rehearsal on `:3011` with Machine 2's history (IN-U14-4) — ✅

Backup taken by the owner on Machine 2 at 2026-12-22T21:20:52Z (2,403 plays, 2,761 decisions, schema 9).
`npm run verify:up -- --candidate` (placeholder credentials: no Spotify request).

| # | Check | Observed |
|---|---|---|
| 1 | The empty install's first start (a database that is not the owner's) | `migrated 11: … (removed 0 of 4 plays recorded in error)` |
| 2 | Restore through `:3011`'s own restore endpoint, rules unticked | Comparison 2,403 plays · 2,761 decisions · v9 against 0 · 0 · v11; confirmed with the typed word |
| 3 | The startup after the restore | *applied at startup: 2403 plays* → **before-change backup kept (migration 9→11)**, 4.2 MB → *recording when the app is not running, from 21:22:14.855Z* → `migrated 10` → `migrated 11: … (removed 4 of 4 plays recorded in error)` |
| 4 | The before-change backup verifies | Extracted copy: `db:restore --verify-only` → **VERIFIED RESTORABLE**, 2,403 plays (the four are recoverable from it) |
| 5 | Schema and counts | A copy with its WAL: schema 11, **2,399 plays** (2,403 − 4), 2,761 decisions; no row matches any of the four digests; ids 259, 2299, 2417, 2418 absent; `tracking_since` set |
| 6 | Orderly stop (21:23:06Z), start 30 s later | One closed `not-running` gap 21:23:05.759Z → 21:23:36.828Z, `end_inferred` 0; `tracking_since` unchanged; nothing migrated again |
| 7 | Sign of life | `alive_at` 21:24:40.638Z, about 64 s after the start |
| 8 | Crash: `docker kill` at 21:25:18.5Z, start 15 s later | The writer lock waited 30 s on the stale lock, then: one `not-running` gap 21:24:40.638Z → 21:26:04.931Z: begins at the last sign of life, **37.9 s before the kill** (≤ 60 s, the safe direction), ends when the app opened the database |
| 9 | `npm run verify:down` | *Removed. The live deployment is unchanged*; no tracked file changed |

Not exercised here: the catch-up's verdicts against live Spotify (no credentials on `:3011`). They are covered by the
suite (the acceptance replay of BR-114.7 and the four integration cases) and are checked live after the deploy:
the `[backfill]` line's counts in `npm run deploy:remote -- logs`.

## 3. After the deploy (the owner's; IN-U14-5)

- The startup log: `migrated 11: … (removed 4 of 4 plays recorded in error)` and the `[labels]` ISRC counts (#42).
- The next catch-ups: `N inserted, D already known, C continuation(s), W watched`.
- A later backup's `history.db`, read-only: the four digests absent; `not-running` gaps at each restart.
