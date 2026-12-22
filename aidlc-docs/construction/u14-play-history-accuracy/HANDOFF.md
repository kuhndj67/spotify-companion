# U14 — Play History Accuracy — HANDOFF

**The single entry point for U14.** Read this, then the current stage's document.

## ▶ Current state (2026-12-22) — Build & Test passed; waiting for the owner's merges and release

Rehearsal on `:3011` with the owner's 21:20Z backup passed:
[`../build-and-test/u14-build-and-test-summary.md`](../build-and-test/u14-build-and-test-summary.md). Code:
[`code/code-summary.md`](code/code-summary.md). **PR #48** (base `u14-inception`).

**Next (the owner)**: merge #45 → #46 → #47 → #48 (retarget each to `main` after the one below merges); then
`npm run release -- --apply --no-deploy` for `1.0.0-beta.12` (with #42), the tag push, the GitHub Release, and the
deploy to Machine 2. After the deploy: check the log (*removed 4 of 4*; `[backfill]` verdict counts), per the summary §3.

## Earlier

- 2026-12-22: FD written (Q1–Q7 all A); Q4 option corrected (crash direction); digests surfaced.
- 2026-12-22: FD plan written (Q1–Q7). Evidence: of 223 backfilled plays, 2417, 2418, 259 contradict what the app
  watched and 2299 repeats the end of a paused live play; 72 unclear; 90 and 8 repeats plausibly genuine. ⚠️ 259 and
  90 were first misread and corrected (audit, *Correction: plays 259 and 90 were misread*).
- 2026-12-22: FR-86 and FR-87 ratified; U14 declared (Units Question 10 = A).
