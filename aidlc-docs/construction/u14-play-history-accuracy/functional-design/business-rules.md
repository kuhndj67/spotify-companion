# U14 — Business Rules

**Unit**: U14 Play History Accuracy · **Requirements**: FR-86, FR-87 (ratified 2026-12-22) · **Story**: US-36
**Decisions**: Requirements Questions 41–43 (all A); FD plan Q1–Q7 (all A, 2026-12-22)

⚙️ marks a rule implemented as a **pure function**: tested without a database or a clock.

---

## BR-112 — What *observing* means ⚙️

- **112.1** The app was **observing** at instant `t` if and only if `t` is at or after `tracking_since` (BR-113.3) and
  **no** `observation_gap` row covers `t`: `started_at ≤ t ≤ ended_at`, where an open row covers up to now.
- **112.2** Before `tracking_since`, the app is treated as **not observing** (Q5 = A). The first catch-up after the
  upgrade therefore behaves as today for that stretch.
- **112.3** Unchanged from U12: a poll that answers *nothing playing* is observing. The causes that make a running app
  not observing are U12's (`paused`, `spotify-wait`, `errors` past 15 s, `unreadable-state`). U14 adds
  `not-running` (BR-113).

## BR-113 — The app records when it is not running (Q4 = A)

- **113.1** **Sign of life.** While the app runs, `app_meta.alive_at` holds a recent UTC instant: written at start and
  every **60 s** after, whatever the Spotify connection is doing (a pause is still running). One row is updated; no
  row accumulates.
- **113.2** **Orderly stop.** At shutdown, after the gap recorder has closed any open row (BR-108.3), `alive_at` is
  written with the stop time.
- **113.3** **At start**, before the gap recorder's first tick and before the startup catch-up:
  - if `alive_at` exists, a **closed** `observation_gap` row is written: `started_at = alive_at`, `ended_at` = the
    start time, `causes = 'not-running'`, `end_inferred = 0`;
  - if it does not (the first start of this code on a database), `app_meta.tracking_since` is set to the start time
    and no row is written. `tracking_since` is written once and never moved.
- **113.4** **Precision.** After an orderly stop the gap starts at the stop. After a crash it starts at the last sign
  of life, **up to 60 s before** the real stop, so up to 60 s of real watching is read as *not observing*. That is the
  safe direction: an entry in those seconds is inserted, not rejected. (*The FD plan's Q4 option said the reverse;
  corrected in the plan.*)
- **113.5** A failed write of the sign of life is logged and never stops the app. The next start then reads an older
  `alive_at`, so the gap starts earlier: again the safe direction.
- **113.6** A `not-running` row is never open, and `not-running` is never combined with another cause. A row U12's
  recorder left open at a crash is still closed at the start time, `end_inferred = 1` (BR-108.3, unchanged); it may
  overlap the `not-running` row, and BR-112.1 reads overlapping rows as their union.
- **113.7** A clock that moves backwards (the start time earlier than `alive_at`) writes no row and logs it.

## BR-114 — The catch-up's judgement (FR-86; Q41 = A) ⚙️

For each `recently-played` entry (track id, `played_at` = when it **finished**, duration), the **first** rule that
matches decides. The judgement reads only what the database holds: it makes **no** request.

- **114.1** **Duplicate** (unchanged, `hasPlayNearEnd`): a play of the same track, live or backfilled, ended within
  **60 s** of `played_at`.
- **114.2** **Continuation** (Q2 = A): a **live** play `L` of the same track where
  - `L` closed by anything **but** `track-change` (stopped, idle, paused, lost, shutdown);
  - time was left on it: `left = L.duration − L.max_progress > 0`;
  - `played_at − L.ended_at` lies in **[left − 60 s, 30 min]**: no sooner than the rest could have played, and no
    later than 30 minutes.
- **114.3** **Watched** (Q1 = A, Q3 = A): the app was observing (BR-112) at `played_at`, whatever it saw: another
  track, or nothing playing.
- **114.4** **Insert** otherwise, exactly as today: `provenance = 'backfilled'`, fields and outcome unchanged.
- **114.5** A rejected entry is **counted and logged, kept nowhere** (Q43 = A). The catch-up's line becomes
  `[backfill] <when>: N inserted, D already known, C continuation(s), W watched`.
- **114.6** Order matters only for the counts: an entry that is both a duplicate and watched is counted once, as a
  duplicate.
- **114.7** **Acceptance** (FR-86): replayed over the measured cases with the facts as the new code would have
  recorded them, the judgement rejects **2417, 2418** (watched), **259** (watched) and **2299** (continuation), and
  inserts **90** and the eight repeats **1135, 1252, 1253, 1494, 1506, 1881, 2035, 2215** (not observing; outside the
  window). The fixture is built from the measured rows; no row is copied into the repository (BR-115.2).

## BR-115 — Removal of the plays recorded in error (FR-87; Q42 = A, Q6 = A)

- **115.1** One migration (**11**; 10 is issue #42's) deletes **exactly four** plays: 2417, 2418, 259, 2299 on
  Machine 2. Each is matched by its **identity digest**: SHA-256 of `track_id|started_at|ended_at|provenance`, with
  `provenance = 'backfilled'`. **Never by id**: the migration runs on every deployment of the public image, where those
  ids are other people's plays.
- **115.2** **Digests, not values.** The repository is public; the four identities (what was played, and when) are
  not written in it. The digests are computed from Machine 2's rows, read-only, during Code Generation. ⚠️ A
  privacy-posture choice, surfaced to the owner with this design.
- **115.3** A digest that matches no row is skipped; the migration never fails for it. The number removed is logged at
  startup, on the line that already lists each applied migration: `migrated 11: U14: … (removed N of 4 plays recorded
  in error)`. On any database but Machine 2's, N is 0. *(Code Generation, 2026-12-22: the line was
  `[history] removed N of 4 …`; carried on the existing migration line instead, so a migration never prints.)*
- **115.4** Observations go with a play (`ON DELETE CASCADE`); these four have none. A play referenced by
  `decision_log` is skipped, not forced (measured: none of the four is referenced).
- **115.5** It runs behind U10's automatic before-change backup, like every migration.
- **115.6** The local fallback copy `data/` on the owner's PC is never opened by new code (its container stays
  stopped; host runs use `data-dev/`). Recorded for completeness: if a new build ever opened it, the rows present there
  that match a digest (259; 2299 was recorded after the move, so not there) would be removed too, as the same error.

## BR-116 — CONTRIBUTING's data rule gains one exception (FR-87)

- **116.1** *"Play rows are never deleted or relabelled to tidy a display."* gains: *"The one exception: rows the owner
  has approved, one by one, as recorded in error, removed by a migration that matches each row's full identity (never
  its id) behind the automatic before-change backup. U14 removed four (2026-12-22)."*

## BR-117 — What U14 does not change

- **117.1** No live play's outcome, close reason or evidence is changed: a continuation is rejected, it does not
  complete the live play (the classifier is not touched).
- **117.2** U12's gap recording, its 15 s bound and its causes are unchanged; U14 only adds `not-running`.
- **117.3** No request is added, to Spotify or MusicBrainz.
- **117.4** No screen changes. *(Corrected at Code Generation, 2026-12-22: this said the export does not include
  gaps. It does, since U12 (BR-108.5): every gap overlapping the range, as CSV comment lines and the JSON
  `coverage.observationGaps`.)* The export's format is unchanged; `not-running` gaps appear in it as one more cause,
  which is what the export's reader needs: time the app was not running is time it did not see.
