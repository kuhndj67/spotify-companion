# U12 NFR Design Patterns — Spotify Request Budget

**Unit**: U12 · **Date**: 2026-12-17 · **Plan**: [`u12-nfr-design-plan.md`](../../plans/u12-nfr-design-plan.md) — Q1–Q4 all A
**Allocates**: **P-102…P-111** · components and properties in [`logical-components.md`](logical-components.md)

The common thread: **a closed gate is seen to send nothing, through the code path production uses, and a denial is
never mistaken for Spotify's answer.** The failure this unit is built against has already happened once in this
codebase in a neighbouring form: a non-track snapshot read as *nothing playing* (FD, BR-107.2).

Scalability: **not applicable** (one user, one connection, three doors). Performance: one in-memory decision per
request; one file write per mode change. Availability: the page, Settings, Diagnostics and backups do not depend on
Spotify; recording stops while paused **and says so** (P-110).

---

## P-102 — One decision, three callers (BR-100, BR-101)

**Problem**: three network doors in three modules; each could grow its own idea of *paused*.

**Pattern**: `connectionMode(state, now, trialAnswered)` and `admit(mode, door, purpose)` are pure (LC-97) and are the
only place the decision is made. `SpotifyGate` (LC-98) holds the state and calls them; the doors hold a reference to
the gate and nothing else about the connection. No door reads the state file, the clock or a flag of its own.

## P-103 — Ask at the last moment, inside the door (BR-100.1)

**Problem**: a scheduler that checks *"am I paused?"* before queueing work leaves a window in which the mode changes
and the request still goes.

**Pattern**: each door calls `gate.admit(...)` **immediately before** its network call, in the same synchronous step
that starts it: `SpotifyWebApiClient.get` and `#refreshAccessToken` before `fetch`; `SpotifyPlayerClient.skipToNext`
before its `fetch`; `SpotifyMcpClient.#callToolText` before `client.callTool`. Callers higher up may also check (to
avoid useless work), but correctness never depends on them.

## P-104 — A denial is a type, caught by class (BR-100.4)

**Problem**: the codebase's error handling reads Spotify failures from messages (`isRateLimited(text)`,
`McpToolError.toolText`) and records some of them (a label row `error`, a skip `failed`). A denial that looked like
any of those would be written into the history as Spotify's answer.

**Pattern**: `SpotifyPausedError` (LC-98) extends `Error` directly, is never a `SpotifyApiError` or `McpToolError`, and
carries no text that `isRateLimited` or `isMcpErrorText` matches (a property, PBT-108). Its **message is a fixed
sentence per mode**; Spotify's reason (free text, which could contain *rate limit* or *429*) travels in a field,
**never in the message**, because `isRateLimited` matches those words anywhere in a text (`/rate limit|…|\b429\b/i`). Each existing `catch` on a
Spotify path is reviewed and gains an `instanceof SpotifyPausedError` branch **first**, mapping to *not attempted*
(BR-100.4's list). The guard tests (below) drive each caller with a denying gate and assert what it did **not** write.

## P-105 — The clock, not a timer (BR-101.3, BR-104)

**Problem**: measured, Node 22.17: `setTimeout(fn, 2**31)` warns `TimeoutOverflowWarning` and fires after **2 ms**. A
timer set to Spotify's `Retry-After` would end a wait longer than ~24.8 days at once, and any timer would need
cancelling on every override.

**Pattern**: no timer is ever set to `until`. The mode is computed from the clock whenever it is needed: on every poll
tick (the loop's existing base-interval timer, which never exceeds a few minutes) and on every `admit`. The end of a
wait is noticed on the first tick at or after `until`. `now` is injected (as in `api.ts`), so tests move the clock
instead of waiting.

## P-106 — Single flight for the reason read (BR-103.3)

**Pattern**: the read is one promise held by the gate; a refusal while it is pending awaits the same promise; a
refusal while a wait is in force does nothing. The read is the gate's own request (purpose `read-reason`), made
through `SpotifyWebApiClient` so it passes the same door code (P-103) with the one admission `admit` allows in a
closed mode. A test fires many refusals concurrently and counts one read.

## P-107 — Save, then act, with the safe asymmetry (BR-102.3, BR-105)

**Pattern**: `ConnectionStateStore` (LC-99) writes by temp-then-rename (the existing `writeFileAtomic`) and returns
`{ ok } | { ok: false, reason }`, never throws. The gate applies a transition only after the write, except *Pause*,
which closes in memory first and records `saved: false` on failure. *Resume* with a failed write leaves the gate
closed and the route answers `503` with the state **read back**, as `/api/automation` does. A store test with a writer
that fails proves both branches.

## P-108 — Load before the first request, fail closed (BR-105.2–105.3)

**Pattern**: the store is read at startup **before** `nowPlaying.start()`, the catch-up, the liked-set refresh and the
label sweep are started, so no request can precede it. A load result of `unreadable` puts the gate in mode
`unreadable` (closed) with the cause; the file is not touched until *Resume* rewrites it. Positive controls: a
truncated file, invalid JSON, a wrong type in `until`, a missing file (which is `running`, a fresh install).

## P-109 — An observer input that cannot be confused (BR-107)

**Problem**: `toPlaybackSample` returned `null` for both *nothing playing* and *error*, and the observer had one meaning
for `null`.

**Pattern**: `observerInput(snapshot)` (LC-104) returns a tagged union, exhaustive over the four snapshot variants
(a `never` check at compile time). `PlayObserver` gains `notObserved(cause, atMs)` beside `observe(...)`; `null`
remains only for *Spotify answered: nothing playing*. The 15 s bound and the paused close are decided in the observer
from the trail's last sample time, which it already holds. The test of BR-107.2 is written first and **fails on
today's code** (the positive control for the fix).

## P-110 — Say it in words, from one derivation (BR-110)

**Pattern**: the indicator, the Status light, the Diagnostics step and the routes all render `describeConnection(view,
now)` (pure, LC-97), so the sentence is identical everywhere and tested once. `statusBar.ts` decides level and glyph;
`app.js` only paints. Both colour schemes are checked by hand at Code Generation's UI step.

## P-111 — Fixed values are code, not configuration (Q4 = A)

**Pattern**: `OBSERVATION_LOST_AFTER_MS = 15_000`, the reason-clip length (200), and the denial-log interval
(60 000 ms) are named constants with their reason beside them, not environment settings. Two deployments never
record differently by configuration; a change is a reviewed design change. Tests import the constant rather than
repeating its value, and one test asserts the value itself so a change is visible in review.

---

## Verification before release (Q3 = A)

1. **The suite**: every mode and transition with fakes (a connector that refuses as text, a `429` with
   `Retry-After` and a body built from the recorded facts, a `200`, a `204`, a network error), with an injected clock.
2. **By hand on `:3011`** (`npm run verify:up -- --candidate`), recorded in the unit's code records:
   pause → **zero** Spotify requests logged for at least 5 minutes (BR-111 counts) → restart → still paused → resume →
   the catch-up runs once and the poll returns; the indicator and Status light read correctly in light and dark.
   `verify:down` proves the live setup unchanged.
3. **Live acceptance at the next real lockout** (FD plan §5): the reason and time shown, nothing sent until then
   (from the log), one try at the time. Until then FR-84 is verified against fakes only, and is recorded as such.
