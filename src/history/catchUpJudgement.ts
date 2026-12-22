/**
 * The catch-up's judgement (U14, LC-110; BR-112, BR-114). ⚙️ PURE.
 *
 * `recently-played` is Spotify's record of what was played; the live poll is the app's. Until U14 the catch-up
 * trusted Spotify's record wherever no play of the same track ended within 60 s, and that let in rows that were not
 * listens: late, batched stamps for time the app watched, and the end of a paused live play recorded a second time.
 * **Whether the app was watching** separates them from genuine repeats, which a wider window cannot (one genuine repeat
 * arrived 52 minutes after the previous play of its track).
 *
 * For one entry, the FIRST rule that matches decides (BR-114):
 *
 *   duplicate     a play of the track, any provenance, ended within 60 s of `played_at`              (114.1)
 *   continuation  a LIVE play of the track closed other than by `track-change`, with time left, and
 *                 `played_at − its end` in [left − 60 s, 30 min]                                    (114.2)
 *   watched       the app was observing at `played_at`, whatever it saw                             (114.3)
 *   insert        otherwise: recorded exactly as before U14                                         (114.4)
 *
 * ⚠️ `played_at` is when the track FINISHED (measured, BR-5). Every comparison here is against a play's END.
 * The judgement reads only what the database holds: it never asks Spotify (BR-117.3).
 */

/** Two plays of the same track ending within this window are the same event (BR-5.4, BR-114.1). */
export const DUPLICATE_TOLERANCE_MS = 60_000;

/** How long after a live play stopped with time left an entry for it may still be its remainder (Q2 = A). */
export const CONTINUATION_WINDOW_MS = 30 * 60_000;

/** A play of the entry's track, as the database holds it. */
export interface KnownPlay {
  readonly endedAt: string;
  readonly provenance: 'live' | 'backfilled';
  readonly closeReason: string;
  /** `ev_duration_ms`: the track's length as the play recorded it. */
  readonly durationMs: number;
  /** `ev_max_progress_ms`: the furthest position the app saw. */
  readonly maxProgressMs: number;
}

/** An interval in which the app was not observing (`observation_gap`); `endedAt` null while open. */
export interface GapSpan {
  readonly startedAt: string;
  readonly endedAt: string | null;
}

/** What the database holds that bears on one entry. */
export interface CatchUpFacts {
  /** Every play of the entry's track. */
  readonly plays: readonly KnownPlay[];
  /** Gaps; only those covering `played_at` matter, and more may be passed. */
  readonly gaps: readonly GapSpan[];
  /** When this database began recording when the app runs (BR-113.3); null: never. */
  readonly trackingSince: string | null;
}

export type CatchUpVerdict = 'insert' | 'duplicate' | 'continuation' | 'watched';

/**
 * BR-112: observing at `atMs` iff at or after `trackingSince` and no gap covers it, edges inclusive; an open gap covers
 * every later instant. Before tracking began, or with none recorded, the app is treated as NOT observing (Q5 = A): an
 * entry from then is inserted, as before U14, which is the safe direction.
 */
export function isObserving(atMs: number, gaps: readonly GapSpan[], trackingSince: string | null): boolean {
  if (Number.isNaN(atMs) || trackingSince === null) return false;
  const since = Date.parse(trackingSince);
  if (Number.isNaN(since) || atMs < since) return false;
  return !gaps.some((gap) => {
    const start = Date.parse(gap.startedAt);
    if (Number.isNaN(start) || atMs < start) return false;
    if (gap.endedAt === null) return true;
    const end = Date.parse(gap.endedAt);
    // An unreadable end is read as open: the safe direction (not observing, so the entry is inserted).
    return Number.isNaN(end) || atMs <= end;
  });
}

function isDuplicate(playedAtMs: number, plays: readonly KnownPlay[]): boolean {
  return plays.some((play) => {
    const end = Date.parse(play.endedAt);
    return !Number.isNaN(end) && Math.abs(end - playedAtMs) <= DUPLICATE_TOLERANCE_MS;
  });
}

/** BR-114.2: is the entry the remainder of a live play that stopped with time left? */
function isContinuation(playedAtMs: number, plays: readonly KnownPlay[]): boolean {
  return plays.some((play) => {
    if (play.provenance !== 'live' || play.closeReason === 'track-change') return false;
    const left = play.durationMs - play.maxProgressMs;
    if (!(left > 0)) return false;
    const end = Date.parse(play.endedAt);
    if (Number.isNaN(end)) return false;
    const after = playedAtMs - end;
    return after >= left - DUPLICATE_TOLERANCE_MS && after <= CONTINUATION_WINDOW_MS;
  });
}

/**
 * The verdict for one `recently-played` entry. An unreadable `played_at` is inserted, unchanged from before U14
 * (nothing can be compared with it; the catch-up has always recorded such an entry).
 */
export function judgeEntry(playedAt: string, facts: CatchUpFacts): CatchUpVerdict {
  const at = Date.parse(playedAt);
  if (Number.isNaN(at)) return 'insert';
  if (isDuplicate(at, facts.plays)) return 'duplicate';
  if (isContinuation(at, facts.plays)) return 'continuation';
  if (isObserving(at, facts.gaps, facts.trackingSince)) return 'watched';
  return 'insert';
}
