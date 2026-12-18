# U12 Functional Design Plan — Spotify Request Budget

**Date**: 2026-12-16 · **Stage**: CONSTRUCTION — Functional Design, Unit **U12** (Phase 5)
**Status**: **Q1–Q12 answered: all A** (owner, 2026-12-17). **FD documents written** and ✅ **APPROVED** (owner, 2026-12-17), with the 15 s bound (BR-107.3).
**Workspace root**: `D:/Software/Spotify` · **Project type**: Brownfield
**Inputs**: `unit-of-work.md` §U12 · **FR-83…85** (`requirements.md` §3.11, ratified 2026-12-16) · Requirements
Questions 37–40 · issues #29, #30 · NFR-17 (`src/pollBackoff.ts`) · U5 (the skip, P-30) · U7 (`pause()`/`resume()`
around a credentials write)

> **The scope is one promise**: when the app is paused, by the owner or by Spotify's wait, **it sends Spotify
> nothing**, everything else keeps working, and **the history says it was not watching** rather than that nothing
> played. Everything below serves one of those three clauses.

---

## 1. Unit context

| | |
|---|---|
| **Phase** | 5. Build order … → U11 → **U12** → U13; built alongside U11's Step 17 |
| **Settled already** | Q38 = A (one direct request to read the reason and `Retry-After`, then nothing until then, then one try). Q39 = X: a manual pause, ended only by hand; Spotify's wait as a timer the button overrides **both ways** (*Resume now* ends it early; *Pause* stays on after it). Q40 = A: both kept in `state/` across a restart. Control in the **Spotify indicator's pop-up**; Diagnostics shows the same state. FR-85: a pause is a gap, not silence |
| **Not U12's** | Idle and client-aware polling (#35) · leaving the MCP connector (W-17) · how much traffic Diagnostics costs when *not* paused (Section 2, noted only) |
| **Stories** | None yet: Q12 |

---

## 2. Facts read from the code for this plan (2026-12-16)

Read, not measured live. Nothing was sent to Spotify for this plan.

**Every path that reaches Spotify today** (the gate must cover all of them, FR-83):

| # | Path | Module | Requests |
|---|---|---|---|
| 1 | The now-playing poll | `src/mcp/spotifyMcpClient.ts` → the connector child process | `getNowPlaying` every 5 s; **the connector refreshes its own token** inside that call, so stopping the call stops its refresh too |
| 2 | Enrichment | `src/spotify/enrichment.ts` via `SpotifyWebApiClient.get` | `/tracks/{id}`, `/me/following`, … per new track |
| 3 | The liked set | `src/spotify/LikedSetCache.ts` | `/me/tracks` pages, at startup and on the label-backfill timer |
| 4 | The recently-played catch-up | `src/history/RecentlyPlayedBackfill.ts` | `/me/player/recently-played`, **at startup only** (`server.ts:1766`) |
| 5 | The label sweep's ISRC lookup | `src/musicbrainz/LabelBackfillJob.ts:131` | `/tracks/{id}` for rows without an ISRC (its MusicBrainz calls are not Spotify) |
| 6 | Playback context | `src/playback/playbackContext.ts:93` | `/me/player/currently-playing` on a new track |
| 7 | Diagnostics | `src/diagnostics.ts` (`runDiagnostics`) | a token refresh, `GET /me`, `/tracks/{id}`, and the connector, **each time the Diagnostics dialog runs** |
| 8 | The skip | `src/playback/spotifyPlayerClient.ts` | `POST /me/player/next`, with a token from `webApi.getAccessToken` |
| 9 | The token refresh | `SpotifyWebApiClient.getAccessToken` → `accounts.spotify.com/api/token` | shared by 2–8 |

So there are three network doors: the connector (1), `SpotifyWebApiClient` (2–7, 9) and the player client's own
`fetch` (8). **Proposed shape**: one `SpotifyGate` that all three consult before every request. A structural test
(like `purity` and `noOrphanModules`) fails if any other module under `src/` contains a Spotify host name or calls
`fetch` towards one, and is **seen to fail** on a planted bypass.

⚠️ **A defect found while reading, not measured.** `toPlaybackSample` returns `null` for an **error** snapshot
(`src/server.ts:584`), and the observer reads `null` as *nothing playing*: it closes the play in progress as
`playback-stopped` or `pause-idle` (`src/history/PlayObserver.ts:145–150`). So **during every lockout so far, the
play in progress was recorded as if the listener had stopped playback**, and each later error tick is a non-sample.
How many rows this touched is **not measured**: it needs Machine 2's database (or a backup of it), read-only. A
pause built on today's path would repeat the defect, so U12 must decide it (Q4).

