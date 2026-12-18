# NFR Design Plan — U12: Spotify Request Budget

**Date**: 2026-12-17 · **Stage**: CONSTRUCTION — NFR Design, Unit U12
**Status**: Q1–Q4 all **A** (owner, 2026-12-17). Deliverables written: `nfr-design/nfr-design-patterns.md` (**P-102…P-111**), `nfr-design/logical-components.md` (**LC-97…LC-109**, **PBT-101…PBT-110**); ✅ **NFR Design APPROVED** (owner, 2026-12-17).
**Workspace root**: `D:/Software/Spotify` · **Project type**: Brownfield
**Inputs**: U12 Functional Design (**approved 2026-12-17**, with the 15 s bound): `business-rules.md` **BR-100…BR-111**,
`business-logic-model.md`, `domain-entities.md`, `frontend-components.md` · NFR-13 (degrade, never crash) · NFR-17
(Spotify 429) · NFR-20/21 (property tests, seeds logged) · FR-76 (backup before a migration) · BR-34.2 (state by
temp-then-rename)

**NFR Requirements: SKIPPED**, as for U1–U11.

> **U12's non-functional risk is a gate that believes it is closed.** A door that sends while paused, a caller that
> reads a denial as Spotify's answer and writes it into the history, a timer that ends a wait early, a test that
> passes because the fake was never asked. The bias of every pattern: **each door is seen to send nothing while the
> gate is closed, through the same code path production uses, and each guard is seen to fail on a planted bypass.**

---

## 1. Unit context

| | |
|---|---|
| **Allocates** | **P-102 …** · **LC-97 …** · **PBT-101 …** (U11 ended at P-101, LC-96, PBT-100; checked unused) |
| **Schema** | **Version 9**: one additive table, `observation_gap` (Q2) |
| **Dependencies** | **None new.** `node:fs` (state file, the existing `writeFileAtomic`), the existing clients |
| **Scalability** | **Not applicable, with reason**: one user, one connection, three doors. `observation_gap` grows by one row per interruption |
| **Performance** | One in-memory decision per request (no I/O). The state file is written only on a mode change |
| **Availability** | The point of the unit: the page, Settings, Diagnostics and backups stay up while Spotify is unreachable or paused. Recording is interrupted **by design** while paused, and says so |

## 2. Facts measured for this plan (2026-12-17)

| | |
|---|---|
| **Spotify hosts in `src/`** | `api.spotify.com` in `spotify/webApiClient.ts` and `playback/spotifyPlayerClient.ts`; `accounts.spotify.com` in `spotify/webApiClient.ts` only. `open.spotify.com` appears in `musicbrainz/MusicBrainzClient.ts` as a **query parameter sent to MusicBrainz**, not a request to Spotify; `developer.spotify.com` in a help sentence. So a scan for the two API hosts finds exactly the two door files today |
| **The connector's requests** | Made by the child process, invisible to an in-process interceptor. Door 1 is therefore gated at `SpotifyMcpClient`'s tool call, and only a test of that call can prove it |
| ⚠️ **`setTimeout` cannot wait long** | Node caps a timer at 2³¹−1 ms (~24.8 days). **Measured** (Node 22.17, here): `setTimeout(fn, 2**31)` warned `TimeoutOverflowWarning` and fired after **2 ms**. A single timer set to Spotify's `Retry-After` would end a very long wait **at once**. The design needs no long timer: the mode is computed from the clock on every tick (BR-101.3), so the poll's existing 5 s cadence is the only timer (P-105) |
| **Precedents** | `test/accessStructure.test.ts` and `purity.test.ts` scan code with comments stripped, each with a planted violation as its positive control; `AutomationStateStore` (temp-then-rename, `unreadable` source) |

## 3. Patterns already implied by the FD (stated here, not asked)

- **One decision** (P-102): `connectionMode` and `admit` are pure; the three doors call the same `SpotifyGate`, and
  none keeps its own notion of *paused*.
- **Ask at the last moment** (P-103, BR-100.1): the gate is asked inside each door, immediately before the network
  call, never by the scheduler.
- **A denial is a type, not a message** (P-104): `SpotifyPausedError` is caught **by class**; no caller parses its
  text, and no existing `catch` that records a Spotify failure can receive it unchanged (each is reviewed).
