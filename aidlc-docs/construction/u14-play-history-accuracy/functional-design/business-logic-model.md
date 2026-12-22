# U14 — Business Logic Model

**Unit**: U14 Play History Accuracy · Rules: `business-rules.md` (BR-112…117) · Entities: `domain-entities.md`

> **One promise**: the play history holds every listen once, and nothing that was not a listen.

## 1. Why the catch-up needs a witness

`recently-played` is Spotify's record; the live poll is the app's. Until U14 the catch-up trusted Spotify's record
wherever it found no play of the same track ending within 60 s. Measured over Machine 2's history, that let in four
wrong rows: two late, batched stamps (2417, 2418), a track Spotify places inside a live play of another track (259),
and the end of a paused live play recorded a second time (2299). A wider window cannot separate them from genuine
repeats (one at 52 minutes). **Whether the app was watching** can: when it was, its own record is the better witness.

## 2. Flows

### 2.1 Start

```
open database → migrations (11 removes the four; before-change backup first, U10)
  → running record (BR-113.3): alive_at present?  yes → write a closed not-running gap [alive_at, now]
                                                   no  → set tracking_since = now (once)
  → write alive_at = now; start the 60 s sign of life
  → gap recorder start (U12: close a row left open, end_inferred)
  → … → startup catch-up (judges every entry, §2.3)
```

The running record is written **before** the catch-up, so the downtime just ended already counts as *not observing*
when the catch-up asks (`src/server.ts`: the gap recorder starts at line 276, the catch-up at line 1783).

### 2.2 Running and stopping

Every 60 s: `alive_at = now` (BR-113.1). At an orderly stop: the gap recorder closes any open row, then
`alive_at` = the stop time (BR-113.2). A crash writes nothing; the next start uses the last `alive_at` (BR-113.4).

### 2.3 The catch-up's judgement ⚙️

```
judge(entry, facts):
  if a play of the track ended within 60 s of entry.playedAt            → duplicate     (BR-114.1)
  if a live play L of the track closed other than by track-change,
     with left = L.duration − L.maxProgress > 0,
     and entry.playedAt − L.endedAt ∈ [left − 60 s, 30 min]             → continuation  (BR-114.2)
  if observing(entry.playedAt)                                           → watched       (BR-114.3)
  else                                                                   → insert        (BR-114.4)

observing(t) = t ≥ trackingSince  and  no gap covers t                                   (BR-112)
```

`RecentlyPlayedBackfill` gathers the facts for each entry from the repository (plays of the track; gaps covering
`played_at`; `tracking_since`), calls `judge`, inserts on `insert`, and counts each verdict. Both triggers use it
unchanged: at startup, and after a Resume (U12, BR-109).

### 2.4 The removal (migration 11)

For each of four digests: find the play whose `track_id|started_at|ended_at|provenance` hashes to it, with
`provenance = 'backfilled'`; skip it if absent or referenced by `decision_log`; delete it (observations cascade).
Log `removed N of 4`. On any database but Machine 2's, nothing matches.

## 3. The measured cases, through the judgement (BR-114.7)

| Play | Facts as the new code records them | Verdict |
|---|---|---|
| 2417, 2418 | app observing at 07:11:29Z (polling, nothing playing, no gap) | watched |
| 259 | app observing at 02:07:19Z: it had watched another track for 3.8 min and saw playback stop at 02:07:17Z, so it was running | watched |
| 2299 | live play 2244 closed `pause-idle`, 34 s left, entry 152 s later | continuation |
| 90 | app not running after 23:23:00Z | insert |
| 1135, 1252, 1253, 1494, 1506, 1881, 2035, 2215 | app not running; previous live play 52 min to 14.8 h earlier, outside the window | insert |
| 72 | unclear; not in the removal list. Under the rule, a new case like it would be *watched* | (stays) |

## 4. Testing strategy (detailed in NFR Design)

- `judge` and `observing` are pure: example tests for each verdict and boundary (60 s, `left − 60 s`, 30 min,
  `tracking_since`, a gap's edges, an open gap), and the replay fixture of §3 as FR-86's acceptance.
- Property candidates: a verdict depends only on its own entry and facts; adding a gap can only turn *watched* into
  *insert*, never the reverse (monotone in the gaps); a `duplicate` match wins over every other verdict.
- The running record: start with and without `alive_at`; an orderly stop then a start writes a gap of exactly that
  interval; a clock moving backwards writes none.
- The migration: on a database holding the four rows (by identity) it removes them and nothing else; on a database
  holding rows with the **same ids** but other identities it removes nothing (the public-image hazard, BR-115.1),
  seen to fail if the match is changed to ids.
