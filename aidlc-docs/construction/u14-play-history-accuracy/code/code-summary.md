# U14 — Play History Accuracy — Code Summary

**Branch**: `u14-play-history-accuracy` · **Plan**: [`u14-code-generation-plan.md`](../../plans/u14-code-generation-plan.md)
(steps, deviations, positive controls, the replay). This page is the overview.

| Component | What | Where |
|---|---|---|
| LC-110 | The judgement: `judgeEntry` → `insert` / `duplicate` / `continuation` / `watched`; `isObserving` | `src/history/catchUpJudgement.ts` |
| LC-111 | The catch-up inserts only on `insert` and counts each verdict; the log line | `src/history/RecentlyPlayedBackfill.ts`, `src/server.ts` |
| LC-112 | `catchUpFacts` (replaces `hasPlayNearEnd`); the running record's reads and writes | `src/history/SqliteHistoryRepository.ts`, `HistoryRepository.ts` |
| LC-113 | The running record: `not-running` gaps, `tracking_since`, the 60 s sign of life | `src/history/RunningRecord.ts`, `src/server.ts` |
| LC-114 | Identity digests; migration 11 removes the four plays recorded in error | `src/history/playIdentity.ts`, `src/history/migrations.ts` |
| LC-115 | `GapCause` gains `not-running` | `src/history/observationGap.ts`, `src/history/types.ts` |
| LC-116 | The data rule's one exception | `CONTRIBUTING.md` |

Tests: `test/catchUpJudgement.test.ts`, `test/runningRecord.test.ts`, `test/migration011.test.ts`, four U14 cases in
`test/recentlyPlayedBackfill.test.ts`; PBT-111…116 named. No screen changes; no request added.

## Release notes draft (`v1.0.0-beta.12`)

> **A more accurate play history**
>
> - **The catch-up no longer records plays the app already watched.** When the app starts, and after a Resume, it
>   fills gaps from Spotify's recently-played list. It now records an entry only if the app could not have seen it:
>   the app was not running, or not watching, at that moment. Entries the app was watching for, repeats of a play
>   already recorded, and the rest of a play you paused are counted in the log and not recorded
>   (`[backfill] …: N inserted, D already known, C continuation(s), W watched`).
> - **Time the app was not running is now recorded**, as a gap with the cause `not-running`, beside the gaps for
>   pauses and errors. Exports list it with the others.
> - **Missing ISRCs are recovered** (issue #42): plays without an ISRC take it from another play of the same track, or
>   from Spotify once per track. A track Spotify cannot give one for is asked once, not on every sweep.
> - The owner's deployment removes four plays it had recorded in error. On any other installation nothing is removed
>   (the start log says *removed 0 of 4*).
>
> **Upgrading**: the database moves to schema 11 (a backup is taken first, as for every migration).
>
> **Going back to `1.0.0-beta.11`** works, with two limits: it records no `not-running` gaps and its catch-up records
> entries as before; and a backup taken by `beta.12` cannot be restored into `beta.11`.
