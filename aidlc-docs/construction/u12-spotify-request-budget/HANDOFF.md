# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-17) — NFR Design WRITTEN (plan Q1–Q4 all A); awaiting the owner's approval

[`nfr-design/nfr-design-patterns.md`](nfr-design/nfr-design-patterns.md) (**P-102…P-111**) ·
[`nfr-design/logical-components.md`](nfr-design/logical-components.md) (**LC-97…LC-109**, **PBT-101…PBT-110**).
No new dependency; schema version 9 (`observation_gap`). Verification: the suite with fakes, then by hand on `:3011`
(pause → zero requests → restart → still paused → resume → one catch-up), then the live acceptance at the next real
lockout.

Measured for the design: `setTimeout(fn, 2**31)` fires after 2 ms (Node 22.17), so the wait is read from the clock
on every tick (P-105). The backup verifier derives known tables from the migrations, so migration 9 needs no verifier
change; an older app refuses a version-9 backup, as for any newer schema.

Next after approval: Infrastructure Design (likely skipped or minimal: one new file in `state/`, no compose change),
then the Code Generation plan.

## Earlier

- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
