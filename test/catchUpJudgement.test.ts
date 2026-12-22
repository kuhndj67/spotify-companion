/**
 * The catch-up's judgement (U14, LC-110; BR-112, BR-114). PBT-111…PBT-114, the boundaries, and FR-86's acceptance
 * replay (BR-114.7).
 *
 * The replay is built from the SHAPES of the measured cases (how long after what, closed how, with how much left), at
 * synthetic times and ids: the repository is public, and the owner's listening is not written in it (BR-115.2).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import {
  CONTINUATION_WINDOW_MS,
  DUPLICATE_TOLERANCE_MS,
  isObserving,
  judgeEntry,
  type CatchUpFacts,
  type GapSpan,
  type KnownPlay,
} from '../src/history/catchUpJudgement.js';

const T0 = Date.parse('2026-06-01T12:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const S = 1_000;
const MIN = 60 * S;
const H = 60 * MIN;

/** Tracking began a day before T0; no gap: the app was observing at T0. */
const WATCHING = { trackingSince: at(-24 * H), gaps: [] as GapSpan[] };

function live(endMs: number, closeReason: string, durationMs = 200 * S, maxProgressMs = durationMs): KnownPlay {
  return { endedAt: at(endMs), provenance: 'live', closeReason, durationMs, maxProgressMs };
}

describe('BR-112: isObserving', () => {
  it('before tracking began, or with none recorded, is NOT observing (Q5 = A)', () => {
    assert.equal(isObserving(T0, [], null), false);
    assert.equal(isObserving(T0 - 1, [], at(0)), false);
    assert.equal(isObserving(T0, [], at(0)), true, 'tracking_since itself is observed');
  });

  it("a gap covers its edges inclusive; an open gap covers every later instant", () => {
    const gap = { startedAt: at(0), endedAt: at(10 * S) };
    const since = at(-H);
    assert.equal(isObserving(T0 - 1, [gap], since), true);
    assert.equal(isObserving(T0, [gap], since), false);
    assert.equal(isObserving(T0 + 10 * S, [gap], since), false);
    assert.equal(isObserving(T0 + 10 * S + 1, [gap], since), true);
    assert.equal(isObserving(T0 + 1_000 * H, [{ startedAt: at(0), endedAt: null }], since), false);
  });

  it('overlapping gaps read as their union (BR-113.6)', () => {
    const gaps = [{ startedAt: at(0), endedAt: at(10 * S) }, { startedAt: at(5 * S), endedAt: at(20 * S) }];
    for (const t of [0, 7 * S, 15 * S, 20 * S]) assert.equal(isObserving(T0 + t, gaps, at(-H)), false);
  });
});

