# U14 NFR Design Patterns — Play History Accuracy

**Unit**: U14 · **Date**: 2026-12-22 · **Plan**: [`u14-nfr-design-plan.md`](../../plans/u14-nfr-design-plan.md) — Q1–Q3 A (assumed, standing approval)
**Allocates**: **P-112…P-117** · components and properties in [`logical-components.md`](logical-components.md)

The common thread: **when the app was watching, its own record is the witness; when it is unsure, it keeps the play.**
And a change to stored history touches exactly the rows the owner approved, on exactly one database.

Scalability: not applicable (one user; the catch-up judges at most 50 entries). Performance: one `app_meta` update
a minute; per entry, two indexed reads. Availability: a failed write of the sign of life never stops the app.

---

## P-112 — The witness outranks the report (BR-114.3)

**Problem**: `recently-played` is a report written by Spotify, sometimes late and in batches; the poll is a witness.

**Pattern**: where the witness was present (observing), the report is not admitted, whatever it says. The catch-up
recovers only what no witness saw.

## P-113 — A pure judgement, facts gathered by the shell (BR-114)

**Problem**: the rule mixes time arithmetic, order of precedence and database reads; tested through the database, its
boundaries (60 s, 30 min, a gap's edges) would be expensive to cover and easy to miss.

**Pattern**: `judgeEntry(entry, facts)` and `isObserving(t, gaps, trackingSince)` are pure (LC-110). The catch-up
(LC-111) reads the facts for one entry and calls them. Every boundary is an example test and the precedence and
monotonicity are properties (PBT-111…114).

## P-114 — Uncertainty falls on the side of keeping the play (BR-112.2, BR-113.4, BR-113.5)

**Problem**: the app cannot always know whether it was watching: before tracking began, the seconds before a crash,
after a failed sign-of-life write.

**Pattern**: every unknown reads as **not observing**, so the entry is judged by the duplicate and continuation rules
alone, as before U14. A wrong insert can be found and removed later; a wrong rejection is lost for good (the
`recently-played` window is 50 plays).

## P-115 — Identity, not id, for any data change shipped in the image (BR-115.1, BR-115.2)

**Problem**: a migration runs on every deployment of a public image. Play ids are local: 2417 on Machine 2 is someone
else's play elsewhere. And the repository is public, so a row's identity written there publishes the owner's listening.

**Pattern**: match each row by a **SHA-256 digest** of `track_id|started_at|ended_at|provenance`; a digest that
matches nothing is skipped and counted. A positive control (PBT-115 and a guard test) builds a database where the ids
coincide and the identities differ, and is seen to fail if the match is changed to ids.

## P-116 — Record before anyone reads (BR-113.3)

**Problem**: the startup catch-up judges entries from the downtime that just ended; if the `not-running` gap were
written after it, those entries would read as *observing* and be rejected.

**Pattern**: the running record's start runs before the gap recorder's start and before `startRecording()`. A
structural test pins the order in `src/server.ts` (like the existing wiring pins).

## P-117 — No new requests (BR-117.3)

**Pattern**: the judgement and the running record read and write only the local database. Nothing in U14 imports a
Spotify or MusicBrainz client; `knip` and the existing gate structure test (U12) would show a new door.

---

## Verification before release (Q3 = A)

1. The suite (`npm run verify`), including the acceptance replay (BR-114.7) on the synthetic fixture.
2. `:3011` rehearsal with a backup of Machine 2's history: restore; the before-change backup verified; migrations 10
   and 11 applied; the log says *removed 4 of 4*; play count equals the archive's less four; the four digests match
   no remaining row; a stop and a start write one `not-running` gap with the stop time as its start.
3. After the owner's deploy: the startup log (*removed 4 of 4*, the `[labels]` ISRC counts from #42); the next
   catch-up's verdict counts.
