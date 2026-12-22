# U14 Logical Components — Play History Accuracy

**Unit**: U14 · **Date**: 2026-12-22 · Patterns: [`nfr-design-patterns.md`](nfr-design-patterns.md)
**Allocates**: **LC-110…LC-116** · **PBT-111…PBT-116**

The project's shape holds: a **pure decision module**, property-tested, inside a thin **impure shell**. Paths are
where each component is expected to live; Code Generation may refine paths, not the split.

---

## Components

| ID | Component | Where | Kind | Patterns / rules |
|---|---|---|---|---|
| **LC-110** | **Catch-up judgement**: `judgeEntry(entry, facts)` → `insert \| duplicate \| continuation \| watched`; `isObserving(t, gaps, trackingSince)`; `DUPLICATE_TOLERANCE_MS` (60 s), `CONTINUATION_WINDOW_MS` (30 min) | `src/history/catchUpJudgement.ts` | ⚙️ pure | P-112, P-113, P-114 · BR-112, BR-114 |
| **LC-111** | **Catch-up**: `RecentlyPlayedBackfill` gathers the facts per entry, inserts only on `insert`, counts each verdict; `runCatchUp`'s log line gains the counts | `src/history/RecentlyPlayedBackfill.ts`, `src/server.ts` | impure (change) | P-113 · BR-114.4–114.5 |
| **LC-112** | **Repository reads and writes**: plays of a track with their evidence; gaps covering an instant; `tracking_since` and `alive_at` in `app_meta`; a closed `not-running` gap | `src/history/SqliteHistoryRepository.ts`, `src/history/HistoryRepository.ts` | impure | BR-112, BR-113 |
| **LC-113** | **Running record**: `start(now)` (writes the `not-running` gap, or `tracking_since` once), the 60 s sign of life (timer, `unref`), `stop(now)`; a failed write logged, never thrown | `src/history/RunningRecord.ts`; wired in `src/server.ts` before the gap recorder | impure | P-114, P-116 · BR-113 |
| **LC-114** | **Removal**: `playIdentityDigest(row)` (pure) and migration 11 with the four digests; *removed N of 4* logged at startup | `src/history/playIdentity.ts`, `src/history/migrations.ts` | ⚙️ pure + schema | P-115 · BR-115 |
| **LC-115** | **Gap cause**: `GapCause` gains `'not-running'` | `src/history/observationGap.ts`, `src/history/types.ts` | type | BR-113.6 |
| **LC-116** | **CONTRIBUTING's exception** (BR-116) | `CONTRIBUTING.md` *Data* | docs | FR-87 |

## Guard tests (example-based, each seen to fail once)

| Guard | Fails when |
|---|---|
| Migration 11 on a database whose rows have **the same ids** as the four but other identities removes nothing | the match uses ids |
| Migration 11 skips a digest that matches nothing and still applies | a missing row aborts the migration |
| The running record starts before the gap recorder and before `startRecording()` in `src/server.ts` | the order is changed (P-116) |
| A stop then a start writes exactly one closed `not-running` gap from the stop time to the start | the stop time is not written, or the gap is left open |
| The first start writes `tracking_since` and no gap; a later start never moves it | `tracking_since` is rewritten |
| Acceptance replay (BR-114.7): the synthetic fixture rejects the four shapes and inserts 90's and the repeats' shapes | any verdict differs |

## Property tests (PBT-111…PBT-116)

| ID | Property | Component |
|---|---|---|
| **PBT-111** | If any play of the entry's track ends within 60 s of `played_at`, the verdict is `duplicate`, whatever the other facts | LC-110 |
| **PBT-112** | Monotone in the gaps: adding a gap to the facts never turns `insert` into a rejection; it can only turn `watched` into `insert` | LC-110 |
| **PBT-113** | `isObserving(t)` is false for every `t` before `tracking_since`; a gap covers its `started_at` and `ended_at` inclusive; an open gap covers every later `t` | LC-110 |
| **PBT-114** | `continuation` agrees with an independent oracle of BR-114.2 (close reason, time left, the window `[left − 60 s, 30 min]`) when no duplicate matches | LC-110 |
| **PBT-115** | On generated plays with colliding ids, migration 11's removal deletes exactly the rows whose digest is in the set | LC-114 |
| **PBT-116** | For generated run histories (starts, signs of life, orderly stops, crashes), the `not-running` gaps cover every instant the app was not running, and cover at most 60 s of a running interval, only before a crash | LC-113 |
