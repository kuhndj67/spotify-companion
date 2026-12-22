# U14 — Play History Accuracy — HANDOFF

**The single entry point for U14.** Read this, then the current stage's document.

## ▶ Current state (2026-12-22) — Code Generation done; Build & Test waits for the owner

Designs approved (assumed, standing approval). Code: [`code/code-summary.md`](code/code-summary.md); plan, deviations,
positive controls and the replay in [`../plans/u14-code-generation-plan.md`](../plans/u14-code-generation-plan.md).
`npm run verify` green; replay on the 15:25Z backup copy: *removed 4 of 4*, exactly 259, 2299, 2417, 2418.

**Next (the owner)**: a fresh Settings → Create backup on Machine 2, then the `:3011` rehearsal (IN-U14-4):
`npm run verify:up -- --candidate`, restore the archive there, check the startup log and counts, stop and start,
`npm run verify:down`. Then the release (`1.0.0-beta.12`, with #42) and the deploy: the owner's.

Branch `u14-play-history-accuracy` (local, not pushed), stacked on `u14-inception` (PR #47), on `fix-isrc-recovery`
(PR #46).

## Earlier

- 2026-12-22: FD written (Q1–Q7 all A); Q4 option corrected (crash direction); digests surfaced.
- 2026-12-22: FD plan written (Q1–Q7). Evidence: of 223 backfilled plays, 2417, 2418, 259 contradict what the app
  watched and 2299 repeats the end of a paused live play; 72 unclear; 90 and 8 repeats plausibly genuine. ⚠️ 259 and
  90 were first misread and corrected (audit, *Correction: plays 259 and 90 were misread*).
- 2026-12-22: FR-86 and FR-87 ratified; U14 declared (Units Question 10 = A).
