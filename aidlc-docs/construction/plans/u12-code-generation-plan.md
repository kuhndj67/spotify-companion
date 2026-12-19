# Code Generation Plan — U12: Spotify Request Budget

**Date**: 2026-12-18 · **Stage**: CONSTRUCTION — Code Generation (Part 1, planning), Unit U12
**Status**: ✅ **APPROVED** (owner, 2026-12-18: *"approve the plan, push the branch and open the PR and increase the interval when no listener is active. by 2000ms"*): Q1 = A, Q2 = A. This plan is the single source of truth for U12's Code Generation.
**Workspace root**: `D:/Software/Spotify` · **Project type**: Brownfield (modify in place; never duplicate a file)
**Inputs** (all approved): FD BR-100…BR-111 (2026-12-17) · NFR Design P-102…P-111, LC-97…LC-109, PBT-101…PBT-110
(2026-12-17) · Infrastructure IN-U12-1…6 (2026-12-18) · requirements FR-83…85 (ratified 2026-12-16) · story **US-35**

---

## Unit context

| | |
|---|---|
| **Story** | US-35 (FR-83, FR-84, FR-85) |
| **Depends on** | U0 (poll, connector client, Web API client), U1 (history, observer, classifier, export), U5 (skip executor and player client), U7 (`NowPlayingService.pause()/resume()`), U10 (migrations with before-change backup, `writeFileAtomic`, Status sources) |
| **Owns** | `src/spotify/connection.ts`, `SpotifyGate.ts`, `ConnectionStateStore.ts`; `src/history/observerInput.ts`, `ObservationGapRecorder.ts`; `state/spotify-connection.json`; table `observation_gap` (schema 9); `/api/spotify-connection`; close reasons `observation-paused`, `observation-lost`; refusal reason `spotify-paused` |
| **Interfaces added** | `GET`/`POST /api/spotify-connection` · the `{ paused: PauseView }` snapshot variant on the WebSocket · `coverage.observationGaps` in the JSON export and gap comment lines in the CSV export |
| **Branch** | Q1 |

### ⚠️ What must not move

- **Recording while `running` is unchanged**, except BR-107's fix: the existing observer, classifier and history
  tests pass untouched, apart from the ones that encoded the defect (an error tick closing a play), which are changed
  in Step 8 **with the reason in the commit**.
- **The skip is never retried** (BR-43.5); automation stays **off** by default and is never armed by a step.
- `data/` is never written by a test or a step. **This PC's container stays stopped**: no `docker compose up` here;
  images are built only as the `:3011` **candidate**.
- Nothing on Machine 2 is changed by an agent. Its backup, the tag push and its `image:` line are the owner's.
- No step sends a request to Spotify with the real credentials. Tests use fakes; `:3011` uses the placeholder.

## Ordering principle

As for U10 and U11: pure decisions first, each with its property test and a positive control; then the impure parts
around them; then wiring; then UI; then documents. **Every step ends with `npm run verify` green and its own commit.**
The one test that must fail first (BR-107.2, an error tick must not close a play) is written and **seen failing on
today's code** before Step 8 changes anything.

---

## Questions (before approval)

### Q1 — Branch and pull requests

`spotify-request-budget` has never been pushed. It holds 12 commits: the request-budget round, U12's design, **and the
5 s poll change** (`157b07c`, code and compose files). The U11 precedent: the design branch's pull request merged
first, then a code branch from `main`.

| | Option |
|---|---|
| **A** | ⭐ **Precedent**: push `spotify-request-budget` and open its pull request now (design + the 5 s poll change); you merge it; then `u12-code-generation` from `main`, one commit per step, its own pull request at the end. Reviews stay small, and the 5 s change reaches `main` now |
| **B** | **One branch**: continue on `spotify-request-budget` and open one pull request when the code is done |

[Answer]: **A** (owner, 2026-12-18: *"push the branch and open the PR"*)

### Q2 — Relief on Machine 2 before U12 ships

`1.0.0-beta.10` reads `POLL_INTERVAL_MS` from its compose file; the server template sets `3000` (measured at the tag).
Unless you changed it by hand, Machine 2 polls every 3 s today, about 1,200 requests an hour.

