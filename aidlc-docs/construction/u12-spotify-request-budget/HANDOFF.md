# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-18) — Code Generation, on branch `u12-code-generation` (from `main` after PR #36)

Plan: [`plans/u12-code-generation-plan.md`](../plans/u12-code-generation-plan.md), 16 steps, approved. **Steps 1–3 done**
(Part A: `src/spotify/connection.ts`, `ConnectionStateStore.ts`, `SpotifyGate.ts`; PBT-101…106, 108). Steps 4–7 done (Part B:
all three doors ask the gate, built in `server.ts`; the structural guard). Steps 8–9 done (the
error-tick defect fixed, seen failing first; schema 9 and the gap recorder). Step 10 done (gaps in the export):
**Part C done.** **Part D done** (Steps 11–13: the poll loop asks the gate; callers treat a denial as not attempted; startup and the
`/api/spotify-connection` routes). Step 14 done (indicator, Status light, buttons; checked by hand on `:3011`, light and dark). Step 15 done (documents).
**Next: Step 16** (version and release-notes draft). ⚠️ Open for the owner (plan,
Steps 12–13): the label sweep's ISRC recovery never stores what it fetches; a start in a closed mode leaves the liked set
unloaded until the label interval. Not deployable until Part D
is done.

Machine 2 (2026-12-18, through the deploy task): recreated by the owner's request, running and healthy on
`1.0.0-beta.10` with `POLL_INTERVAL_MS=7000`.

⛔ **Needs the owner later** (Build & Test): a **Create backup** archive from Machine 2.

## Earlier

- 2026-12-18: Code Generation plan approved (Q1 = A, Q2 = A); PR #36 (design) merged; poll on Machine 2 set to 7 s.
- 2026-12-18: Infrastructure Design written and **approved** (IN-U12-1…6).
- 2026-12-17: Infrastructure Design plan (Q1); measured that schema-8 code opens a schema-9 database and applies nothing.
- 2026-12-17: NFR Design written and **approved** (P-102…111, LC-97…109, PBT-101…110).
- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