describe('BR-114: each verdict at its boundaries', () => {
  it('duplicate: any play of the track ending within 60 s of played_at, inclusive (114.1)', () => {
    const facts = (endMs: number, provenance: 'live' | 'backfilled'): CatchUpFacts => ({
      ...WATCHING,
      plays: [{ ...live(endMs, 'track-change'), provenance }],
    });
    assert.equal(judgeEntry(at(0), facts(DUPLICATE_TOLERANCE_MS, 'live')), 'duplicate');
    assert.equal(judgeEntry(at(0), facts(-DUPLICATE_TOLERANCE_MS, 'backfilled')), 'duplicate');
    assert.equal(judgeEntry(at(0), facts(DUPLICATE_TOLERANCE_MS + 1, 'live')), 'watched');
  });

  it('continuation: a live play closed other than by track-change, time left, within [left − 60 s, 30 min] (114.2)', () => {
    const notRunning = { trackingSince: at(-24 * H), gaps: [{ startedAt: at(-48 * H), endedAt: at(48 * H) }] };
    // 100 s left on a 200 s track; the entry must come no sooner than 40 s and no later than 30 min after its end.
    const facts = (endMs: number, closeReason: string, maxProgressMs = 100 * S): CatchUpFacts => ({
      ...notRunning,
      plays: [live(endMs, closeReason, 200 * S, maxProgressMs)],
    });
    assert.equal(judgeEntry(at(0), facts(-40 * S, 'pause-idle')), 'duplicate', 'inside 60 s the duplicate rule decides first');
    assert.equal(judgeEntry(at(0), facts(-(60 * S + 1), 'pause-idle')), 'continuation');
    assert.equal(judgeEntry(at(0), facts(-CONTINUATION_WINDOW_MS, 'observation-paused')), 'continuation');
    assert.equal(judgeEntry(at(0), facts(-(CONTINUATION_WINDOW_MS + 1), 'pause-idle')), 'insert', 'past 30 min');
    assert.equal(judgeEntry(at(0), facts(-10 * MIN, 'track-change')), 'insert', 'closed by a track change: not a remainder');
    assert.equal(judgeEntry(at(0), facts(-10 * MIN, 'pause-idle', 200 * S)), 'insert', 'no time left');
    // Sooner than the rest could have played: 600 s left, entry 200 s after.
    assert.equal(judgeEntry(at(0), { ...notRunning, plays: [live(-200 * S, 'app-shutdown', 600 * S, 0)] }), 'insert');
    assert.equal(judgeEntry(at(0), { ...notRunning, plays: [live(-540 * S, 'app-shutdown', 600 * S, 0)] }), 'continuation', 'left − 60 s, inclusive');
    // A backfilled play is never a "live play that stopped".
    assert.equal(
      judgeEntry(at(0), { ...notRunning, plays: [{ ...live(-10 * MIN, 'playback-stopped', 200 * S, 0), provenance: 'backfilled' }] }),
      'insert',
    );
  });

  it('watched: observing at played_at, whatever it saw (114.3); insert otherwise (114.4)', () => {
    assert.equal(judgeEntry(at(0), { ...WATCHING, plays: [] }), 'watched');
    assert.equal(judgeEntry(at(0), { trackingSince: null, gaps: [], plays: [] }), 'insert');
    assert.equal(judgeEntry(at(0), { trackingSince: at(-H), gaps: [{ startedAt: at(-S), endedAt: at(S) }], plays: [] }), 'insert');
  });

  it('an unreadable played_at is inserted, as before U14', () => {
    assert.equal(judgeEntry('not a time', { ...WATCHING, plays: [live(0, 'track-change')] }), 'insert');
  });
});

describe('BR-114.7: FR-86 acceptance, replayed over the shapes of the measured cases', () => {
  // The facts as the new code would have recorded them (business-logic-model.md §3).
  const notRunningFrom = (startMs: number) => ({ trackingSince: at(-30 * 24 * H), gaps: [{ startedAt: at(startMs), endedAt: at(startMs + 20 * H) }] });

  it('rejects the four: 2417 and 2418 (watched), 259 (watched), 2299 (continuation)', () => {
    // 2417, 2418: late, batched stamps; the app was polling, nothing playing, no gap.
    assert.equal(judgeEntry(at(0), { ...WATCHING, plays: [] }), 'watched', '2417');
    assert.equal(judgeEntry(at(0), { ...WATCHING, plays: [live(-3 * H, 'track-change')] }), 'watched', '2418');
    // 259: the app watched ANOTHER track for 3.8 min and saw playback stop 2 s before; no play of this track near.
    assert.equal(judgeEntry(at(0), { ...WATCHING, plays: [] }), 'watched', '259');
    // 2299: live play closed pause-idle with 34 s left; the entry 152 s after its end.
    assert.equal(
      judgeEntry(at(0), { ...WATCHING, plays: [live(-152 * S, 'pause-idle', 210 * S, 176 * S)] }),
      'continuation',
      '2299',
    );
    // 2299 is rejected for its own reason even had the app not been watching.
    assert.equal(
      judgeEntry(at(0), { ...notRunningFrom(-H), plays: [live(-152 * S, 'pause-idle', 210 * S, 176 * S)] }),
      'continuation',
    );
  });

  it('inserts 90 and the eight repeats: not running, previous play 52 min to 14.8 h earlier', () => {
    assert.equal(judgeEntry(at(0), { ...notRunningFrom(-10 * MIN), plays: [] }), 'insert', '90');
    const delays = [52 * MIN, 75 * MIN, 2 * H, 3.5 * H, 5 * H, 8 * H, 11 * H, 14.8 * H];
    const reasons = ['pause-idle', 'track-change', 'playback-stopped', 'app-shutdown', 'observation-paused', 'pause-idle', 'track-change', 'observation-lost'];
    delays.forEach((delay, i) => {
      // The worst shape for them: the previous play stopped with time left. Still outside the 30-minute window.
      const previous = live(-delay, reasons[i]!, 200 * S, 120 * S);
      assert.equal(judgeEntry(at(0), { ...notRunningFrom(-delay - MIN), plays: [previous] }), 'insert', `repeat at ${delay / MIN} min`);
    });
  });
});

