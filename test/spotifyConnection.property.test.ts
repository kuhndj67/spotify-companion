/**
 * U12 — the Spotify connection's decisions (`src/spotify/connection.ts`, LC-97): PBT-101…PBT-105 and the sentences
 * of frontend-components.md §1.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import './fc-config.js';
import {
  CONNECTION_MODES, DENIAL_MESSAGES, DOORS, MAX_RETRY_AFTER_S, PURPOSES, REASON_MAX_CHARS, RUNNING_STATE,
  admit, connectionMode, connectionView, describeConnection, formatRemaining, parseRetryAfter, readRefusalReason,
  reasonWords, waitFrom,
  type ConnectionState, type LoadedState, type SpotifyWait,
} from '../src/spotify/connection.js';
import { isRateLimited } from '../src/pollBackoff.js';
import { isMcpErrorText } from '../src/configuration/mcpErrorText.js';

const T0 = Date.parse('2026-12-18T14:02:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
/** A fixed clock rendering for the sentences: UTC "HH:MM". The real callers pass the zone they show. */
const clock = (s: string) => s.slice(11, 16);

const arbMs = fc.integer({ min: Date.parse('2020-01-01T00:00:00Z'), max: Date.parse('2040-01-01T00:00:00Z') });
const arbWait: fc.Arbitrary<SpotifyWait> = fc.record({
  receivedAtMs: arbMs,
  retryAfterS: fc.integer({ min: 0, max: 30 * 24 * 3600 }),
  reason: fc.option(fc.string({ maxLength: 40 }), { nil: null }),
  source: fc.constantFrom('direct' as const, 'read' as const),
}).map((w) => waitFrom(w.receivedAtMs, w.retryAfterS, 429, w.reason, w.source));
const arbState: fc.Arbitrary<ConnectionState> = fc.record({
  version: fc.constant(1 as const),
  manualPause: fc.option(arbMs.map((ms) => ({ since: iso(ms) })), { nil: null }),
  spotifyWait: fc.option(arbWait, { nil: null }),
});
const arbLoaded: fc.Arbitrary<LoadedState> = fc.oneof({ weight: 9, arbitrary: arbState }, { weight: 1, arbitrary: fc.constant('unreadable' as const) });

describe('connectionMode (BR-101.1)', () => {
  it('PBT-101: exactly one mode, and each mode exactly when its definition holds', () => {
    fc.assert(
      fc.property(arbLoaded, arbMs, fc.boolean(), (state, now, answered) => {
        const mode = connectionMode(state, now, answered);
        assert.ok(CONNECTION_MODES.includes(mode));
        if (state === 'unreadable') return assert.equal(mode, 'unreadable');
        const wait = state.spotifyWait;
        const ahead = wait !== null && now < Date.parse(wait.until);
        assert.equal(mode === 'paused', state.manualPause !== null, 'paused iff the manual fact is set');
        assert.equal(mode === 'waiting', state.manualPause === null && ahead, 'waiting iff no manual fact and now < until');
        assert.equal(mode === 'trial', state.manualPause === null && wait !== null && !ahead && !answered, 'trial');
        if (state.manualPause === null && wait === null) assert.equal(mode, 'running', 'running when neither fact');
        assert.notEqual(mode, 'unreadable');
      }),
    );
  });

  it('a wait whose `until` is not a date fails closed (positive control for the NaN comparison)', () => {
    const broken: ConnectionState = { ...RUNNING_STATE, spotifyWait: { ...waitFrom(T0, 60, 429, null, 'direct'), until: 'not a date' } };
    assert.equal(connectionMode(broken, T0 + 10 ** 12, false), 'waiting');
    assert.equal(connectionMode(RUNNING_STATE, T0, false), 'running');
  });
});

describe('admit (BR-101.2)', () => {
  it('PBT-102: running admits everything; closed modes admit nothing but the trial poll and the trial reason read', () => {
    for (const mode of CONNECTION_MODES) {
      for (const door of DOORS) {
        for (const purpose of PURPOSES) {
          const a = admit(mode, door, purpose);
          const expected = mode === 'running'
            || (mode === 'trial' && door === 'connector' && purpose === 'poll')
            || (mode === 'trial' && door === 'web-api' && purpose === 'read-reason');
          assert.equal(a.admit, expected, `${mode} ${door} ${purpose}`);
          if (!a.admit) assert.equal(a.mode, mode);
          if (mode !== 'running' && mode !== 'trial') assert.equal(a.admit, false, `${mode} admits nothing at all`);
        }
      }
    }
  });
});

