# U14 Functional Design Plan — Play History Accuracy

**Date**: 2026-12-22 · **Stage**: CONSTRUCTION — Functional Design, Unit **U14** (Phase 5)
**Status**: **Q1–Q7 answered: all A** (owner, 2026-12-22). FD documents written, awaiting approval.
**Workspace root**: `D:/Software/Spotify` · **Project type**: Brownfield
**Inputs**: `unit-of-work.md` §U14 · **FR-86, FR-87** (`requirements.md` §3.12, ratified 2026-12-22) · Requirements
Questions 41–43 (all A) · issue #41 · U1 (the catch-up, `src/history/RecentlyPlayedBackfill.ts`) · U10 (before-change
backups) · U12 (`observation_gap`, `src/history/ObservationGapRecorder.ts`)

> **The scope is one promise**: the play history holds **every listen once, and nothing that was not a listen**. The
> catch-up adds only what the app could not have seen, and the four rows it added wrongly are removed.

---

## 1. Unit context

| | |
|---|---|
| **Phase** | 5. Numbered after U13 (deferred to the backlog), built before it |
| **Settled already** | Q41 = A: insert a `recently-played` entry only when the app was **not observing** when it ended; reject wherever they fall a same-track end within 60 s and the **continuation** of a live play that closed stopped or idle; record when the app is not running. Q42 = A: remove by an **approved list**, one migration, the before-change backup, Machine 2 only, `data/` untouched, CONTRIBUTING's written exception. Q43 = A: a rejected entry is counted and logged, kept nowhere |
| **Not U14's** | Issue #42 (ISRCs; a fix, PR #46). W-21 (asking again for stored facts; deferred). W-3 (a skip versus the end of a session). Changing a live play's outcome |
| **Stories** | None yet: Q7 |

⚠️ **A correction the owner should see first.** The evidence behind Questions 41–42 first said play 259 duplicated
live play 258 and play 90 was very likely one listen recorded twice. **Both were misread** (a query's *same track* mark
read off the wrong row). Re-measured: 259 is a *different* track whose span lies inside live play 258 (still wrong, as a
contradiction of what the app watched); **90 is plausibly genuine** (the track after live play 71, while the app was
down). FR-86's rule is unchanged; its acceptance gains *keeps 90*. Audit: *Correction: plays 259 and 90 were misread*.

---

## 2. Facts for this plan (2026-12-22)

Measured on Machine 2's backup of 2026-12-22T15:25Z (a read-only copy) unless marked *read*, which means read from
the code. Nothing was sent to Spotify for this plan.

**The candidates**, each against the previous live play of the same track:

| Play | Shape | Evidence | Rule A rejects it by |
|---|---|---|---|
| 2417, 2418 | Spotify contradicts the app | One identical `played_at` (2026-12-21T07:11:29.410Z); the app was polling, **nothing playing**, no `observation_gap`. 2418 duplicates live play 2409 (ended 59 min earlier); 2417's track sat at 0 s, paused, in live play 2410 | observing at the end |
| 259 | Spotify contradicts the app | A different track; its span 02:03:52–02:07:18 lies inside live play 258 of **another track** (62 samples) | observing at the end (if the app was running at 02:07:19: not recorded then) |
| 2299 | Continuation | Live play 2244 of the same track closed `pause-idle` at 86 of 120 s; 2299 ends **152 s** after that close | continuation |
| 72 | Unclear | Ends 14:08:52 (2026-08-26), 73 s after the app's first start, while it watched another track | observing at the end, **unless** it was played before the start and stamped late (Q1) |
| 90 | Plausibly genuine | The track after live play 71 (ended 23:23:00 by a track change), with the app down from then | kept (not observing) |
| 1135, 1252, 1253, 1494, 1506, 1881, 2035, 2215 | Plausibly genuine repeats | Same track, previous live play closed `pause-idle` (7) or `app-shutdown` (1); the entry ends **52 min to 14.8 h** after that close | kept, **if** the continuation window is shorter than 52 min (Q2) |

