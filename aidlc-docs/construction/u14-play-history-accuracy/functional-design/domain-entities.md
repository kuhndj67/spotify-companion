# U14 — Domain Entities

**Unit**: U14 Play History Accuracy · Rules: `business-rules.md` (BR-112…117)

## Running record (BR-113)

Two keys in `app_meta` (U10's key–value table; no new table):

| Key | Value | Written |
|---|---|---|
| `alive_at` | UTC ISO-8601, the latest sign of life | at start, every 60 s, and at an orderly stop |
| `tracking_since` | UTC ISO-8601, the first start of U14's code on this database | once; never moved |

## Not-running gap (BR-113.3)

An `observation_gap` row (U12's table, unchanged schema) with `causes = 'not-running'`, always closed:
`started_at` = the last sign of life, `ended_at` = the next start, `end_inferred = 0`. `GapCause` gains
`'not-running'`.

## Catch-up entry and verdict (BR-114) ⚙️

| Entity | Fields |
|---|---|
| **Entry** | `trackId`, `playedAt` (when it finished), `durationMs` |
| **Facts** (read from the database for one entry) | plays of the track (`endedAt`, `provenance`, `closeReason`, `durationMs`, `maxProgressMs`); gaps covering `playedAt`; `trackingSince` |
| **Verdict** | `insert` \| `duplicate` \| `continuation` \| `watched` |
| **Catch-up report** | today's `fetched`, `inserted`, `duplicates`, `error`, `notAttempted`, plus `continuations`, `watched` |

## Removal identity (BR-115)

| Field | Value |
|---|---|
| **Digest** | SHA-256 (hex) of `track_id|started_at|ended_at|provenance`, the stored text values joined by `|` |
| **Set** | four digests, computed from Machine 2's rows 2417, 2418, 259, 2299 (read-only) |

## US-36

*"My play history holds each listen once, and nothing that was not a listen."* (`stories.md`)