describe('parseRetryAfter (BR-103.4)', () => {
  it('PBT-103: any non-negative integer string is that many seconds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_RETRY_AFTER_S }), (n) => {
        assert.equal(parseRetryAfter(String(n)), n);
      }),
    );
  });

  it('PBT-103: any other string is absent', () => {
    const notDigits = fc.string().filter((s) => !/^[0-9]+$/.test(s));
    fc.assert(fc.property(notDigits, (s) => assert.equal(parseRetryAfter(s), null)));
    for (const s of ['abc', '-5', '', ' ', '1.5', ' 30', '30 ', 'Wed, 21 Oct 2026 07:28:00 GMT', '+30', '0x10']) {
      assert.equal(parseRetryAfter(s), null, JSON.stringify(s));
    }
    assert.equal(parseRetryAfter(null), null);
    assert.equal(parseRetryAfter(undefined), null);
  });

  it('the measured waits (1.5 h, 1.6 h) are taken as they are; a huge one is still a wait, never absent', () => {
    assert.equal(parseRetryAfter('5400'), 5400);
    assert.equal(parseRetryAfter('5760'), 5760);
    assert.equal(parseRetryAfter('9'.repeat(400)), MAX_RETRY_AFTER_S);
    assert.equal(parseRetryAfter(String(MAX_RETRY_AFTER_S + 1)), MAX_RETRY_AFTER_S);
    assert.doesNotThrow(() => waitFrom(Date.parse('2040-01-01T00:00:00Z'), MAX_RETRY_AFTER_S, 429, null, 'direct'));
  });
});

describe('waitFrom (BR-103.2, 103.6)', () => {
  it('PBT-104: until − receivedAt = Retry-After, and the mode is closed at every moment before until', () => {
    fc.assert(
      fc.property(arbMs, fc.integer({ min: 1, max: 30 * 24 * 3600 }), fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (received, retryS, f) => {
        const wait = waitFrom(received, retryS, 429, 'QUOTA_EXCEEDED', 'direct');
        assert.equal(Date.parse(wait.until) - Date.parse(wait.receivedAt), retryS * 1000);
        const state: ConnectionState = { ...RUNNING_STATE, spotifyWait: wait };
        const now = received + Math.floor(f * retryS * 1000);
        assert.ok(now < Date.parse(wait.until));
        assert.equal(connectionMode(state, now, false), 'waiting');
        assert.equal(connectionMode(state, now, true), 'waiting', 'an answer cannot end a wait early');
        assert.equal(connectionMode(state, Date.parse(wait.until), false), 'trial');
      }),
    );
  });
});

describe('readRefusalReason (BR-103.5)', () => {
  it('PBT-105: total over any body; a string of at most 200 characters, or none', () => {
    const anyJson = fc.jsonValue().map((v) => JSON.stringify(v));
    const shaped = fc.record({ error: fc.record({ reason: fc.string({ maxLength: 400 }), message: fc.string() }, { requiredKeys: [] }), reason: fc.anything() }, { requiredKeys: [] }).map((v) => JSON.stringify(v));
    fc.assert(
      fc.property(fc.oneof(fc.string(), anyJson, shaped), (body) => {
        let r: string | null = null;
        assert.doesNotThrow(() => { r = readRefusalReason(body); });
        if (r !== null) {
          const s: string = r;
          assert.ok(Array.from(s).length <= REASON_MAX_CHARS && s.length > 0);
          assert.doesNotMatch(s, /[\u0000-\u001f\u007f]/);
        }
      }),
    );
  });

  it('reads the recorded shape, then falls back in order: error.reason, reason, error.message', () => {
    assert.equal(readRefusalReason('{"error":{"status":429,"message":"API rate limit exceeded","reason":"QUOTA_EXCEEDED"}}'), 'QUOTA_EXCEEDED');
    assert.equal(readRefusalReason('{"reason":"QUOTA_EXCEEDED"}'), 'QUOTA_EXCEEDED');
    assert.equal(readRefusalReason('{"error":{"status":429,"message":"API rate limit exceeded"}}'), 'API rate limit exceeded');
    assert.equal(readRefusalReason('{"error":{"reason":42,"message":"m"}}'), 'm', 'a non-string reason is skipped');
    for (const body of ['', 'Too many requests', '{', '[]', 'null', '{"error":"x"}', '{"error":{"reason":"   "}}']) {
      assert.equal(readRefusalReason(body), null, body);
    }
    assert.equal(readRefusalReason(JSON.stringify({ reason: 'é'.repeat(300) })), 'é'.repeat(REASON_MAX_CHARS));
    assert.equal(readRefusalReason(JSON.stringify({ reason: 'A\nB\u0000C' })), 'A B C');
  });
});

