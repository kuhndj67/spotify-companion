/**
 * What the play observer is given for each poll tick (U12, LC-104; BR-107; P-109). ⚙️ PURE.
 *
 * Moved from `server.ts` (2026-12-18), where a snapshot was projected straight onto `observe(sample | null)`.
 */

import type { Snapshot } from '../nowPlayingService.js';
import type { PlaybackSample, PlayObserver } from './PlayObserver.js';

/** The playback context known for a track (`PlaybackContextCache.get`), handed in so this module reads nothing. */
export type ContextLookup = (trackId: string) => { readonly contextType: string | null; readonly contextUri: string | null };

/**
 * Project a snapshot onto the fields the observer needs.
 *
 * Returns null when nothing is playing, which the observer treats as a play boundary.
 */
export function toPlaybackSample(snapshot: Snapshot, context: ContextLookup): PlaybackSample | null {
  if (!('playing' in snapshot) || !snapshot.playing) return null;
  if (!snapshot.trackId || snapshot.progressMs === null || snapshot.durationMs === null) return null;

  const enrichmentData = snapshot.enrichment;
  return {
    trackId: snapshot.trackId,
    title: snapshot.track ?? '',
    artistName: snapshot.artist ?? '',
    albumName: snapshot.album ?? '',
    progressMs: snapshot.progressMs,
    durationMs: snapshot.durationMs,
    isPlaying: snapshot.isPlaying,
    isrc: enrichmentData?.isrc ?? null,
    artistId: enrichmentData?.primaryArtistId ?? null,
    releaseDate: enrichmentData?.releaseDate ?? null,
    ageYears: enrichmentData?.ageYears ?? null,
    following: enrichmentData?.following ?? null,
    // ⚠️ U5, BR-41.1. The MCP `getNowPlaying` this sample is built from returns NO context (BR-41.2),
    // which is why `context_type` was null on every live play since v1 while backfilled rows carried
    // it — the field was available exactly where the outcome variable was not. These two come from
    // `GET /me/player/currently-playing`, fetched once per TRACK by the tick handler.
    //
    // ⚠️ `null` on the first tick of a track, because the fetch has not returned yet — which is
    // *unknown*, and correct. The play row is not written until the play CLOSES, by which time the
    // value has arrived; this sample feeds the display, where a one-tick delay costs nothing.
    //
    // ⚠️ EVIDENCE ONLY, never a rule input (BR-41.3/41.5). `contextUri` goes stale on its own, and
    // `contextType` cannot tell the AI DJ from a radio station — both are `type: playlist`.
    contextType: context(snapshot.trackId).contextType,
    contextUri: context(snapshot.trackId).contextUri,
    // U4 / schema v5. `?? null` is the right coalesce here and `?? false` would be a defect:
    // enrichment that has not landed, and a `GET /tracks/{id}` that failed, both arrive as
    // absent — and neither is evidence that the track is clean (BR-31.3b).
    explicit: enrichmentData?.explicit ?? null,
    albumType: enrichmentData?.albumType ?? null,
  };
}

/**
 * What one tick tells the observer (BR-107.1). ⚠️ Three kinds, never two: *Spotify answered "nothing playing"* and
 * *the app did not find out* are different facts, and reading the second as the first ended plays that never ended
 * (the defect BR-107.2 fixes; `toPlaybackSample` used to return `null` for both).
 */
export type ObserverInput =
  | { readonly kind: 'sample'; readonly sample: PlaybackSample }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'not-observed'; readonly cause: 'errors' | 'paused' };

/** Total over every snapshot variant: a fifth variant fails to compile here (the `never` check). */
export function observerInput(snapshot: Snapshot, context: ContextLookup): ObserverInput {
  if ('error' in snapshot) return { kind: 'not-observed', cause: 'errors' };
  if ('paused' in snapshot) return { kind: 'not-observed', cause: 'paused' };
  if ('playing' in snapshot) {
    if (!snapshot.playing) return { kind: 'nothing' };
    const sample = toPlaybackSample(snapshot, context);
    // A track snapshot without an id, a progress or a duration (an ad, a podcast) is what Spotify answered: it ends the
    // play as it always has. Unchanged by U12; only errors and pauses are "not observed".
    return sample === null ? { kind: 'nothing' } : { kind: 'sample', sample };
  }
  const exhaustive: never = snapshot;
  return exhaustive;
}

/** Feed one tick to the observer (the tick handler in `server.ts`). */
export function feedObserver(
  observer: Pick<PlayObserver, 'observe' | 'notObserved'>,
  snapshot: Snapshot,
  atMs: number,
  context: ContextLookup,
): void {
  const input = observerInput(snapshot, context);
  switch (input.kind) {
    case 'sample':
      observer.observe(input.sample, atMs);
      return;
    case 'nothing':
      observer.observe(null, atMs);
      return;
    case 'not-observed':
      observer.notObserved(input.cause, atMs);
      return;
  }
}
