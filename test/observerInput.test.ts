/**
 * U12 — what the history sees (`src/history/observerInput.ts`, `PlayObserver`; LC-104; BR-107; P-109).
 *
 * ⭐ The first test here was written BEFORE the fix and seen failing on the code as it was (BR-107.2's positive
 * control): an error snapshot was projected onto `observe(null)`, which closes the play in progress as if playback
 * had stopped.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { feedObserver, type ContextLookup } from '../src/history/observerInput.js';
import { PlayObserver } from '../src/history/PlayObserver.js';
import type { HistoryRepository } from '../src/history/HistoryRepository.js';
import { DEFAULT_TOLERANCES } from '../src/history/outcomeClassifier.js';
import type { NewPlayRecord } from '../src/history/types.js';
import type { Snapshot } from '../src/nowPlayingService.js';
import fc from 'fast-check';
import './fc-config.js';
import { observerInput, toPlaybackSample } from '../src/history/observerInput.js';
import { OBSERVATION_LOST_AFTER_MS } from '../src/history/PlayObserver.js';
import { classify } from '../src/history/outcomeClassifier.js';
import { trailArb } from './historyGenerators.js';
import type { PauseView } from '../src/nowPlayingService.js';
import * as OUTCOME from '../src/history/outcomeClassifier.js';

const NO_CONTEXT: ContextLookup = () => ({ contextType: null, contextUri: null });
const T0 = Date.parse('2026-12-18T14:02:00.000Z');

function recordingRepo() {
  const plays: NewPlayRecord[] = [];
  const repo = { recordPlay: (play: NewPlayRecord) => { plays.push(play); return plays.length; }, recordGap: () => {} } as unknown as HistoryRepository;
  return { repo, plays };
}

function track(progressMs: number, trackId = 'track1'): Snapshot {
  return {
    playing: true, isPlaying: true, trackId, track: 'Song', artist: 'Artist', album: 'Album',
    progressMs, durationMs: 240_000, enrichment: null,
  } as unknown as Snapshot;
}
const ERROR: Snapshot = { error: 'Spotify returned an error', detail: 'Error getting current track: 503 Service Unavailable' };

describe('BR-107.2: an error tick is not "nothing playing"', () => {
  it('⭐ 🔴 an error tick mid-track does NOT close the play', () => {
    const { repo, plays } = recordingRepo();
    const observer = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(observer, track(60_000), T0, NO_CONTEXT);
    feedObserver(observer, track(65_000), T0 + 5_000, NO_CONTEXT);
    feedObserver(observer, ERROR, T0 + 10_000, NO_CONTEXT);
    feedObserver(observer, track(75_000), T0 + 15_000, NO_CONTEXT);
    assert.equal(plays.length, 0, 'one missed poll must not end the play');
    assert.equal(observer.stats.inProgressTrackId, 'track1');
  });
});

// ─── PBT-107: observerInput is total, and never confuses the two kinds of silence ──────────────────────────────────

const arbPause: fc.Arbitrary<PauseView> = fc.record({
  mode: fc.constantFrom('paused' as const, 'waiting' as const, 'trial' as const, 'unreadable' as const),
  since: fc.option(fc.constant('2026-12-18T14:02:00.000Z'), { nil: null }),
  until: fc.option(fc.constant('2026-12-18T15:34:00.000Z'), { nil: null }),
  reason: fc.option(fc.string({ maxLength: 30 }), { nil: null }),
  saved: fc.boolean(),
  stayPausedAfterWait: fc.boolean(),
});
const arbSnapshot: fc.Arbitrary<Snapshot> = fc.oneof(
  fc.constant({ playing: false } as Snapshot),
  fc.record({ error: fc.string(), detail: fc.string() }) as fc.Arbitrary<Snapshot>,
  arbPause.map((paused) => ({ paused }) as Snapshot),
  fc.record({
    trackId: fc.option(fc.string({ minLength: 1, maxLength: 22 }), { nil: null }),
    progressMs: fc.option(fc.nat(600_000), { nil: null }),
    durationMs: fc.option(fc.nat(600_000), { nil: null }),
    isPlaying: fc.boolean(),
  }).map((t) => ({ playing: true, track: 'S', artist: 'A', album: 'B', enrichment: null, ...t }) as unknown as Snapshot),
);

describe('PBT-107: observerInput', () => {
  it('total over every snapshot; an error is never "nothing"; a pause is always not-observed(paused)', () => {
    fc.assert(
      fc.property(arbSnapshot, (snapshot) => {
        const input = observerInput(snapshot, NO_CONTEXT);
        assert.ok(['sample', 'nothing', 'not-observed'].includes(input.kind));
        if ('error' in snapshot) assert.deepEqual(input, { kind: 'not-observed', cause: 'errors' });
        if ('paused' in snapshot) assert.deepEqual(input, { kind: 'not-observed', cause: 'paused' });
        if ('playing' in snapshot && !snapshot.playing) assert.deepEqual(input, { kind: 'nothing' });
        if (input.kind === 'sample') assert.deepEqual(input.sample, toPlaybackSample(snapshot, NO_CONTEXT));
      }),
    );
  });
});

describe('the 15 s bound (BR-107.3)', () => {
  it('the bound is 15 s (a change is visible in review: P-111)', () => {
    assert.equal(OBSERVATION_LOST_AFTER_MS, 15_000);
  });

  it('errors for 14 s keep the play open; the track carries on as one play', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    for (let t = 5_000; t <= 14_000; t += 3_000) feedObserver(o, ERROR, T0 + t, NO_CONTEXT);
    feedObserver(o, ERROR, T0 + 14_000, NO_CONTEXT);
    assert.equal(plays.length, 0);
    feedObserver(o, track(75_000), T0 + 15_000, NO_CONTEXT);
    assert.equal(plays.length, 0);
    assert.equal(o.stats.inProgressTrackId, 'track1');
  });

  it('errors past 15 s close it observation-lost, ended at its last sample; the next sample opens a new play', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    feedObserver(o, ERROR, T0 + 8_000, NO_CONTEXT);
    feedObserver(o, ERROR, T0 + 16_000, NO_CONTEXT);
    assert.equal(plays.length, 1);
    assert.equal(plays[0]!.closeReason, 'observation-lost');
    assert.equal(plays[0]!.endedAt, new Date(T0).toISOString());
    feedObserver(o, track(80_000), T0 + 20_000, NO_CONTEXT);
    assert.equal(o.stats.inProgressTrackId, 'track1');
  });

  it('one error, then a sample 20 s later (a long backoff): observation-lost, not one long play', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    feedObserver(o, ERROR, T0 + 3_000, NO_CONTEXT);
    feedObserver(o, track(60_000, 'track2'), T0 + 33_000, NO_CONTEXT);
    assert.deepEqual(plays.map((p) => p.closeReason), ['observation-lost'], 'not track-change: that could read as a skip');
  });

  it('a long gap between samples with NO unobserved tick is unchanged (the bound is about unobserved runs)', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    feedObserver(o, track(90_000), T0 + 30_000, NO_CONTEXT);
    assert.equal(plays.length, 0);
  });

  it('"nothing playing" after errors still closes as Spotify said, within the bound', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    feedObserver(o, ERROR, T0 + 5_000, NO_CONTEXT);
    feedObserver(o, { playing: false }, T0 + 10_000, NO_CONTEXT);
    assert.deepEqual(plays.map((p) => p.closeReason), ['playback-stopped']);
  });
});

describe('a paused tick (BR-107.4)', () => {
  const PAUSED: Snapshot = { paused: { mode: 'paused', since: '2026-12-18T14:02:05.000Z', until: null, reason: null, saved: true, stayPausedAfterWait: false } };

  it('closes the play observation-paused at once, ended at its last sample; resume opens a NEW play', () => {
    const { repo, plays } = recordingRepo();
    const o = new PlayObserver(repo, DEFAULT_TOLERANCES);
    feedObserver(o, track(60_000), T0, NO_CONTEXT);
    feedObserver(o, track(63_000), T0 + 3_000, NO_CONTEXT);
    feedObserver(o, PAUSED, T0 + 6_000, NO_CONTEXT);
    assert.equal(plays.length, 1);
    assert.equal(plays[0]!.closeReason, 'observation-paused');
    assert.equal(plays[0]!.endedAt, new Date(T0 + 3_000).toISOString());
    feedObserver(o, PAUSED, T0 + 9_000, NO_CONTEXT);
    assert.equal(plays.length, 1, 'further paused ticks write nothing');
    feedObserver(o, track(200_000), T0 + 600_000, NO_CONTEXT);
    assert.equal(o.stats.inProgressTrackId, 'track1');
    o.flush();
    assert.equal(plays.length, 2);
    assert.equal(plays[1]!.startedAt, new Date(T0 + 600_000).toISOString());
  });
});

describe('PBT-109: the two new close reasons never classify skipped', () => {
  it('for any trail: completed iff at or above the threshold, else unknown', () => {
    fc.assert(
      fc.property(trailArb, fc.constantFrom('observation-paused' as const, 'observation-lost' as const), (trail, reason) => {
        fc.pre(trail.length > 0);
        const evidence = OUTCOME.summarise(trail, DEFAULT_TOLERANCES, false);
        const { outcome } = classify(evidence, DEFAULT_TOLERANCES, reason);
        assert.notEqual(outcome, 'skipped');
        if (evidence.durationMs > 0) {
          assert.equal(outcome, evidence.completionRatio >= DEFAULT_TOLERANCES.completionThreshold ? 'completed' : 'unknown');
        }
      }),
    );
  });
});