describe('describeConnection (BR-110, frontend-components.md §1)', () => {
  const paused: ConnectionState = { ...RUNNING_STATE, manualPause: { since: iso(T0) } };
  const quota = (receivedMs: number, seconds: number) => waitFrom(receivedMs, seconds, 429, 'QUOTA_EXCEEDED', 'read');
  const say = (state: LoadedState, now: number, answered = false, saved = true) =>
    describeConnection(connectionView(state, now, answered, saved), now, clock);

  it('one sentence per row of the table', () => {
    assert.equal(say(paused, T0 + 60_000), 'Paused by you since 14:02. Nothing is being recorded.');
    const waiting: ConnectionState = { ...RUNNING_STATE, spotifyWait: quota(T0, 92 * 60) };
    assert.equal(say(waiting, T0), 'Spotify quota exceeded; waiting until 15:34 (1 h 32 min). Nothing is being recorded.');
    assert.equal(say({ ...waiting, manualPause: { since: iso(T0 + 1000) } }, T0 + 2000),
      "Paused by you. Spotify's own wait ends at 15:34 (quota exceeded); the app stays paused after it.");
    assert.equal(say(waiting, T0 + 92 * 60_000), "Spotify's wait has ended; trying once.");
    assert.equal(say('unreadable', T0), 'Paused: the pause file could not be read. Resume rewrites it.');
    assert.equal(say(paused, T0, false, false), 'Paused by you since 14:02. Nothing is being recorded. Not saved: a restart would resume.');
  });

  it('a pause that outlives Spotify\'s wait shows the pause alone (BR-104.3 clears the wait from view)', () => {
    const state: ConnectionState = { manualPause: { since: iso(T0) }, spotifyWait: quota(T0, 60), version: 1 };
    const view = connectionView(state, T0 + 61_000, false, true);
    assert.equal(view.mode, 'paused');
    assert.equal(view.until, null);
    assert.equal(view.stayPausedAfterWait, false);
    assert.equal(describeConnection(view, T0 + 61_000, clock), 'Paused by you since 14:02. Nothing is being recorded.');
  });

  it('a wait without a reason is still described, and the remaining time rounds up', () => {
    const state: ConnectionState = { ...RUNNING_STATE, spotifyWait: waitFrom(T0, 30, 429, null, 'direct') };
    assert.equal(say(state, T0), 'Spotify refused requests; waiting until 14:02 (1 min). Nothing is being recorded.');
    assert.equal(formatRemaining(T0 + 3_600_000, T0), '1 h');
    assert.equal(formatRemaining(T0 + 45 * 60_000 + 1, T0), '46 min');
    assert.equal(formatRemaining(T0, T0), 'under 1 min');
    assert.equal(reasonWords('QUOTA_EXCEEDED'), 'quota exceeded');
    assert.equal(reasonWords('Rate limit exceeded'), 'Rate limit exceeded');
  });

  it('running says nothing about a wait, and a view carries no reason the mode does not show', () => {
    fc.assert(
      fc.property(arbLoaded, arbMs, fc.boolean(), (state, now, answered) => {
        const view = connectionView(state, now, answered, true);
        if (view.mode === 'running') assert.deepEqual([view.since, view.until, view.reason, view.stayPausedAfterWait], [null, null, null, false]);
        if (view.until !== null) assert.ok(Date.parse(view.until) > now, 'a shown wait is in the future');
        assert.equal(typeof describeConnection(view, now, clock), 'string');
      }),
    );
  });
});

describe('DENIAL_MESSAGES (P-104)', () => {
  it('are fixed sentences no Spotify-failure matcher recognises', () => {
    for (const [mode, message] of Object.entries(DENIAL_MESSAGES)) {
      assert.equal(isRateLimited(message), false, mode);
      assert.equal(isMcpErrorText(message), false, mode);
    }
    // Positive control: the matchers do fire on the words a reason could carry.
    assert.equal(isRateLimited('Not sent: rate limit'), true);
    assert.equal(isMcpErrorText('Error getting current track: x'), true);
  });
});
