# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-18) — Infrastructure Design WRITTEN (Q1 = A); awaiting the owner's approval

[`infrastructure-design/infrastructure-design.md`](infrastructure-design/infrastructure-design.md) (**IN-U12-1…6**) ·
[`infrastructure-design/deployment-architecture.md`](infrastructure-design/deployment-architecture.md). No compose
change; `state/spotify-connection.json` derives its path from the automation state file's folder.

⛔ **Needs the owner later** (Build & Test, before the release): a **Create backup** archive from Machine 2, copied to
this PC outside the tracked tree. It feeds the Q4 count (read-only, a copy) and the `:3011` rehearsal (IN-U12-4).

⚠️ The rehearsal uses `verify:up`'s **placeholder** credentials with `--poll-ms 5000`, never `--probe-credentials`:
real credentials would poll on the same Spotify app registration as Machine 2.

Next after approval: the Code Generation plan.

## Earlier

- 2026-12-17: Infrastructure Design plan (Q1); measured that schema-8 code opens a schema-9 database and applies nothing.
- 2026-12-17: NFR Design written and **approved** (P-102…111, LC-97…109, PBT-101…110).
- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
