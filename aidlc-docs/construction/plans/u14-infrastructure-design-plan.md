# U14 Infrastructure Design Plan — Play History Accuracy

**Date**: 2026-12-22 · **Stage**: CONSTRUCTION — Infrastructure Design, Unit **U14** (Phase 5)
**Status**: Q1–Q2 answered **A**, **assumed under the owner's standing approval** (2026-12-22). Documents written.
**Inputs**: FD (BR-112…117) · NFR Design (P-112…117, LC-110…116) · U12's infrastructure design (IN-U12-1…6) ·
issue #42's fix (PR #46, migration 10)

### Q1 — One release for #42 and U14?

A) **Yes, `1.0.0-beta.12` carries both**: migrations 10 and 11 run in one start behind **one** before-change backup;
one rehearsal, one deploy, one live check. #42 is merged first (PR #46) and U14 builds on it ⭐ *recommended*

B) Release #42 alone first, U14 later: two backups, two deploys

[Answer]: **A** (assumed, standing approval).

### Q2 — The rehearsal's data

A) **A backup of Machine 2's history taken by the owner just before the release** (the latest scheduled backup will
do if it is newer than the last change that matters), restored into the `:3011` verification install, as U12 did ⭐
*recommended*

B) The 2026-12-22T15:25Z backup already on this PC

[Answer]: **A** (assumed, standing approval). The 15:25Z backup is used for development measurements only.

---

- [x] Q1–Q2 (assumed A)
- [x] `infrastructure-design/infrastructure-design.md` (IN-U14-1…5)
- [x] `infrastructure-design/deployment-architecture.md`
