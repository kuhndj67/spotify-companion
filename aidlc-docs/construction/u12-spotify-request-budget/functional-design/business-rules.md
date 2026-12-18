# U12 — Spotify Request Budget — Business Rules (BR-100 … BR-111)

**Inputs**: FR-83…85 · FD plan Q1–Q12 (all **A**) · NFR-17 · BR-43.5 (never retry a skip) · BR-34.2 (state by
temp-then-rename). ⚙️ marks a **pure** decision (a property-test candidate; PBT numbers at NFR Design). 🔴 marks a
rule whose test must be **seen to fail** on a bad input, or the rule is a belief. ⚖️ marks a value proposed here for
the **owner to confirm at review**.

---

## BR-100 — One gate, three doors (FR-83)

- **100.1** Every request to Spotify asks `SpotifyGate.admit(door, purpose)` **immediately before** it is sent, and is
  sent only on `admit`. Asking earlier (at scheduling time) is not enough: the mode can change between.
- **100.2 The doors**: (1) the connector tool call (`SpotifyMcpClient`), (2) `SpotifyWebApiClient`, both `get` and
  the token refresh, (3) `SpotifyPlayerClient`'s `POST /me/player/next`. `listToolNames` (`/api/health`) talks only
  to the local child process and is not a door.
- **100.3** 🔴 A structural test fails when any file under `src/` other than the three door modules contains a Spotify
  host (`api.spotify.com`, `accounts.spotify.com`) or passes one to `fetch`; and a test per door fails if the door
  sends while the gate denies (a fake gate that denies, a fake transport that records). Each is **seen to fail** on a
  planted bypass.
- **100.4 A denial is not an answer.** It raises `SpotifyPausedError`, and every caller treats it as *not attempted*:
  enrichment caches nothing; the liked set keeps its last value and `asOf`; a label row stays pending (never
  `unknown`/`error`); the catch-up does not run; playback context stays unknown; a skip attempt is refused with the
  new reason **`spotify-paused`** (BR-43.5 unchanged: it is not retried); the manual liked refresh answers with the
  status it still holds. 🔴 per caller: a denial must not write what a Spotify failure would.
- **100.5** MusicBrainz, the update check, backups, export, Settings and history keep running in every mode (Q1 = A).

## BR-101 — The mode is a function of the state and the clock ⚙️

- **101.1** `connectionMode(state, now)` → `running | paused | waiting | trial | unreadable`, as in the logic
  model §2. `paused` whenever the manual fact is set, whatever the wait. `waiting` iff no manual fact and
  `now < until`. `trial` iff no manual fact, a wait, `now ≥ until`, and its try not yet answered.