// ─── Properties ──────────────────────────────────────────────────────────────────────────────────

const arbOffset = fc.integer({ min: -48 * H, max: 48 * H });
const arbPlay: fc.Arbitrary<KnownPlay> = fc.record({
  endedAt: arbOffset.map(at),
  provenance: fc.constantFrom('live' as const, 'backfilled' as const),
  closeReason: fc.constantFrom('track-change', 'pause-idle', 'playback-stopped', 'app-shutdown', 'observation-paused', 'observation-lost'),
  durationMs: fc.integer({ min: 0, max: 15 * MIN }),
  maxProgressMs: fc.integer({ min: 0, max: 15 * MIN }),
});
const arbGap: fc.Arbitrary<GapSpan> = fc
  .tuple(arbOffset, fc.option(fc.integer({ min: 0, max: 10 * H }), { nil: null }))
  .map(([start, length]) => ({ startedAt: at(start), endedAt: length === null ? null : at(start + length) }));
const arbFacts: fc.Arbitrary<CatchUpFacts> = fc.record({
  plays: fc.array(arbPlay, { maxLength: 6 }),
  gaps: fc.array(arbGap, { maxLength: 4 }),
  trackingSince: fc.option(arbOffset.map(at), { nil: null }),
});

describe('properties', () => {
  it('PBT-111: a play of the track ending within 60 s of played_at makes it a duplicate, whatever else holds', () => {
    fc.assert(
      fc.property(arbFacts, arbPlay, fc.integer({ min: -DUPLICATE_TOLERANCE_MS, max: DUPLICATE_TOLERANCE_MS }), (facts, play, d) => {
        const near = { ...play, endedAt: at(d) };
        return judgeEntry(at(0), { ...facts, plays: [...facts.plays, near] }) === 'duplicate';
      }),
    );
  });

  it('PBT-112: monotone in the gaps — a gap never turns insert into a rejection; it can only turn watched into insert', () => {
    fc.assert(
      fc.property(arbFacts, arbGap, (facts, gap) => {
        const before = judgeEntry(at(0), facts);
        const after = judgeEntry(at(0), { ...facts, gaps: [...facts.gaps, gap] });
        if (before === 'insert') return after === 'insert';
        if (before === 'watched') return after === 'watched' || after === 'insert';
        return after === before;
      }),
    );
  });

  it('PBT-113: not observing before tracking_since; a gap covers its edges; an open gap covers every later instant', () => {
    fc.assert(
      fc.property(arbOffset, fc.array(arbGap, { maxLength: 4 }), fc.integer({ min: 1, max: 48 * H }), (since, gaps, before) =>
        isObserving(T0 + since - before, gaps, at(since)) === false,
      ),
    );
    fc.assert(
      fc.property(arbGap, fc.integer({ min: 0, max: 10 * H }), (gap, later) => {
        const start = Date.parse(gap.startedAt);
        const since = at(-100 * H);
        const edgesCovered = !isObserving(start, [gap], since) && (gap.endedAt === null || !isObserving(Date.parse(gap.endedAt), [gap], since));
        const openCovers = gap.endedAt !== null || !isObserving(start + later, [gap], since);
        return edgesCovered && openCovers;
      }),
    );
  });

  it('PBT-114: continuation agrees with an independent oracle of BR-114.2 when no duplicate matches', () => {
    // The oracle, written from the rule's words in whole seconds, not from the implementation.
    const oracle = (play: KnownPlay): boolean => {
      if (play.provenance !== 'live') return false;
      if (play.closeReason === 'track-change') return false;
      const leftS = (play.durationMs - play.maxProgressMs) / 1000;
      if (leftS <= 0) return false;
      const afterS = (T0 - Date.parse(play.endedAt)) / 1000;
      return leftS - 60 <= afterS && afterS <= 30 * 60;
    };
    fc.assert(
      fc.property(arbFacts, (facts) => {
        const verdict = judgeEntry(at(0), facts);
        if (verdict === 'duplicate') return true;
        return (verdict === 'continuation') === facts.plays.some(oracle);
      }),
      { numRuns: 500 },
    );
  });
});