**What the app records today** (*read*):
- `observation_gap` (U12) holds the intervals a **running** app was not observing: paused, waiting out Spotify,
  polls failing for more than 15 s, the pause file unreadable. A row left open by a crash is closed at the next start,
  `end_inferred = 1`. Polls answering *nothing playing* are **observing**: no row.
- **Nothing records time the app was not running.** An orderly stop with no gap open leaves no row; a start writes
  nothing. `app_meta` (U10) holds only the last app version.
- The recorder starts at `src/server.ts:276`, before the startup catch-up at `src/server.ts:1783`, so a record written
  at start is in place when the catch-up asks.
- `PRAGMA foreign_keys = ON`. `observation` cascades on a play's deletion; `decision_log.play_id` references `play`
  without cascade, and `skip_attempt.play_id` has no foreign key. The four candidates have **no** decision or skip
  attempt rows (measured), so a deletion meets no reference.
- ⚠️ **Migrations run on every deployment**, not only Machine 2: the image is public and each user has their own
  database, where play ids 2417, 2418, 259 and 2299 are **other plays**. A removal keyed by id alone would delete
  someone else's history.

**Two readings `recently-played` allows, not settled by any probe here**: (1) Spotify stamps entries late in batches
(2417/2418), and (2) **offline listening** (a phone playing downloads without a connection) is reported when the device
reconnects, with `played_at` in a period the app was watching and saw nothing. Reading (2) is from general knowledge
of Spotify, **not measured**; it is why Q1 asks.

---

## 3. Proposed shape (for the questions to refine)

1. **Running intervals.** The app writes a sign of life while it runs and, at an orderly stop, the stop time. At the
   next start, before the catch-up, the interval since the last sign of life becomes an `observation_gap` row with a
   new cause `not-running` (`end_inferred = 1` when the stop was not orderly). So *observing* at instant `t` is: `t`
   lies after tracking began, and inside no `observation_gap` row.
2. **The catch-up's judgement**, per entry, in order: (a) same track ended within 60 s of a live play: *duplicate*
   (today's rule); (b) continuation of a live play of the same track closed other than by a track change, with time
   left on it, within the window (Q2): *continuation*; (c) the app was observing at the entry's end (Q1, Q3, Q5):
   *watched*; otherwise **insert**. A pure function over the entry and what the database holds, so it is tested
   without a database, and replayed over the measured cases (FR-86's acceptance).
3. **Rejected entries**: the catch-up's log line gains the counts by reason (Q43 = A).
4. **Removal**: one migration deletes the approved rows (Q6), each matched on its full identity, with the automatic
   before-change backup. CONTRIBUTING's data rule gains the exception.

---

## 4. Questions

### Q1 — Offline listening: what does "watched, nothing playing" mean?

When the app was polling and saw **nothing playing**, a `recently-played` entry ending then is either a late stamp
(2417, 2418: wrong) or, if you ever listen **offline** (downloads on a phone without a connection), a genuine play
reported when the phone reconnected. Seeing **another track** playing (259) is a contradiction either way.

A) **I don't listen offline** (or rarely enough not to matter): reject when the app was observing, whatever it saw.
Catches 2417 and 2418 ⭐ *recommended if you do not listen offline*

B) **I do listen offline**: reject only when the app saw **a different track playing** at the entry's end; when it
saw nothing playing, insert. Keeps offline plays, but lets in a late stamp like 2417/2418 (which would then need the
removal path)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt: *"No / rarely"*).

### Q2 — How long after a stopped or idle play can its end still arrive?

A continuation is the rest of a live play that closed stopped or idle (2299: 34 s left, arriving 152 s later). The
closest genuine repeat arrived **52 min** after its live play closed.

A) **30 minutes**: catches 2299 with room; every measured repeat (52 min to 14.8 h) is kept ⭐ *recommended*

B) **10 minutes**: tighter; a pause longer than 10 min then a resume is recorded twice

