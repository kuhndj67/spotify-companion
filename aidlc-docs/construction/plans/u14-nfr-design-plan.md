# U14 NFR Design Plan — Play History Accuracy

**Date**: 2026-12-22 · **Stage**: CONSTRUCTION — NFR Design, Unit **U14** (Phase 5)
**Status**: Q1–Q3 answered **A**, **assumed under the owner's standing approval** (2026-12-22: *"assume approval for
the design tasks and only pause when you need me for something or if there's a question that doesn't have a clear
answer"*). Each has a clear recommended answer. Documents written.
**Inputs**: FD (`../u14-play-history-accuracy/functional-design/`, BR-112…117) · FR-86, FR-87 · U12's NFR design (P-102…111)

NFR Requirements was skipped, as for U1–U12: the unit's non-functional concerns (data integrity, privacy, no new
requests, rollback) follow from the FD and the project's existing NFRs.

---

### Q1 — What the property tests must prove

A) **Six obligations, PBT-111…116**: a duplicate wins over every other verdict; the verdict is monotone in the gaps
(adding a gap can only turn *watched* into *insert*); *observing* is false before `tracking_since` and inclusive at a
gap's edges; *continuation* matches an independent oracle of BR-114.2; the removal deletes exactly the rows whose
identity digest is in the set, whatever their ids; the running record's `not-running` gaps cover every instant the app
was not running, over-covering by at most 60 s after a crash ⭐ *recommended*

B) Example tests only

[Answer]: **A** (assumed, standing approval).

### Q2 — The acceptance replay's fixture (BR-114.7)

A) **Synthetic, shape-preserving**: the measured cases rebuilt with invented track ids and times relative to an
arbitrary origin, keeping every interval and ordering that decides a verdict. Nothing of the owner's listening enters
the public repository (BR-115.2) ⭐ *recommended*

B) The real rows, copied into a fixture

[Answer]: **A** (assumed, standing approval).

### Q3 — Verification before release

A) **As U12**: the suite; then the `:3011` rehearsal with a backup of Machine 2's history (restore, before-change
backup verified, migrations 10 and 11 applied, *removed 4 of 4* in the log, counts equal less four, a stop and start
writing one `not-running` gap); then the owner's live check after deploy ⭐ *recommended*

B) The suite only

[Answer]: **A** (assumed, standing approval).

---

- [x] Q1–Q3 (assumed A)
- [x] `nfr-design/nfr-design-patterns.md` (P-112…P-117)
- [x] `nfr-design/logical-components.md` (LC-110…LC-116, PBT-111…116)