| | Option |
|---|---|
| **A** | ⭐ **You edit one line on Machine 2 now**: `POLL_INTERVAL_MS: 3000` → `5000` in its compose file, then restart the container. No release; works with `beta.10` as it is; ~40% fewer requests from today. (If it already says 5000, nothing to do; please tell me which it says) |
| **B** | **Wait for U12** (`1.0.0-beta.11` carries the 5 s default and the pause) |

[Answer]: **A** (owner, 2026-12-18: *"increase the interval when no listener is active. by 2000ms. You should be able to find the current interval on the docker share (U:/)"*). Read as: 3000 → 5000 ms on Machine 2, applied when nobody is listening (a restart ends a play in progress). The owner asked me to make the edit on the share; the restart is the owner's.

---

## Steps

Each step lists what it builds, its tests, and the design it implements. Paths are as in LC-97…LC-109.

### Part A — Pure decisions and the gate

- [x] **Step 1 — Connection decisions** (LC-97): `src/spotify/connection.ts`: `connectionMode`, `admit`,
  `parseRetryAfter`, `readRefusalReason`, `waitFrom`, `describeConnection`, the fixed per-mode sentences, the named
  constants (P-111). Tests: **PBT-101, 102, 103, 104, 105**; example tests for every sentence in
  `frontend-components.md` §1. *BR-101, 103.4–103.6, 110.*
  ✅ 2026-12-18: `test/spotifyConnection.property.test.ts`, 14 tests; 7 mutations each caught. Decided while
  building: `admit` lets `read-reason` through in `trial` (and `running`) only, never in `paused`, `waiting` or
  `unreadable` (narrower than PBT-102's bound, so a refusal from a request in flight at *Pause* cannot make the app
  send a read while it says it sends nothing); a `Retry-After` beyond ten years is taken as ten years
  (`MAX_RETRY_AFTER_S`), never as absent; `describeConnection` takes the clock rendering as a parameter (the zone is
  the caller's, Step 14). U12's PBT table joins `propertyObligations` at Step 9, when PBT-106…110 exist.
- [x] **Step 2 — State store** (LC-99): `src/spotify/ConnectionStateStore.ts`: load (`file | missing |
  unreadable`), validate, write by `writeFileAtomic`. Guard tests: truncated, invalid JSON, wrong type → `unreadable`;
  missing → `running`; a failing writer returns `{ ok: false }`. *BR-105, P-107, P-108.*
  ✅ 2026-12-18: `test/connectionStateStore.test.ts`, 20 tests (14 bad files, each `unreadable` and untouched); 4
  mutations each caught. Every known field is required and never defaulted; unknown extra fields are ignored.
- [x] **Step 3 — The gate** (LC-98): `src/spotify/SpotifyGate.ts`, `SpotifyPausedError`; transitions as a pure
  function plus the holder; single-flight reason read; denial counts and log lines (BR-111). Tests: **PBT-106**,
  **PBT-108** (with arbitrary reasons including *rate limit* and *429*); 20 concurrent refusals → one read; *Resume*
  with a failing writer → closed and `503`-shaped result; *Pause* with a failing writer → closed, `saved: false`.
  *BR-100–104, P-102, P-104, P-106, P-107.*
  ✅ 2026-12-18: `test/spotifyGate.test.ts`, 17 tests; the pure `transition` lives in `connection.ts` (PBT-106
  over it). 7 mutations each caught. Found while checking them: a fake reason reader that never resolved turned two
  caught mutations into a hang that cancelled every later test; every fake read is now released, so they fail on
  the count. A refusal's wait takes effect even when it cannot be saved (closing is the safe direction, as *Pause*).

### Part B — The three doors and the structural guard

- [x] **Step 4 — Door 2** (LC-100): `SpotifyWebApiClient` asks the gate in `get` and the token refresh (P-103);
  a `429` reports to the gate with `Retry-After` and the body; the reason read as purpose `read-reason`. Guard test:
  an injected `fetch` records **zero** calls when denied; removing the check makes it fail. *BR-100.2, 103.2.*
  ✅ 2026-12-18: 6 door tests in `test/webApiClient.test.ts`; 4 of 5 mutations caught (the fifth only changes the
  log label of `get`'s token refresh: equivalent). `get(path, purpose, params?)`: the purpose is required at all 10
  call sites; the refresh asks as the purpose of the request that needs it, so the reason read (`readRefusal`) can
  refresh a token that expired during a long wait. The gate is constructed in `server.ts` before any client (P-108).
  ⚠️ **Trap found**: two test fakes with the old `get(path, params)` shape still type-checked (method parameters are
  compared bivariantly) and read the purpose as their params; one looped for ever and hung `npm run verify`. Fixed;
  for CONTRIBUTING at Step 15.
- [x] **Step 5 — Door 3** (LC-101): `SpotifyPlayerClient` asks the gate before its `POST`; denial → `refused /
  spotify-paused` (new `RefusalReason`); `429` reports to the gate; still never retried. Guard test as Step 4.
  *BR-100.4, BR-43.5.*
  ✅ 2026-12-18: 4 door tests in `test/spotifyPlayerClient.test.ts`; 3 mutations each caught. A denial from the
  token provider (door 2 behind it) is the same `spotify-paused` refusal, checked before the network-failure branch;
  the skip's token is asked for as purpose `skip`.
- [x] **Step 6 — Door 1** (LC-102): `SpotifyMcpClient.#callToolText` asks the gate before `callTool`; a text refusal
  reports to the gate (triggers the read). Guard test with a fake client: zero `callTool` when denied. *BR-103.3.*
  ✅ 2026-12-18: `test/spotifyMcpClientGate.test.ts`, 5 tests, through a test-only `connect` seam (a fake connector
  in place of the child process); 3 mutations each caught, one only after bounding a wait that hung instead of
  failing. A denial keeps the connector running (it sent nothing); the gate is a required option.
- [x] **Step 7 — Structural guard** (LC-109): `test/spotifyGateStructure.test.ts`: `api.spotify.com` /
  `accounts.spotify.com` in code only in the two door files; positive control with a planted string. *BR-100.3.*
  ✅ 2026-12-18: `test/spotifyGateStructure.test.ts`, 4 tests. Added a second scan: in the three doors every
  `fetch(` / `callTool(` has `admit(` within the two code lines before it (P-103, structurally). Positive controls:
  planted strings, and removing the player's real `admit` line fails it. Not caught (stated in the file): a host built
  from pieces.

### Part C — What the history sees

- [x] **Step 8 — Observer input and close reasons** (LC-104): **first**, the BR-107.2 test (an error tick mid-track
  does not close the play), committed **failing**-then-fixed in one step with the failure output in the commit
  message. Then `src/history/observerInput.ts`, `PlayObserver.notObserved(cause, atMs)`, the 15 s bound, the two close
  reasons in `types.ts`, the tick handler in `server.ts`, every `CloseReason` consumer checked (classifier, export,
  reporting build, `reclassify`). Tests: **PBT-107, PBT-109**; examples for the bound (14 s open, 16 s closed).
  *BR-107, P-109.*
  ✅ 2026-12-18: the BR-107.2 test was written against today's path (moved unchanged from `server.ts` into
  `observerInput.ts`) and **seen failing** (`expected: 0, actual: 1`: one play written on an error tick), then fixed.
  `test/observerInput.test.ts`, 10 tests; 5 mutations each caught. **No existing test encoded the defect**, so none
  was changed. The `{ paused: PauseView }` variant joined `Snapshot` here, so `observerInput` is exhaustive at compile
  time; the compiler then flagged the three `server.ts` branches that read every non-error snapshot as a track (now
  `'playing' in snapshot`). Left for later steps (no effect yet: nothing publishes a paused snapshot before Step 11):
  `pollOutcomeOf` would count a paused tick as an `idle` poll (Step 11); the Spotify indicator (Step 14). Kept as
  before: a track snapshot without an id (an ad) ends the play, as Spotify answered.
- [x] **Step 9 — Migration 9 and the gap recorder** (LC-105, LC-106): `observation_gap`; repository methods;
  `ObservationGapRecorder` (open, extend causes, close; close-at-start with `end_inferred`; a failed write counted in
  `recording_gap`). Tests: **PBT-110**; migration test (8 → 9 on a fixture; an 8-only reader still opens it, as
  measured); the backup verifier accepts a v9 database. *BR-108.1–108.4.*
  ✅ 2026-12-18: `test/observationGap.test.ts`, 11 tests; 5 mutations each caught (plus one harmless change as a
  control, which passes). The decisions are a pure step function (`src/history/observationGap.ts`, PBT-110); the
  recorder applies them. The database itself refuses a second open row (a partial unique index) and an end before
  the start (a CHECK), both probed. The backup verifier's tests build the latest schema, so they now cover v9.
  Two older test files assumed 8 was the latest schema (`migration008`, `prepareHistory`): migration 8's own tests
  now pin `upTo(8)`, the others derive the latest version; no assertion weakened. U12's PBT table joined
  `propertyObligations` (all ten referenced).
- [x] **Step 10 — Export** (LC-108 part): `coverage.observationGaps` (JSON) and comment lines (CSV) for gaps that
  overlap the exported range. Tests: a gap inside, overlapping and outside the range. *BR-108.5.*
  Done 2026-12-18: `observationGaps(from, to)` joined the `HistoryRepository` interface (the record type moved to
  `history/types.ts`); `serialisers.ts` gained `observationGapsAsCsvComments` (`# observation_gaps: N`, then one
  `# observation_gap: <start> to <end|ongoing> causes=a+b [end_inferred=true] [spotify_until=…] [spotify_reason="…"]`
  line per gap, control characters → spaces) and `observationGapsAsJson`; both are read before the first byte.
  `test/observationGapExport.test.ts` (5): before, overlapping the start, inside, open; unfiltered; none; a reason
  with CR/LF cannot end a comment line. Four mutations caught (range ignored, reason unsanitised, JSON field dropped,
  the SQL overlap test on the wrong column). `observationGap.ts` stays off the purity list: it imports a constant
  from the impure `PlayObserver.ts`.

### Part D — Wiring

- [x] **Step 11 — The poll loop** (LC-103): closed modes publish `{ paused: PauseView }` at the base interval with
  no call; `trial` polls once; NFR-17 state reset on resume; U7's quiesce unchanged. Test: N ticks while paused →
  zero connector calls; `trial` → one. Every `'error' in snapshot` branch in `src/` reviewed for the new variant.
  *BR-104, 106.*
  Done 2026-12-18: `NowPlayingService` takes a `PollGate` (mode, view, trialAnswered, onModeChange; required, so no
  construction can forget it). A closed mode publishes `{ paused }` with no call, at the base interval, leaving
  NFR-17's state alone; `trial` polls and an answer calls `trialAnswered()`; a change to `running` resets the
  backoff; a mode change between ticks re-times the next tick to one base interval after the last request (at once
  if passed), so neither a pause nor a Resume waits out a 10 min backoff and toggling cannot poll faster. A
  `SpotifyPausedError` from the door (the gate closed after the mode check) is a paused tick, not "could not reach".
  `pollOutcomeOf` gains `not-polled` for a paused snapshot and `recordPollMetrics` returns on it: before, a paused
  tick counted as an idle poll **and** an `ok` connector request (traffic shown while silent); the compiler now
  refuses the server without that return. Branch review: `/api/now-playing` answers 200 for paused (not an upstream
  failure, deliberately); the `!('playing' in …)` branches, observer, gap recorder and signature already handle it;
  the indicator (`server.ts` `spotifyIndicator`, `public/app.js`) is Step 14's. Tests: 8 in `nowPlayingService`
  (three closed modes × many ticks → 0 calls; trial → one poll, gate opens; refused trial not answered; pause shows
  without the backoff, Resume resets it; U7 composes; door denial) and `nowPlayingRetiming.test.ts` (own file at a
  60 ms interval: at 5 ms Windows' ~15 ms timer tick hid the mutant `#schedule(0)`, measured). Mutations: 9 caught.
  One branch removed instead of tested: "a closed mode publishes at once" differed from "within one interval" by
  less than the timer tick, so the simpler rule stands.
- [x] **Step 12 — Callers** (LC-107): each catches `SpotifyPausedError` first and treats it as *not attempted*:
  enrichment, liked set (and `/api/liked/refresh`), catch-up, label sweep ISRC lookup, playback context, skip drain,
  Diagnostics steps (`skip`, *"not checked: paused"*, plus the *Spotify connection* step). The catch-up once per
  transition to `running`. Guard tests: per caller, what it did **not** write. *BR-100.4, 109, 110.3.*
  Done 2026-12-18. Each catch on a Spotify path checked; where a denial would have written what a failure writes, a
  `SpotifyPausedError` branch comes first: **liked set** returns before a failure's "empty set → unavailable";
  **catch-up** reports `notAttempted` (not `error`); **label sweep** stops its ISRC loop without counting errors and the
  MusicBrainz part carries on (BR-100.5); **playback context** reports no request to M1/M2 and logs nothing;
  **skip** metrics: `skipRequestOutcome` (pure, `upstreamMetrics.ts`) counts a `spotify-paused` refusal as no request
  (it was counted `ok`); **Diagnostics**: `step()` maps a denial to `skip` *"Not checked: the Spotify connection is
  <mode>"*, `getNowPlaying('diagnostics')` so a sweep in `trial` cannot spend the trial's poll, and a *Spotify
  connection* step (`warn` when closed, times in UTC) above the Spotify steps. **Enrichment** needed no change: any
  throw leaves the result uncached. `/api/liked/refresh` already answers with the status it holds. **BR-109**:
  `src/history/CatchUpOnResume.ts`, armed by a transition to `running`, disarmed by closing again, fired by the first
  answer (an error or paused tick is not one); `server.ts` registers it before polling starts and shares `runCatchUp`
  with the startup catch-up. Tests: `spotifyPausedCallers.test.ts` (15), each stating what a denial did not write,
  with a failure control where a failure writes something. 11 mutations caught.
  ⚠️ **Found, pre-existing, not changed** (owner's decision): `LabelBackfillJob.#recoverIsrcs` sends one
  `GET /tracks/{id}` per track needing an ISRC (up to 25 per sweep) and **never stores the ISRC**: it only counts it.
  The same plays come back every sweep and cost the same requests again. No test covered the method.
- [x] **Step 13 — Startup and routes** (LC-108 part): `server.ts` loads the state **before** `nowPlaying.start()`,
  the catch-up, the liked set and the sweep (P-108); the gate is injected into the three doors; `GET`/`POST
  /api/spotify-connection` in `api.ts` (exact `{"action": …}`, `400` otherwise, `503` with state read back). Tests:
  startup with a paused file and recording fakes on all doors → zero requests; route tests. *BR-102, 105.2.*
  Done 2026-12-18. Startup: the gate was already built from the file above the doors (Step 6); now pinned by a
  structural check (`new SpotifyGate(` above the three door constructions, `nowPlaying.start()`, the liked-set refresh,
  the startup catch-up and the sweep). `api.ts`: `GET /api/spotify-connection` (the view with ISO times, the sentence
  in UTC, `unreadableDetail`) and `POST` (exactly one key, `action`, `pause`|`resume`, else `400`; Pause always
  `200`, `saved: false` when unwritten; an unsaved Resume `503` with the gate's state and why); `spotifyConnection`
  is an optional dependency (absent → `503`), as U10's are; `server.ts` passes the gate. Tests:
  `spotifyStartupClosed.test.ts` (real store on a real file, real gate and doors on recording transports, every
  startup action run: paused, waiting, truncated, wrong type → 0 requests, 0 connector calls; control: no file →
  traffic) and `spotifyConnectionRoutes.test.ts` (6). 7 mutations caught.
  ⚠️ **Not covered by the design** (owner's decision): after a start **in** a closed mode, the startup liked-set refresh
  is denied and nothing refreshes it on Resume (BR-109 names only the catch-up); it waits for the label interval
  (6 h by default), and liked status records as unknown until then.

### Part E — Screen and documents

- [x] **Step 14 — Indicator, Status light, buttons** (LC-108 part): `spotifyIndicator` for `PauseView` (level,
  glyph, sentence), the Status source, `public/app.js` buttons in the detail with `aria-live`, `styles.css`. Tests in
  `statusBar` for every row of `frontend-components.md` §1. **Checked by hand in light and dark** on the `:3011`
  candidate (`npm run verify:up -- --candidate`, placeholder credentials), **not** a host run: `npm start` reads the
  real `secrets/app` and would poll Machine 2's Spotify app registration. The screen is driven by pausing and
  resuming; `verify:down` afterwards. *BR-110, frontend §1–§4.*
  Done 2026-12-18. `statusBar.ts`: `spotifyIndicator` takes the gate's view and clock; closed modes are `warn` with
  `PAUSED_GLYPH` (⏸) and §1's labels and sentences; running keeps its poll levels (`fail` stays for real errors; in
  `trial` a failed try follows the sentence); `connectionActions` gives §2's buttons; `connectionStatusSource` feeds
  the Status light at `warn` (§3). Two additions to `Indicator`: `key` (the Spotify label changes with the mode, and
  the page kept a detail open by label, so a Pause would have closed it) and `actions`/`note`. Times are written as
  `localTimeMark(iso)` and `public/app.js` shows them in the reader's zone (a test holds the two patterns equal).
  `server.ts` re-broadcasts the held snapshot on every mode change, so a click repaints at once with no request. The
  page paints the buttons (disabled in flight, the route's sentence on failure, `aria-live="polite"`), and a paused
  snapshot reads *"Spotify paused: nothing is being recorded"* instead of falling through to *"Nothing playing"*.
  Tests: every §1 row, every §2 row, §3, the glyph, the mark; contrast of the new text (`statusBarContrast`). 8
  mutations caught. **Checked by hand on the `:3011` candidate** (placeholder credentials, `--poll-ms 5000`), light and
  dark: running → Pause (repaint < 1 s, detail stayed open, local time) → a planted waiting file and a restart of the
  candidate only (*waiting*, both buttons and the note; no poll in its log) → *Stay paused after the wait* → *Resume
  now* (polling resumed; no catch-up, the try failed). Two defects found **only** by hand, both fixed: the main
  panel showed *Nothing playing* for a paused snapshot; and keyboard focus was lost on every tick (the bar is rebuilt
  each tick), so a keyboard user could not reach *Pause Spotify*: focus now returns to the same control, or to the
  indicator when that control is gone or disabled. `verify:down` proved the live container unchanged each time.

- [x] **Step 15 — Documents**: what `state/` holds (INSTALL-APP, INSTALL-SERVER, INSTALL-DEV, compose comments),
  CONTRIBUTING's lockout section (*pause instead of stopping the container*), README's feature list if it names
  controls; `requirements.md` FR-83…85 status. `test/docs.test.ts` green.
  Done 2026-12-18. What `state/` holds: `state/.gitkeep` (it named only the kill switch), one comment above each
  compose file's `./state` mount (identical in `compose.app.yaml` and `compose.server.yaml`, so the template drift
  check is unchanged), a sentence in INSTALL-APP A-setup and INSTALL-DEV, and CLAUDE.md's mounts line. Lockouts:
  INSTALL-SERVER *Renewal, backups, monitoring* and CONTRIBUTING's Spotify-limit trap now say *pause instead of
  stopping the container*, where the pause lives, and that a new Spotify call must ask the gate. CONTRIBUTING *Code*
  gains the two traps found in this unit (a fake with an old signature type-checks; a hang reports *cancelled*, not
  *fail*). README names no controls: unchanged. FR-83…85: *✅ Built in U12 (not yet accepted live)*.
  `test/docs.test.ts` and the compose tests green.

- [x] **Step 16 — Version and release notes draft**: `1.0.0-beta.11` through the version sources (NFR-34); release
  notes drafted, including the rollback limits (IN-U12-3). **No tag, no release** (that is Build & Test, after the
  rehearsal).
  Done 2026-12-18. `npm version 1.0.0-beta.11 --no-git-tag-version` (package.json and the lock), the four compose
  `image:` tags, and the install guides' image references: `versionSources` requires INSTALL-APP to name the current
  version, as at `beta.10`. INSTALL-SERVER's and README's *"from `1.0.0-beta.10`"* stay: still true. ⚠️ Between the
  merge and the owner's tag push, `main`'s guides name an image not yet published (as at every release). Release notes
  drafted in [`code-summary.md`](../u12-spotify-request-budget/code/code-summary.md), with the rollback limits
  (IN-U12-3). No tag, no release.

### After Code Generation (Build & Test, not this plan)

The owner's Machine 2 backup → the Q4 count on a copy → the `:3011` rehearsal (IN-U12-4, IN-U12-5) → `npm run release
-- --apply --no-deploy` → the owner's tag push and `image:` line → the live acceptance at the next lockout.

## Story traceability

| US-35 acceptance criterion | Steps |
|---|---|
| Pause from the indicator; nothing sent; everything else works; survives a restart | 1–7, 11–14 |
| Spotify's wait shown, honoured, one try, overridable | 1, 3–6, 11, 14 |
| Indicator and Status light say nothing is recorded | 1, 14 |
| A pause never records a stop or a skip; history and export show the gap | 8–10 |
| Plays recovered as not observed after a pause | 12 |
