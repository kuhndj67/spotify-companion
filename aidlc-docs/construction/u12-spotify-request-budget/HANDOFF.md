# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-17) — FD ✅, NFR Design ✅; Infrastructure Design plan written, Q1 waits for the owner

[`plans/u12-infrastructure-design-plan.md`](../plans/u12-infrastructure-design-plan.md): one question, how the first
start on Machine 2 is rehearsed (recommended: a backup from Machine 2, measured for the Q4 defect, restored into
`:3011` and checked there before the release). No compose change: the state file's path is derived from the
automation state file's folder, as U10's files are.

Measured for the plan, on a copy of the local fallback database: today's code (schema 8) opens a schema-9 database,
applies nothing and reads every play, so a rollback to `beta.10` runs, but it ignores a pause and records no gaps.

## Earlier

- 2026-12-17: NFR Design written and **approved** (P-102…111, LC-97…109, PBT-101…110).
- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