- **101.2** `admit(mode, door, purpose)`: `running` admits all; `trial` admits **only** door 1 with purpose `poll`
  (and BR-103.3's one read); every other mode denies all. ⚙️ property: no closed mode admits anything but BR-103.3.
- **101.3** The clock is read once per decision and is injectable (`now`), as in `api.ts`.

## BR-102 — Pause and resume by hand (FR-83, Q39, Q11)

- **102.1** *Pause* sets the manual fact (`since = now`); if already set, nothing changes (idempotent). During a wait
  it is *Stay paused after the wait*: the wait is kept.
- **102.2** *Resume* clears the manual fact **and** any wait (*Resume now*), and the next poll is sent at once.
- **102.3 Saved before it takes effect, with one asymmetry.** Each action writes the state file first (BR-105).
  If the write **fails**: *Pause* still closes the gate in memory (sending nothing is the safe direction) and the
  indicator says *"Paused, but not saved: a restart would resume"*; *Resume* does **not** take effect (`503`, the
  gate stays closed, the indicator says why). 🔴 both branches with a failing writer.
- **102.4** The routes accept exactly `{"action":"pause"}` or `{"action":"resume"}`; anything else is `400` (as
  `/api/automation` accepts only a boolean). They pass the same access policy as every route (`decideAccess`).

## BR-103 — A refusal starts Spotify's wait (FR-84, Q7, Q8)

- **103.1 Trigger**: a rate-limit refusal at **any** door: a `429` from door 2 or 3, or the connector's text refusal
  at door 1 (`isRateLimited`, `pollBackoff.ts`).
- **103.2 A direct `429` with `Retry-After`** starts the wait at once: `until = receivedAt + Retry-After`. No extra
  request.
- **103.3 The connector's refusal** (no status, no `Retry-After`) triggers **one** read: `GET
  /me/player/currently-playing`, admitted by the gate as purpose `read-reason` even in a closed mode. **At most one per
  refusal, none while a read is in flight or a wait is in force.** 🔴 a burst of refusals produces one read.
  - `429` + `Retry-After` → the wait, `until = readAt + Retry-After`.
  - `200` or `204` → no wait; the poll returns to its interval.
  - Anything else (a `429` without `Retry-After`, a network error, `5xx`) → no wait; NFR-17's schedule for the poll.
- **103.4** `Retry-After` is read as whole seconds (Spotify's form, as measured). Missing, negative or not a number →
  treated as absent (no wait). It is honoured **however long** (the measured ones were 1.5 h and 1.6 h); the owner can
  override. ⚙️ `parseRetryAfter`. 🔴 `"abc"`, `"-5"`, `""` produce no wait.
- **103.5 The reason** is read from the body **defensively** (`error.reason`, else `reason`, else `error.message`,
  else none), clipped to 200 characters. A body that does not parse leaves the reason empty, never fails the wait. ⚠️
  Tested against a fixture built from the recorded facts (status `429`, reason `QUOTA_EXCEEDED`); the real body's
  shape is **unmeasured** until the next lockout (plan §5).
- **103.6** The wait is never shorter than `Retry-After` (⚙️ property over `receivedAt`, `Retry-After`, `now`).

## BR-104 — The end of the wait: one try

- **104.1** At `until` the mode becomes `trial`: the poll is admitted once; every other door stays closed.
- **104.2** The poll answers (a track or nothing playing) → the wait is cleared and saved, the mode is `running`, and
  BR-109's catch-up runs. The poll is refused → BR-103 again (one read, a new `until`). Any other error → stays
  `trial`, the poll retries on NFR-17's schedule (never faster than the base interval).
- **104.3** A manual pause in force at `until` keeps the mode `paused`; the wait is cleared from view but nothing is
  tried until *Resume*.

## BR-105 — The state survives a restart (Q40, Q9)

- **105.1** `state/spotify-connection.json` (never `data/` or `config/`), written by temp-then-rename (BR-34.2),
  holding the manual fact and the wait (`until` as UTC ISO-8601, reason, status, read at). Missing file = `running`
  (a fresh install).
- **105.2** Read **before the first Spotify request** at startup. A wait whose `until` has passed starts in `trial`.
- **105.3** Unreadable, invalid JSON, or the wrong shape → mode `unreadable` (closed), with the cause shown (*"the
  pause file could not be read; Resume rewrites it"*). *Resume* writes a fresh file. 🔴 a truncated file, a wrong
  type, a stray field of the wrong kind.

## BR-106 — The poll while closed

- **106.1** The loop keeps the base interval and publishes a **paused snapshot** each tick, with no request. 🔴 a
  closed-mode test counts zero connector calls over many ticks.
- **106.2** U7's quiesce (`pause()`/`resume()`) is unchanged; after it, the first poll still asks the gate.
- **106.3** The poll's NFR-17 backoff state is reset when the mode changes to `running` by *Resume*.

## BR-107 — What the observer is given (FR-85, Q3, Q4) ⚙️

- **107.1** `observerInput(snapshot)` → `sample | nothing | not-observed(cause)`; total over every snapshot variant
  (exhaustive at compile time).
- **107.2** An **error** snapshot is `not-observed(errors)`, never `nothing`. 🔴 an error tick mid-track does **not**
  close the play (this test **fails on today's code**: the positive control for the fix).
- **107.3** A run of non-samples longer than **15 s** (approved 2026-12-17) (three missed polls at 5 s) closes the play
  `observation-lost`, ended at its last sample. Why a bound: if a track change happens during a long unobserved run,
  closing on `track-change` would let the classifier call it a skip the listener never made. Below the bound the
  classifier's existing accounting already handles the gap (listened time is credited up to the wall time between
  samples, and the 55 s unobserved-tail rule).
- **107.4** A **paused** snapshot closes the play `observation-paused` on the first paused tick, ended at its last
  sample. On resume, a track still playing opens a **new** play from its current position.
- **107.5** The two new close reasons classify like `app-shutdown` (`completed` at or above the threshold, else
  `unknown`), **never** `skipped`. 🔴 property: no trail closed with either reason classifies `skipped`.

## BR-108 — The gap is recorded (FR-85, Q5)

- **108.1** One `observation_gap` row per continuous interval without observation: opened when the observer first
  receives `not-observed` **and** the run passes BR-107.3's bound, or at once on a paused tick; `started_at` = the last
  observation before it (or the pause time if later); closed at the first `sample` or `nothing` after it.
- **108.2** It carries every **cause** seen during the interval, in order of first appearance (`errors`, `paused`,
  `spotify-wait`, `unreadable-state`) and Spotify's reason and `until` if there was a wait.
- **108.3** Open at a graceful shutdown → closed at the shutdown time. Still open at the next start (an ungraceful
  stop) → closed at the start time with `end_inferred = 1`. Never left open across a start. 🔴
- **108.4** A failed gap write follows the play write's rule: counted in `recording_gap`, never fatal, never retried
  into a duplicate.
- **108.5** The export's `coverage` block lists every gap that overlaps the exported range (CSV comment lines; JSON
  `coverage.observationGaps`). Backups carry the table because it is in the database.

## BR-109 — Catch-up after a pause (Q6)

- **109.1** When the mode reaches `running` from `paused`, `waiting`, `trial` or `unreadable` and the first poll has
  answered, the recently-played catch-up runs **once** (one request). Not on a failed try; not more than once per
  transition. 🔴 resume twice in quick succession → one catch-up per transition that reached `running`.

## BR-110 — What is shown (Q2, Q10, Q11)

- **110.1** The Spotify indicator in a closed mode is `warn` with its own glyph and a sentence naming the mode, since
  when, until when and why (logic model §6). `fail` remains for real errors. Colour is never the only channel.
- **110.2** The Status light includes that sentence at `warn` (Q10 = A).
- **110.3** Diagnostics: every step that would reach Spotify is `skip`, *"not checked: paused"* (or *waiting*), and
  sends nothing; a *Spotify connection* step states the mode (Q2 = A).

## BR-111 — It can be checked from the log

- **111.1** One log line per mode change (from, to, cause, `until`), and per denied request **once per door per
  minute** at most (a count), so *"nothing was sent during the wait"* can be checked from the log at the live
  acceptance (plan §5).
