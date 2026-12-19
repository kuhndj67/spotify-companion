# U12 — Spotify Request Budget — Code Summary

**Branch**: `u12-code-generation` · **Plan**: [`u12-code-generation-plan.md`](../../plans/u12-code-generation-plan.md)
(approved 2026-12-18) · one commit per step, `npm run verify` green after each. Details, every deviation and each step's
positive controls are in the plan, per step; this page is the overview.

## What was built, by step

| Step | What | Where |
|---|---|---|
| 1 | The pure model: modes, `admit`, `Retry-After`, the refusal reason, the view and its sentences, transitions | `src/spotify/connection.ts` |
| 2 | The state file, strictly validated; an unreadable file is a closed mode | `src/spotify/ConnectionStateStore.ts` |
| 3 | The gate: admit, pause/resume (save, then act), refusals, the single-flight reason read, the denial log | `src/spotify/SpotifyGate.ts` |
| 4–6 | The three doors ask the gate immediately before sending: Web API client, player client, connector call | `webApiClient.ts`, `spotifyPlayerClient.ts`, `spotifyMcpClient.ts`, `server.ts` |
| 7 | The structural guard: no Spotify host outside the three doors; each door's `admit` seen to fail when removed | `test/spotifyGateStructure.test.ts` |
| 8 | An error tick no longer ends a play; a pause closes it as `observation-paused`, a long error run as `observation-lost` | `src/history/observerInput.ts`, `PlayObserver.ts` |
| 9 | Migration 9, `observation_gap`, and the gap recorder | `migrations.ts`, `observationGap.ts`, `ObservationGapRecorder.ts` |
| 10 | The export lists the gaps overlapping its range | `src/export/` |
| 11 | The poll loop: closed modes publish a paused snapshot with no call; the trial; backoff reset; re-timing | `src/nowPlayingService.ts` |
| 12 | Every caller treats a denial as not attempted; the catch-up once per return to running; Diagnostics | `LikedSetCache`, `RecentlyPlayedBackfill`, `LabelBackfillJob`, `playbackContext`, `diagnostics.ts`, `CatchUpOnResume.ts` |
| 13 | `GET`/`POST /api/spotify-connection`; startup order pinned | `src/api.ts`, `server.ts` |
| 14 | The indicator, the Status light, the buttons; checked by hand on `:3011`, light and dark | `src/ui/statusBar.ts`, `public/` |
| 15 | Documents | `state/.gitkeep`, compose comments, install guides, CONTRIBUTING, CLAUDE.md |
| 16 | `1.0.0-beta.11`; this summary and the release-notes draft | `package.json`, compose tags, install guides |

## Defects found by the work itself

Each now fails a test if undone.

- 🔴 **An error tick ended the play in progress** as if nothing were playing (the defect the plan named; seen failing
  first, Step 8).
- 🟠 **A paused tick counted as an idle poll and an `ok` connector request**, and a denied skip or context read as a
  Spotify request: the metrics would have shown traffic while the app was silent (Steps 11–12).
- 🟠 **A Diagnostics sweep during `trial` would have spent the trial's one poll** (Step 12).
- 🟠 Found only by hand (Step 14): the main panel read *Nothing playing* for a paused snapshot; keyboard focus was lost
  on every tick, so *Pause Spotify* could not be reached from the keyboard.
- 🟡 Test traps, now in CONTRIBUTING: a fake with an old method signature type-checked and hung the suite; a hang
  reports *cancelled*, not *fail*; at a 5 ms interval Windows' 15 ms timer tick hid a mutant.

## Not done here (owner's decision)

- **Pre-existing**: the label sweep's ISRC recovery fetches up to 25 tracks per sweep and never stores the ISRC, so it
  repeats the same requests every sweep (plan, Step 12).
- **Not covered by the design**: after a start in a closed mode, the liked set is not loaded until the label interval
  (6 h by default); BR-109 reloads only the catch-up on Resume (plan, Step 13).
- Build & Test: the Machine 2 backup, the Q4 count on a copy, the `:3011` rehearsal with Machine 2's data, the release,
  and the live acceptance at the next lockout.

## Release notes draft (`v1.0.0-beta.11`)

> **Pause Spotify, and ride out Spotify's lockouts**
>
> - **Pause Spotify** from the Spotify indicator in the status bar. While paused the app sends nothing to Spotify;
>   the page, your history, backups, Settings and Diagnostics keep working, but no plays are recorded. **Resume** ends
>   it. The pause survives a restart and an update.
> - **When Spotify locks the app out** (*quota exceeded*), the app now reads how long Spotify asks it to wait, sends
>   nothing until then, and tries once. The indicator says why and until when, in your local time. **Resume now** ends
>   the wait early; **Stay paused after the wait** keeps the app paused when it ends.
> - **Paused time is recorded as a gap, not as silence.** A pause no longer ends the play in progress as *stopped*, and a
>   brief error no longer does either. Exports list the gaps in their coverage block (JSON `coverage.observationGaps`,
>   CSV comment lines).
> - Diagnostics opens with a *Spotify connection* line, and shows *Not checked* rather than failures while paused.
>
> **Upgrading**: the database moves to schema 9 (a backup is taken first, as for every migration).
>
> **Going back to `1.0.0-beta.10`** works, with three limits: it ignores the pause (a paused app resumes polling); it
> records no gaps (a gap left open is closed the next time `beta.11` starts); and a backup taken by `beta.11` cannot be
> restored into `beta.10`.