**Other facts**:
- `NowPlayingService` already has `pause()` (stop, then wait for the poll in flight) and `resume()` (poll at once),
  built for U7's credentials write (P-49). Only the poll uses them; nothing else stops.
- `recording_gap` holds **one timestamp per failed write**, not an interval. Nothing in the database today records
  an interval when the app was not watching, including container downtime.
- Catch-up plays carry the `not-observed` outcome (`src/history/playStats.ts:37`): the distinction FR-85 needs for
  recovered plays exists already.
- The automation kill switch (`src/playback/AutomationStateStore.ts`) writes `state/automation-state.json` by
  temp-then-rename, and an unreadable or malformed file reads as **CLOSED** (the safe state) with
  `source: 'unreadable'` shown to the user. The precedent for Q9.
- The status bar's indicators open a **detail line** when clicked (`public/app.js` ~1570); none carries a control
  yet. The Spotify indicator's detail would be the first with a button (Q11).
- The connector reports a refusal **as text only** (*"The app has exceeded its rate limits"*), with no status,
  `Retry-After` or reason (audit 2026-10-24). That is why FR-84 needs its one direct request.
- ⚠️ **The refusal body's exact JSON shape was never recorded.** The 2026-10-23 and 2026-10-29 probes printed status,
  `Retry-After` and the reason `QUOTA_EXCEEDED` only. The parser has **no real fixture**: it must read the reason
  defensively, and the first real lockout after release is its acceptance (Section 5).

---

## 3. Questions

### Q1 — What a pause stops, and what keeps running

Every Spotify request stops (FR-83). Not settled: work that does **not** reach Spotify but depends on it.

A) **Only Spotify stops.** MusicBrainz label resolution for tracks that already have an ISRC continues (it is a
different service with its own 1 req/s queue); the label sweep skips just its Spotify ISRC lookup and retries those
rows after resume. Rules cannot act (no snapshots). Backups, export, Settings, Diagnostics, history browsing as
normal ⭐ *recommended*

B) **Everything external stops**: MusicBrainz too, so a pause is a clean "no outbound traffic" switch (the update
check to GitHub included)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q2 — Diagnostics while paused

The Diagnostics dialog makes about four Spotify requests every time it runs (Section 2, row 7).

A) **Skip the Spotify steps while paused**, each shown as *"not checked: paused"* (not ok, not fail), and the
connection step names who paused and since when (or Spotify's wait and its end) ⭐ *recommended*

B) The same, plus a **Check once** button that runs those steps through the gate as a deliberate exception

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q3 — The play in progress when a pause starts

A) **Close it with a new close reason, `observation-paused`**, which the classifier treats like `app-shutdown`
(the outcome is whatever the trail supports, typically `inconclusive`), never as the listener stopping. On resume, a
track still playing opens a **new** play from its current position, as at startup ⭐ *recommended*

B) Keep it open across the pause and join the trails on resume if the same track is still playing (the trail would
contain a gap of unknown length, which the classifier was not built or tested for)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q4 — The existing defect: an error tick is read as "nothing playing"

Section 2: today a refused or failed poll closes the play as if the listener stopped.

A) **Fix it in U12**: an error tick is **not a sample**. The observer skips it, so one failed poll leaves a gap in
the trail (which the classifier already measures as `ev_max_gap_ms`). When the errors become Spotify's wait (FR-84),
the play closes as in Q3 with reason `observation-paused`. Then **measure** how many existing rows were closed this
way (read-only, Machine 2's data), and bring the count to you before any re-classification ⭐ *recommended*

B) Fix it, and re-classify the affected rows within U12 (`npm run reclassify`, dry run first)

C) Leave it: a separate issue

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q5 — How the gap is recorded (FR-85)

A) **A new table of intervals**: started, ended (empty while it lasts), cause (`manual` or `spotify-wait`), and
Spotify's reason when there is one. Written at the start and end of each pause; a pause still open at shutdown is
closed at the next start with the shutdown time. Included in backups (it is in the database) and in the export;
reporting can shade it ⭐ *recommended*

B) The same table, and **also** record when the app was not running at all (an interval from the last heartbeat to
the next start), so container downtime is a recorded gap too. Wider than FR-85; would make "the app was down" visible
for the first time

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q6 — Catching up after a pause

The recently-played catch-up runs only at startup today; plays during a pause would wait until the next restart.

A) **Run it once on every resume** (one request): plays during the pause are recovered as `not-observed`, up to
Spotify's 50 ⭐ *recommended*

B) Leave it at startup only

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q7 — Which refusals start Spotify's wait (FR-84)

Today only the poll backs off; enrichment's and the liked set's own `429`s each fail separately, and the skip's
`429` is recorded but not acted on.

