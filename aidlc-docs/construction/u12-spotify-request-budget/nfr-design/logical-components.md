# U12 Logical Components — Spotify Request Budget

**Unit**: U12 · **Date**: 2026-12-17 · Patterns: [`nfr-design-patterns.md`](nfr-design-patterns.md)
**Allocates**: **LC-97…LC-109** · **PBT-101…PBT-110**

The project's shape holds: a **pure decision module**, property-tested, inside a thin **impure shell**. Paths are
where each component is expected to live; Code Generation may refine paths, not the split.

---

## Components

| ID | Component | Where | Kind | Patterns / rules |
|---|---|---|---|---|
| **LC-97** | **Connection decisions**: `connectionMode`, `admit`, `parseRetryAfter`, `readRefusalReason` (defensive), `waitFrom(receivedAt, retryAfter)`, `describeConnection` | `src/spotify/connection.ts` | ⚙️ pure | P-102, P-105, P-110 · BR-101, 103.4–103.6, 110 |
| **LC-98** | **`SpotifyGate`**: holds the state, applies transitions (pause, resume, refusal, trial answered), the single-flight reason read, the per-door denial counts and log lines; `SpotifyPausedError` | `src/spotify/SpotifyGate.ts` | impure | P-102, P-104, P-106, P-107 · BR-100–104, 111 |
| **LC-99** | **`ConnectionStateStore`**: load (`file \| missing \| unreadable`), validate, write by temp-then-rename | `src/spotify/ConnectionStateStore.ts`, file `state/spotify-connection.json` | impure | P-107, P-108 · BR-105 |
| **LC-100** | **Door 2**: `SpotifyWebApiClient.get` and the token refresh ask the gate; a `429` reports the refusal to the gate (with `Retry-After` and the body) before throwing | `src/spotify/webApiClient.ts` | impure (change) | P-103 · BR-100.2, 103.2 |
| **LC-101** | **Door 3**: `SpotifyPlayerClient` asks the gate before its `POST`; a denial is the refusal `spotify-paused`; a `429` reports to the gate (the skip is still not retried, BR-43.5) | `src/playback/spotifyPlayerClient.ts`, `src/playback/types.ts` | impure (change) | P-103 · BR-100.4 |
| **LC-102** | **Door 1**: `SpotifyMcpClient.#callToolText` asks the gate before `callTool`; a text refusal (`isRateLimited`) reports to the gate, which triggers the read | `src/mcp/spotifyMcpClient.ts` | impure (change) | P-103, P-106 · BR-103.3 |
| **LC-103** | **The poll's paused tick**: in a closed mode the loop publishes `{ paused: PauseView }` at the base interval with no call; in `trial` it polls once; the NFR-17 state resets on resume | `src/nowPlayingService.ts` | impure (change) | P-105 · BR-104, 106 |
| **LC-104** | **Observer input**: `observerInput(snapshot)`; `PlayObserver.notObserved(cause, atMs)`; the 15 s bound; the two close reasons; `OBSERVATION_LOST_AFTER_MS` | `src/history/observerInput.ts`, `src/history/PlayObserver.ts`, `src/history/types.ts`, `src/server.ts` (the tick handler) | ⚙️ pure + change | P-109, P-111 · BR-107 |
| **LC-105** | **Gap recorder**: opens, extends (causes) and closes `observation_gap` rows; closes a row left open at start (`end_inferred`); a failed write counts in `recording_gap` | `src/history/ObservationGapRecorder.ts`, repository methods in `src/history/SqliteHistoryRepository.ts` | impure | BR-108 |
| **LC-106** | **Migration 9**: `observation_gap` (additive); FR-76's before-change backup runs first, as for every migration | `src/history/migrations.ts` | schema | BR-108 · Q2 = A |
| **LC-107** | **Callers handle a denial**: enrichment, liked set (and its manual refresh route), catch-up, label sweep's ISRC lookup, playback context, Diagnostics steps; the catch-up once per resume | `src/spotify/enrichment.ts`, `src/spotify/LikedSetCache.ts`, `src/history/RecentlyPlayedBackfill.ts`, `src/musicbrainz/LabelBackfillJob.ts`, `src/playback/playbackContext.ts`, `src/diagnostics.ts`, `src/server.ts` | impure (changes) | P-104 · BR-100.4, 109, 110.3 |
| **LC-108** | **Routes, export, indicator**: `GET`/`POST /api/spotify-connection`; the export's `coverage.observationGaps` (JSON) and comment lines (CSV); `spotifyIndicator` for `PauseView`; the Status source; the buttons and the live detail region | `src/api.ts`, `src/export/`, `src/ui/statusBar.ts`, `public/app.js`, `public/styles.css`, `public/index.html` | impure + ⚙️ indicator | P-110 · BR-102.4, 108.5, 110 · frontend §1–§5 |
| **LC-109** | **Structural guard**: the two API hosts appear in code only in the two door files; positive control with a planted host in another module | `test/spotifyGateStructure.test.ts`, beside `accessStructure.test.ts` | test | Q1 = A · BR-100.3 |

