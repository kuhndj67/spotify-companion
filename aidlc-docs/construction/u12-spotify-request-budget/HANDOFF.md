# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-18) — Design ✅ (FD, NFR, Infrastructure); Code Generation plan written, Q1–Q2 and approval wait for the owner

[`plans/u12-code-generation-plan.md`](../plans/u12-code-generation-plan.md): 16 steps in five parts (pure decisions
and the gate; the three doors and the structural guard; what the history sees; wiring; screen and documents). Q1:
push this branch as the design pull request first (precedent), then code on `u12-code-generation`. Q2: the owner
sets `POLL_INTERVAL_MS: 5000` on Machine 2 now, by hand.

⚠️ **Corrected 2026-12-18**: the 5 s poll change (`157b07c`) was never pushed or released; `1.0.0-beta.10` polls at
**3 s** (measured at the tag). An earlier note here and in the units plan said Machine 2 polled at 5 s; it was not
checked. ✅ **Re-checked over the share (`U:/companion-server/compose.yaml`)**: the owner did edit it by hand,
`POLL_INTERVAL_MS: 5000` since 2026-10-30 20:54. Whether the running container was recreated after that is not
visible from here.

⛔ **Needs the owner later** (Build & Test): a **Create backup** archive from Machine 2.

## Earlier

- 2026-12-18: Infrastructure Design written and **approved** (IN-U12-1…6).
- 2026-12-17: Infrastructure Design plan (Q1); measured that schema-8 code opens a schema-9 database and applies nothing.
- 2026-12-17: NFR Design written and **approved** (P-102…111, LC-97…109, PBT-101…110).
- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
