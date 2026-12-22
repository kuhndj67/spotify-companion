# U14 — Play History Accuracy — HANDOFF

**The single entry point for U14.** Read this, then the current stage's document.

## ▶ Current state (2026-12-22) — Functional Design written; awaiting approval

FD plan [`../plans/u14-functional-design-plan.md`](../plans/u14-functional-design-plan.md): Q1–Q7 all **A** (owner).
Documents: [`functional-design/`](functional-design/) (BR-112…117, US-36). FR-86 and FR-87 ratified
(`requirements.md` §3.12). Issue #41.

Settled: insert a `recently-played` entry only when the app was not observing at its end, whatever it saw (the owner
does not listen offline); the continuation window is 30 min; a sign of life every 60 s, and a `not-running` gap at
start; entries from before tracking began count as not observing; migration 11 removes **2417, 2418, 259, 2299**,
matched by identity digest.

⚠️ For the owner with the design: (1) FD Q4's option had the crash direction reversed (corrected: up to 60 s before
a crash is read as *not observing*, the safe direction); (2) the removal is matched by **SHA-256 digests**, so the
public repository never holds what was played and when (a privacy-posture choice, BR-115.2).

Checked on the history copy: the duplicate and continuation rules match exactly one of 223 backfilled plays (2299).

Branch `u14-functional-design`, stacked on `u14-inception` (PR #47). Issue #42's fix is PR #46, outside this unit.

## Earlier

- 2026-12-22: FD plan written (Q1–Q7). Evidence: of 223 backfilled plays, 2417, 2418, 259 contradict what the app
  watched and 2299 repeats the end of a paused live play; 72 unclear; 90 and 8 repeats plausibly genuine. ⚠️ 259 and
  90 were first misread and corrected (audit, *Correction: plays 259 and 90 were misread*).
- 2026-12-22: FR-86 and FR-87 ratified; U14 declared (Units Question 10 = A).
