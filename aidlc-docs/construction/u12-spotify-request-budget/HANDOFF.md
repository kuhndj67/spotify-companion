# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-18) — Code Generation, on branch `u12-code-generation` (from `main` after PR #36)

Plan: [`plans/u12-code-generation-plan.md`](../plans/u12-code-generation-plan.md), 16 steps, approved. **All 16 steps
done** (2026-12-18), one commit each, `npm run verify` green after each (last: 2,167 pass, 0 fail, 0 cancelled). Overview,
defects found and the release-notes draft: [`code/code-summary.md`](code/code-summary.md). Version `1.0.0-beta.11` set in
the version sources and the install guides; **no tag, no release**. The branch is **not pushed**.

**Next**: the owner reviews Code Generation; then Build & Test (plan, *After Code Generation*). ⚠️ Two findings await the
owner (code summary, *Not done here*): the label sweep's ISRC recovery never stores what it fetches; a start in a closed
mode leaves the liked set unloaded until the label interval.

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