**Dependencies**: none new. **`knip`** must see every new module imported; **`noOrphanModules`** covers them.

## Guard tests (example-based, each seen to fail once)

| Guard | Positive control |
|---|---|
| Door 1 sends nothing while closed (LC-102) | A fake MCP client that records calls; with a denying gate, a poll makes **zero** `callTool`; the same test with the gate check removed fails |
| Door 2 sends nothing while closed (LC-100) | An injected `fetch` that records; `get` and the token refresh make zero requests when denied; removing the check fails it |
| Door 3 sends nothing while closed (LC-101) | The player client's injected `fetch` records zero calls and returns `refused / spotify-paused` |
| A denial writes nothing a failure would (P-104) | Per caller with a denying gate: no enrichment cache entry; the liked set's `asOf` unchanged; no label row moved to `unknown`/`error`; no catch-up insert; the skip attempt `refused`, not `failed` |
| An error tick does not close the play (BR-107.2) | Written first, **fails on today's code**; passes after LC-104 |
| A burst of refusals makes one read (P-106) | 20 concurrent text refusals → one `currently-playing` request |
| Resume never opens without a saved file (P-107) | A store whose write fails: *Resume* → `503`, gate still closed; *Pause* → closed, `saved: false` |
| A bad state file starts closed (P-108) | Truncated, invalid JSON, wrong type: mode `unreadable`, zero requests at startup |
| Nothing precedes the state load (P-108) | Startup with a paused state file and recording fakes on all three doors: zero requests before and after `start()` |
| The structural scan (LC-109) | A planted `https://api.spotify.com` string in a non-door module makes it fail |

## Property tests (PBT-101…PBT-110)

| ID | Property | Component · rule |
|---|---|---|
| **PBT-101** | `connectionMode`: for any state and clock, exactly one mode; `paused` whenever the manual fact is set; `waiting` iff no manual fact and `now < until`; `trial` iff no manual fact, a wait, `now ≥ until` and not answered; `running` iff neither fact | LC-97 · BR-101.1 |
| **PBT-102** | `admit`: for every closed mode, door and purpose, nothing is admitted except `read-reason`, and in `trial` door 1 `poll`; `running` admits everything | LC-97 · BR-101.2 |
| **PBT-103** | `parseRetryAfter`: any non-negative integer string → that many seconds; any other string (empty, negative, fractional, non-numeric, whitespace) → absent | LC-97 · BR-103.4 |
| **PBT-104** | `waitFrom`: for any `receivedAt` and `Retry-After`, `until − receivedAt = Retry-After`, and `connectionMode` is closed at every `now` in `[receivedAt, until)` | LC-97 · BR-103.6 |
| **PBT-105** | `readRefusalReason`: total over any JSON or non-JSON body; returns a string of at most 200 characters or none; never throws | LC-97 · BR-103.5 |
| **PBT-106** | Transitions: for any sequence of pause, resume, refusal-with-wait, clock advance and trial answer, *Resume* always ends in `running` with no wait; *Pause* always ends in `paused`; a wait is never cleared by time alone while a manual pause stands | LC-98 (over a pure transition function) · BR-102, 104 |
| **PBT-107** | `observerInput`: total over every snapshot; an `error` snapshot is never `nothing`; a `paused` snapshot is always `not-observed(paused)` | LC-104 · BR-107.1–107.2 |
| **PBT-108** | For any mode and any Spotify reason (arbitrary text, including *rate limit* and *429*), a `SpotifyPausedError`'s message is never matched by `isRateLimited` or `isMcpErrorText`, and the reason is carried only in its field | LC-98 · P-104 |
| **PBT-109** | For any trail, closing with `observation-paused` or `observation-lost` never classifies `skipped` (`completed` iff at or above the threshold, else `unknown`) | LC-104 · BR-107.5 |
| **PBT-110** | Gap recorder over any sequence of observer inputs: at most one open row; every row closed by the next `sample` or `nothing`; `started_at ≤ ended_at`; causes listed in first-seen order without repeats; runs of non-samples shorter than 15 s (with no pause) produce no row | LC-105 · BR-108.1–108.2 |

Seeds are logged and runs reproducible (NFR-20/21), as for every property test in the suite.
