# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-17) — Functional Design ✅ APPROVED; NFR Design plan written, Q1–Q4 wait for the owner

[`plans/u12-nfr-design-plan.md`](../plans/u12-nfr-design-plan.md): Q1 (how a gate bypass is caught), Q2 (where the
gap record lives), Q3 (verification before release), Q4 (the 15 s bound as a constant). NFR Requirements skipped, as
for U1–U11. Allocates P-102…, LC-97…, PBT-101….

Found for the plan: Node caps a timer at ~24.8 days, so a timer set to `Retry-After` could end a long wait at once;
the design uses the clock on every tick instead (P-105).

## Earlier

- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
