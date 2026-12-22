# U14 — Play History Accuracy — HANDOFF

**The single entry point for U14.** Read this, then the current stage's document.

## ▶ Current state (2026-12-22) — Designs done (approval assumed); Code Generation next

Under the owner's standing approval for simple units (audit 2026-12-22), FD, NFR Design and Infrastructure Design are
approved (assumed). Documents: [`functional-design/`](functional-design/) (BR-112…117, US-36),
[`nfr-design/`](nfr-design/) (P-112…117, LC-110…116, PBT-111…116),
[`infrastructure-design/`](infrastructure-design/) (IN-U14-1…5). FR-86/87 ratified. Issue #41.

Settled: insert a `recently-played` entry only when the app was not observing at its end; continuation window 30 min;
a sign of life every 60 s and a `not-running` gap at start; before tracking began = not observing; migration 11 removes
**2417, 2418, 259, 2299** by SHA-256 identity digest (privacy-posture choice, BR-115.2, surfaced). One release
`1.0.0-beta.12` with #42.

Next: Code Generation (digests computed read-only from Machine 2's backup in Downloads; never from `data/`), then
`npm run verify`, then **pause for the owner** for the `:3011` rehearsal on a fresh backup (IN-U14-4).

Branch `u14-play-history-accuracy` (local), stacked on `u14-inception` (PR #47). Issue #42's fix is PR #46.

## Earlier

- 2026-12-22: FD written (Q1–Q7 all A); Q4 option corrected (crash direction); digests surfaced.
- 2026-12-22: FD plan written (Q1–Q7). Evidence: of 223 backfilled plays, 2417, 2418, 259 contradict what the app
  watched and 2299 repeats the end of a paused live play; 72 unclear; 90 and 8 repeats plausibly genuine. ⚠️ 259 and
  90 were first misread and corrected (audit, *Correction: plays 259 and 90 were misread*).
- 2026-12-22: FR-86 and FR-87 ratified; U14 declared (Units Question 10 = A).
