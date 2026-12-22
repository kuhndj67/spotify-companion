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