C) **No limit, while time was left on the play**: would reject 1135, 1881, 2035 and 2215 (time left, 1.2–5.5 h
later), which look like repeats

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): 30 minutes.

### Q3 — Which instant decides "observing"?

A) **The entry's end** (`played_at`). A play the app could have seen would have been seen ending: with polls every
7 s, a track that played while the app watched appears in the live record. Simple, and needs nothing but the end
⭐ *recommended*

B) **The whole span** (end minus duration): observing throughout. Stricter about *observing*, so fewer rejections; the
start is only an estimate (`played_at` minus the duration, assuming no pause)

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): the entry's end.

### Q4 — How the app knows when it was not running

A) **A sign of life every 60 s, plus the stop time at an orderly stop.** At start, the interval since the last sign of
life becomes a `not-running` gap (`end_inferred` when the stop was not orderly). At worst 60 s of a crash is read as
*observing*, the same size as the 60 s duplicate tolerance ⭐ *recommended*

B) **Every 5 minutes**: fewer writes (one row updated, so the cost is small either way); a crash leaves up to 5 min
read as *observing*

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): a sign of life every 60 s. ⚠️ *Corrected 2026-12-22*: the option said a crash leaves up to 60 s read as *observing*. It is the reverse: the `not-running` gap starts at the last sign of life, so up to 60 s **before** a crash is read as *not observing*, the safe direction (an entry is inserted, not rejected). BR-113.4.

### Q5 — Entries from before the app recorded its running time

The first catch-up after the upgrade reads the last 50 plays, partly from before running time was recorded, so
*observing* cannot be known there.

A) **Treat it as not observing**: today's behaviour for that stretch (insert, unless a 60 s duplicate or a
continuation). Nothing genuine is lost; a late stamp in that stretch can still get in ⭐ *recommended*

B) **Treat it as observing**: reject unless the duplicate and continuation rules decide otherwise. Risks dropping plays
from real downtime before the upgrade

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): as not observing.

### Q6 — The removal list (FR-87: your approval)

Each row is matched by **its full identity** (track id, `started_at`, `ended_at`, `provenance = 'backfilled'`), never
by id alone, so the same migration deletes nothing in anyone else's database. Rows not found are skipped and counted.
Observations go with them (there are none: backfilled rows carry no trail).

A) **The four**: 2417, 2418, 259, 2299. Leave 72 (unclear) and 90 (plausibly genuine) ⭐ *recommended*

B) **The four and 72**

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): the four, 2417, 2418, 259, 2299. Keep 72 and 90.

### Q7 — Does U14 add a user story?

A) **Yes, US-36**: *"My play history holds each listen once, and nothing that was not a listen."* Acceptance from
FR-86 and FR-87 ⭐ *recommended*

B) No story: FR-86 and FR-87 are enough

X) Other (please describe after [Answer]: tag below)

[Answer]: **A** (owner, 2026-12-22, question prompt): US-36.

---

## 5. Plan: after the answers

- [x] Collect Q1–Q7; ask follow-ups for anything ambiguous (rule Step 5): all A, no follow-up needed
- [x] `construction/u14-play-history-accuracy/functional-design/business-logic-model.md`: running intervals and their
      recording; the catch-up's judgement in order, as a pure function; the removal migration
- [x] `…/functional-design/business-rules.md`: BR-… *observing* defined; the three rejections and their order; the
      window (Q2); before tracking (Q5); the sign of life (Q4); the removal by full identity, skip and count; the log
      line; the replay over the measured cases as the acceptance (FR-86); CONTRIBUTING's exception (FR-87)
- [x] `…/functional-design/domain-entities.md`: a running interval (the `not-running` gap); a catch-up entry and its
      verdict (`insert` | `duplicate` | `continuation` | `watched`); a removal identity
- [x] No `frontend-components.md`: U14 changes no screen (a log line only)
- [x] `HANDOFF.md`, `aidlc-state.md`, `audit.md` updated; completion message; owner approval