A) **A `429` from any door starts the wait for all.** The quota is the app's, not the endpoint's (measured,
`QUOTA_EXCEEDED`). The connector's text refusal triggers FR-84's one direct read (it carries no `Retry-After`); a
direct `429` already carries one, so no extra request is made. Any `Retry-After`, however short, is honoured by every
door ⭐ *recommended*

B) Only the poll's refusal starts the wait (as FR-84 is worded); the other doors keep failing on their own

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q8 — The direct request that reads Spotify's reason

A) **`GET /me/player/currently-playing`**: the request the two lockout probes used, so its `429` is the one measured.
If it answers `200` (the refusal has already ended), the app resumes at once ⭐ *recommended*

B) `GET /me` (cheaper response, but never measured during a lockout)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q9 — If the pause state file cannot be read

`state/` holds the pause and Spotify's wait (Q40 = A). If the file is unreadable or malformed at startup:

A) **Start paused**, saying so on the Spotify indicator (*"Paused: the pause file could not be read; Resume
rewrites it"*). The direction that sends nothing, matching the automation kill switch, which reads an unreadable file
as CLOSED ⭐ *recommended*

B) Start running, and warn on the indicator (recording is not interrupted by a damaged file, but a pause can be lost)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q10 — What the Status light and the Spotify indicator show

A) **Both `warn`** (yellow, with text). Manual: *"Paused by you since 14:02. Nothing is being recorded."* Spotify's
wait: *"Spotify quota exceeded; waiting until 15:34 (1 h 32 min). Nothing is being recorded."* `fail` stays for real
errors. The glyph differs from `ok` and `fail`, so colour is not the only channel ⭐ *recommended*

B) Manual pause `warn`, Spotify's wait `fail` (it is not your choice, and data is being lost)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q11 — The control itself

A) **One button in the Spotify indicator's detail**, its label saying what it will do: *Pause Spotify* /
*Resume Spotify* / during Spotify's wait *Resume now* (with one line saying another refusal starts a new wait) and
*Stay paused after the wait*. No confirmation dialog (it is reversible). The same buttons on Diagnostics. Both colour
schemes checked ⭐ *recommended*

B) The same, with a confirmation before *Pause* (it stops recording)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

### Q12 — Does U12 add a user story?

A) **Yes, US-35**: *"I can stop the app talking to Spotify without stopping the app, and the history knows when it
was not watching."* Acceptance from FR-83…85 ⭐ *recommended*

B) No story: FR-83…85 are enough for an operational unit

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-17: *"accept all twelve recommendations and write the design"*)

---

## 4. Plan: after the answers

- [x] Collect Q1–Q12; ask follow-ups for anything ambiguous (rule Step 5): all A, no follow-up needed
- [x] If Q4 = A or B: measure the rows closed by error ticks, read-only, on a backup of Machine 2's data (a copy, never the live file); record the count in `audit.md`. **Done on the local fallback copy** (2026-08-26 … 2026-10-24): no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll, cause not distinguishable. Machine 2's history since 2026-10-28 **not measured** (needs a backup from the owner)
- [x] `construction/u12-spotify-request-budget/functional-design/business-logic-model.md`: the gate and its three doors; the connection states (running, paused by hand, Spotify's wait, both) and every transition (pause, resume, refusal, wait expired, *Resume now*, *Stay paused*, restart); FR-84's one read and one try; how the poll, the observer and the catch-up move through them
- [x] `…/functional-design/business-rules.md`: BR-… nothing reaches Spotify while not running (with the structural test and its planted bypass); the wait is never shorter than `Retry-After`; at most one extra request per refusal; the state persisted before it takes effect; the unreadable file (Q9); the play closed with `observation-paused` (Q3); an error tick is not a sample (Q4); the gap interval opened and closed (Q5). Each rule with a test that must be **seen to fail**
- [x] `…/functional-design/domain-entities.md`: the connection state, the pause interval (Q5), Spotify's refusal (status, reason, `Retry-After`, read at)
- [x] `…/functional-design/frontend-components.md`: the Spotify indicator's detail with its buttons (Q11), the Status light (Q10), Diagnostics (Q2). Both colour schemes
- [ ] `HANDOFF.md`, `aidlc-state.md`, `audit.md` updated; completion message; owner approval

## 5. Acceptance that only a live lockout can give (recorded now, run later)

- The first real refusal after release: the indicator shows Spotify's reason and time; **nothing** is sent to Spotify
  until then (counted from the log); exactly one try at the time. Until that happens, FR-84's parsing is tested only
  against a fixture built from the recorded facts (status `429`, `Retry-After`, reason `QUOTA_EXCEEDED`), not a real
  body.
