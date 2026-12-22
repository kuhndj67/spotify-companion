# U14 — Play History Accuracy — HANDOFF

**The single entry point for U14.** Read this, then the current stage's document.

## ▶ Current state (2026-12-22) — Functional Design plan written; Q1–Q7 open

Plan: [`../plans/u14-functional-design-plan.md`](../plans/u14-functional-design-plan.md). FR-86 and FR-87 ratified
(`requirements.md` §3.12; Requirements Questions 41–43 all A). Issue #41.

Evidence (Machine 2's backup of 2026-12-22T15:25Z, read-only copy): of 223 backfilled plays, **2417, 2418, 259** contradict what
the app watched and **2299** repeats the end of a paused live play; **72** is unclear; **90** and 8 repeats are
plausibly genuine. ⚠️ 259 and 90 were first misread and corrected (audit, *Correction: plays 259 and 90 were
misread*).

Open questions: offline listening (Q1), the continuation window (Q2), the deciding instant (Q3), the sign of life
(Q4), entries from before tracking (Q5), the removal list for approval (Q6), a user story (Q7).

⚠️ A removal migration runs on **every** deployment (the image is public): rows are matched by full identity, never
by id alone.

Branch `u14-functional-design`, stacked on `u14-inception` (PR #47). Issue #42's fix is PR #46, outside this unit.
