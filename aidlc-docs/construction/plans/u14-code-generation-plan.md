# U14 Code Generation Plan — Play History Accuracy

**Date**: 2026-12-22 · **Stage**: CONSTRUCTION — Code Generation, Unit **U14** (Phase 5)
**Status**: ✅ **Done**. Approval assumed under the owner's standing approval for simple units (audit 2026-12-22);
Build & Test's rehearsal waits for the owner.
**Inputs**: FD (BR-112…117) · NFR Design (P-112…117, LC-110…116, PBT-111…116) · Infrastructure Design (IN-U14-1…5)
**Branch**: `u14-play-history-accuracy`, stacked on `u14-inception` (PR #47), which is stacked on `fix-isrc-recovery`
(PR #46, migration 10).

## Steps

- [x] **1. The judgement** (LC-110): `src/history/catchUpJudgement.ts`, pure, in `test/purity.test.ts`'s list.
  `test/catchUpJudgement.test.ts`: every verdict at its boundaries, BR-114.7's acceptance replay (shapes of the
  measured cases, synthetic times), PBT-111…114.
- [x] **2. The repository** (LC-112): `catchUpFacts(trackId, playedAt)` replaces `hasPlayNearEnd` (the duplicate
  check moves into the judgement, still keyed on the END; its two tests ported to `historyRepository.test.ts`);
  `runningRecord`, `setTrackingSince` (written once: `ON CONFLICT DO NOTHING`), `writeAliveAt`, `recordNotRunning`.
- [x] **3. The running record** (LC-113): `src/history/RunningRecord.ts`; started in `server.ts` before the gap
  recorder (hence before `startRecording()` and the startup catch-up), stopped in `closeHistory` after the gap
  recorder's shutdown and before the database closes. `test/runningRecord.test.ts`: the guards, PBT-116, the order.
- [x] **4. The gap cause** (LC-115): `'not-running'` in `GapCause` and `ObservationGapRecord`.
- [x] **5. The catch-up** (LC-111): `RecentlyPlayedBackfill` judges each entry; `BackfillReport` gains
  `continuations` and `watched`; `runCatchUp`'s line: `N inserted, D already known, C continuation(s), W watched`.
- [x] **6. The removal** (LC-114): `src/history/playIdentity.ts`; migration 11 with the four digests, computed
  read-only from the owner's 2026-12-22T15:25Z backup (SHA-256 of its `history.db` 8af33101…; all 2,378 identities
  distinct; none of the four referenced by `decision_log`, `skip_attempt` or `observation`); `removePlaysByIdentity`.
  `test/migration011.test.ts`: the guards, rollback, PBT-115.
- [x] **7. Documents** (LC-116): CONTRIBUTING's exception and the catch-up note; `propertyObligations` SOURCES.

## Deviations from the design (each recorded where the design said otherwise)

1. **The log line** (BR-115.3): carried on the existing *migrated 11: …* startup line as `(removed N of 4 plays
   recorded in error)`, through a note a migration's `up()` may now return, so a migration never prints.
2. **`playIdentity.ts` is not in the purity list** (LC-114 said pure): deterministic, but it imports `node:crypto`,
   which the guard forbids by import.
3. **Observations are deleted explicitly** before the play, not by the cascade alone: the cascade needs
   `PRAGMA foreign_keys = ON` on the connection.
4. **BR-117.4 was wrong** about the export (it includes gaps since U12, BR-108.5); corrected in the FD. `not-running`
   rows appear in the export as one more cause.

## Checks

- `npm run verify`: **2,216 pass, 0 fail**; smoke and knip clean.
- **Positive controls, 15 of 15 caught** (each mutation applied, the named test file run, the file restored): match by
  id; a missing digest aborts; live rows removable; references forced; no `not-running` gap; `tracking_since` moves;
  the stop writes nothing; the start removed from `server.ts`; no *watched* rule; no *continuation* rule; the window's
  end exclusive; no tracking read as observing; an open gap ignored; the duplicate check on the start; the catch-up
  ignoring the verdict.
- **Replay on a copy of the owner's 15:25Z backup** (deleted after): schema 9 → 11; *removed 4 of 4*; plays
  2,378 → 2,374, backfilled 223 → 219; the ids gone are exactly 259, 2299, 2417, 2418; a first start writes
  `tracking_since`, a stop then a start writes one `not-running` gap of exactly that interval.