- **The clock, not a timer** (P-105): no timer is set to `until`; every tick recomputes the mode.
- **Single flight** (P-106): BR-103.3's read is one shared promise; concurrent refusals await it.
- **Save, then act, with the safe asymmetry** (P-107, BR-102.3): *Pause* closes in memory even if the write fails;
  *Resume* never opens without a saved file.
- **Property tests** (PBT-101…): `connectionMode`, `admit` (no closed mode admits beyond `poll`/`read-reason`),
  `parseRetryAfter`, the wait never shorter than `Retry-After`, `observerInput` (total; an error is never
  `nothing`), the two new close reasons never classify `skipped`, the gap record's open/close sequence.

---

## 4. Questions

### Q1 — How a bypass of the gate is caught

| | Option |
|---|---|
| **A** | ⭐ **A source scan plus a test per door.** The scan (in `accessStructure.test.ts`'s idiom) fails if `api.spotify.com` or `accounts.spotify.com` appears in code outside the two door files; each door has a test with a **denying** gate and a recording fake transport (`fetch`, the MCP client) that fails if anything is sent. Every one is seen to fail on a planted bypass |
| **B** | **A, plus a suite-wide trap**: every test runs with `fetch` replaced by one that fails on a Spotify host unless the test opted in. Catches a test that reaches Spotify by accident, at the cost of touching the whole suite's setup; it still cannot see the connector's child process |

[Answer]: **A** (owner, 2026-12-17: *"accept all four recommendations and write the NFR design"*)

### Q2 — Where the gap record lives

| | Option |
|---|---|
| **A** | ⭐ **In the history database**, migration 9 (additive). FR-76 already takes a backup before any migration, and restore, export and the backup verifier see the gaps with the plays they explain |
| **B** | **In `state/`** as a JSON file: no migration, but a backup and an export would leave out the gaps, and a restore would separate plays from their explanation |

[Answer]: **A** (owner, 2026-12-17: *"accept all four recommendations and write the NFR design"*)

### Q3 — How it is verified before release

A refusal cannot be made to order: Spotify chooses when.

| | Option |
|---|---|
| **A** | ⭐ **In the suite, and by hand on `:3011`**: the suite drives every mode and transition with fakes (a connector that refuses, a `429` with `Retry-After` and a body built from the recorded facts). On the verification install: pause, see **zero** Spotify requests in the log for several minutes (BR-111), restart and see it still paused, resume and see the catch-up run once. FR-84 against a real refusal is the **live acceptance at the next lockout** (FD plan §5) |
| **B** | **A, plus a fault-injection setting** (e.g. an environment variable that makes the app treat the next poll as refused) so `:3011` can exercise the wait end to end. Closer to real, but a code path in the shipped image that exists only to pretend Spotify refused |

[Answer]: **A** (owner, 2026-12-17: *"accept all four recommendations and write the NFR design"*)

### Q4 — The 15 s bound and the new constants

The bound decides how a play is closed, so it changes recorded data.

| | Option |
|---|---|
| **A** | ⭐ **Constants in code**, named and documented with their reason (`OBSERVATION_LOST_AFTER_MS = 15_000`); changing one is a design change through review, and two deployments never record differently by configuration |
| **B** | **Environment settings with defaults**, like the classifier's tolerances (`JITTER_TOLERANCE_MS`, …) |

[Answer]: **A** (owner, 2026-12-17: *"accept all four recommendations and write the NFR design"*)

---

## 5. Plan: after the answers

- [x] Collect Q1–Q4; follow-ups for anything ambiguous
- [x] `construction/u12-spotify-request-budget/nfr-design/nfr-design-patterns.md`: **P-102 …**, each pattern tied to its BR and its failing test
- [x] `…/nfr-design/logical-components.md`: **LC-97 …** (the gate, the connection state store, the refusal reader, the three door changes, the poll loop's paused tick, the observer input and the gap recorder, migration 9, the routes, the indicator and Diagnostics, the structural guard) and **PBT-101 …**
- [ ] `HANDOFF.md`, `aidlc-state.md`, `audit.md` updated; completion message; owner approval
