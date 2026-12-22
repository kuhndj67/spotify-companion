/**
 * When the app was not watching: the decisions behind `observation_gap` (U12, LC-105; BR-108.1–108.3). ⚙️ PURE.
 *
 * A gap in the history must never read as "nothing was played". So each continuous interval in which the app did not
 * observe playback (the Spotify connection closed, or polls failing past the 15 s bound) becomes one row, from the
 * last observation before it to the first observation after it, with every cause seen in between.
 *
 * The decision is a step function over ticks (`gapStep`), property-tested (PBT-110); `ObservationGapRecorder` applies
 * its actions to the database.
 */

import type { Snapshot } from '../nowPlayingService.js';
import { OBSERVATION_LOST_AFTER_MS } from './PlayObserver.js';

/**
 * Why the app was not observing. U14 (BR-113.6) adds `not-running`: the app was not running at all. It is written only
 * by `RunningRecord`, as a closed row at the next start, never by the step function below and never combined with
 * another cause.
 */
export type GapCause = 'errors' | 'paused' | 'spotify-wait' | 'unreadable-state' | 'not-running';

/** What one tick says, for the gap record. "Nothing playing" is an observation and ends a gap. */
export type GapTick =
  | { readonly kind: 'observed' }
  | {
      readonly kind: 'unobserved';
      readonly causes: readonly GapCause[];
      /** The connection is closed: the gap opens at once, not after the bound. */
      readonly closed: boolean;
      /** When the owner paused (a paused tick), so a gap opened later still starts at the pause. */
      readonly pausedSinceMs: number | null;
      readonly spotifyReason: string | null;
      readonly spotifyUntil: string | null;
    };

export function gapTick(snapshot: Snapshot): GapTick {
  if ('error' in snapshot) {
    return { kind: 'unobserved', causes: ['errors'], closed: false, pausedSinceMs: null, spotifyReason: null, spotifyUntil: null };
  }
  if ('paused' in snapshot) {
    const view = snapshot.paused;
    const causes: GapCause[] = [];
    if (view.mode === 'paused') causes.push('paused');
    if (view.mode === 'unreadable') causes.push('unreadable-state');
    if (view.mode === 'waiting' || view.mode === 'trial' || view.until !== null) causes.push('spotify-wait');
    const since = view.mode === 'paused' && view.since !== null ? Date.parse(view.since) : NaN;
    return {
      kind: 'unobserved',
      causes,
      closed: true,
      pausedSinceMs: Number.isFinite(since) ? since : null,
      spotifyReason: view.reason,
      spotifyUntil: view.until,
    };
  }
  return { kind: 'observed' };
}

export interface GapState {
  /** The last tick that observed playback; null until the first. */
  readonly lastObservedAtMs: number | null;
  /** The current run of unobserved ticks, opened as a row or not yet. */
  readonly run: {
    readonly firstAtMs: number;
    readonly open: boolean;
    readonly startedAtMs: number;
    readonly causes: readonly GapCause[];
    readonly spotifyReason: string | null;
    readonly spotifyUntil: string | null;
  } | null;
}

export const NO_GAP: GapState = { lastObservedAtMs: null, run: null };

export interface GapRow {
  readonly startedAt: string;
  readonly causes: readonly GapCause[];
  readonly spotifyReason: string | null;
  readonly spotifyUntil: string | null;
}

export type GapAction =
  | { readonly kind: 'open'; readonly row: GapRow }
  | { readonly kind: 'update'; readonly row: GapRow }
  | { readonly kind: 'close'; readonly endedAt: string };

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * One tick. A run opens a row at once when the connection is closed, or once it has lasted longer than the bound
 * since the last observation (errors). It starts at the last observation (or the pause, if later); it closes at the
 * first observation after it. A run that never opened leaves no row.
 */
export function gapStep(state: GapState, tick: GapTick, atMs: number): { state: GapState; actions: GapAction[] } {
  if (tick.kind === 'observed') {
    const actions: GapAction[] = state.run?.open ? [{ kind: 'close', endedAt: iso(Math.max(atMs, state.run.startedAtMs)) }] : [];
    return { state: { lastObservedAtMs: atMs, run: null }, actions };
  }

  const prev = state.run;
  const firstAtMs = prev?.firstAtMs ?? atMs;
  const causes = [...(prev?.causes ?? [])];
  for (const c of tick.causes) if (!causes.includes(c)) causes.push(c);
  const spotifyReason = tick.spotifyReason ?? prev?.spotifyReason ?? null;
  const spotifyUntil = tick.spotifyUntil ?? prev?.spotifyUntil ?? null;
  const reference = state.lastObservedAtMs ?? firstAtMs;
  const startedAtMs = prev?.open
    ? prev.startedAtMs
    : Math.min(atMs, Math.max(reference, tick.pausedSinceMs ?? -Infinity));
  const shouldOpen = prev?.open === true || tick.closed || atMs - reference > OBSERVATION_LOST_AFTER_MS;
  const run = { firstAtMs, open: shouldOpen, startedAtMs, causes, spotifyReason, spotifyUntil };
  const row: GapRow = { startedAt: iso(startedAtMs), causes, spotifyReason, spotifyUntil };

  const actions: GapAction[] = [];
  if (shouldOpen && !prev?.open) actions.push({ kind: 'open', row });
  else if (shouldOpen && prev?.open && (causes.length !== prev.causes.length || spotifyReason !== prev.spotifyReason || spotifyUntil !== prev.spotifyUntil)) {
    actions.push({ kind: 'update', row });
  }
  return { state: { lastObservedAtMs: state.lastObservedAtMs, run }, actions };
}
