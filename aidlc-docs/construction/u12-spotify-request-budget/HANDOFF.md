# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-16) — Functional Design plan written; Q1–Q12 wait for the owner

[`plans/u12-functional-design-plan.md`](../plans/u12-functional-design-plan.md): Q1–Q12 for the owner. Requirements
**FR-83…85** ratified 2026-12-16 (`requirements.md` §3.11; Questions 38 = A, 39 = X, 40 = A).

Read from the code for the plan (not measured live; nothing sent to Spotify):
- **Nine paths reach Spotify through three doors**: the connector (the poll, and its own token refresh),
  `SpotifyWebApiClient` (enrichment, liked set, catch-up, label sweep ISRCs, playback context, Diagnostics, the
  token refresh) and the skip's own `fetch`. The gate must cover all three, with a structural test that catches a
  planted bypass.
- ⚠️ **Defect found**: an error snapshot reaches the observer as *nothing playing*, so during lockouts the play in
  progress was closed as if the listener stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`). Row
  count not measured (Q4).
- The refusal body's JSON shape was never recorded; FR-84's parser has no real fixture until the next lockout.

Branch: `spotify-request-budget`. Nothing built.
