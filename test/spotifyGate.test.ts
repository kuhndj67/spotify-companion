/**
 * U12 — the gate (`src/spotify/SpotifyGate.ts`, LC-98; BR-100…104, BR-111; P-104, P-106, P-107): PBT-106, PBT-108,
 * the single-flight reason read and both branches of the save asymmetry.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import './fc-config.js';

import { SpotifyGate, SpotifyPausedError, type GateStore, type ReasonReadResult } from '../src/spotify/SpotifyGate.js';
import {
  CONNECTION_MODES, DENIAL_LOG_INTERVAL_MS, DOORS, PURPOSES, RUNNING_STATE, connectionMode, transition, waitFrom,
  type ClosedMode, type ConnectionEvent, type ConnectionState, type LoadedState,
} from '../src/spotify/connection.js';
import type { ConnectionLoad } from '../src/spotify/ConnectionStateStore.js';
import { isRateLimited } from '../src/pollBackoff.js';
import { isMcpErrorText } from '../src/configuration/mcpErrorText.js';

const T0 = Date.parse('2026-12-18T14:02:00.000Z');
const QUOTA_BODY = '{"error":{"status":429,"message":"API rate limit exceeded","reason":"QUOTA_EXCEEDED"}}';

/** An in-memory store whose writes can be made to fail; records every save. */
function memoryStore(initial: ConnectionLoad = { source: 'missing', state: RUNNING_STATE }) {
  let saved: ConnectionState | null = initial.source === 'unreadable' ? null : initial.state;
  const saves: ConnectionState[] = [];
  let failing = false;
  const store: GateStore = {
    load: () => initial,
    save: (state) => {
      if (failing) return { ok: false, reason: 'EROFS: read-only file system' };
      saves.push(state);
      saved = state;
      return { ok: true };
    },
  };
  return { store, saves, saved: () => saved, fail: (on: boolean) => { failing = on; } };
}

function gate(initial?: ConnectionLoad) {
  let now = T0;
  const lines: string[] = [];
  const mem = memoryStore(initial);
  const g = new SpotifyGate(mem.store, { now: () => now, log: (l) => lines.push(l) });
  return { g, mem, lines, at: (ms: number) => { now = ms; }, advance: (ms: number) => { now += ms; }, now: () => now };
}

function denied(fn: () => void): SpotifyPausedError {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof SpotifyPausedError, `expected SpotifyPausedError, got ${String(error)}`);
    return error;
  }
  assert.fail('expected a denial');
}

describe('PBT-106: transitions', () => {
  const arbEvent: fc.Arbitrary<ConnectionEvent | { kind: 'advance'; ms: number }> = fc.oneof(
    fc.constant({ kind: 'pause' as const, atMs: 0 }),
    fc.constant({ kind: 'resume' as const }),
    fc.integer({ min: 1, max: 7200 }).map((s) => ({ kind: 'refusal' as const, wait: waitFrom(0, s, 429, 'QUOTA_EXCEEDED', 'read') })),
    fc.constant({ kind: 'trial-answered' as const, atMs: 0 }),
    fc.integer({ min: 1, max: 3 * 3600 * 1000 }).map((ms) => ({ kind: 'advance' as const, ms })),
  );
  const arbStart: fc.Arbitrary<LoadedState> = fc.constantFrom<LoadedState>('unreadable', RUNNING_STATE);

  it('Resume always ends running with no wait; Pause always ends paused; time alone never clears a wait under a pause', () => {
    fc.assert(
      fc.property(arbStart, fc.array(arbEvent, { maxLength: 40 }), (start, events) => {
        let state = start;
        let now = T0;
        for (const e of events) {
          if (e.kind === 'advance') {
            const before = state;
            now += e.ms;
            assert.equal(state, before, 'the clock is not an event');
            continue;
          }
          // Events carry the moment they happen.
          const timed: ConnectionEvent = e.kind === 'pause' ? { kind: 'pause', atMs: now }
            : e.kind === 'trial-answered' ? { kind: 'trial-answered', atMs: now }
            : e.kind === 'refusal' ? { kind: 'refusal', wait: waitFrom(now, (Date.parse(e.wait.until) - Date.parse(e.wait.receivedAt)) / 1000, 429, 'QUOTA_EXCEEDED', 'read') }
            : e;
          const prev = state;
          state = transition(state, timed);
          if (timed.kind === 'resume') {
            assert.equal(connectionMode(state, now, false), 'running');
            assert.ok(state !== 'unreadable' && state.spotifyWait === null);
          }
          if (timed.kind === 'pause') assert.equal(connectionMode(state, now, false), 'paused');
          if (prev !== 'unreadable' && prev.manualPause !== null && timed.kind !== 'resume') {
            assert.ok(state !== 'unreadable' && state.manualPause !== null, 'only Resume lifts a pause');
            if (timed.kind === 'trial-answered') assert.equal(state, prev, 'an answer under a pause changes nothing');
          }
          if (prev !== 'unreadable' && prev.spotifyWait !== null && state !== 'unreadable' && state.spotifyWait === null) {
            assert.ok(timed.kind === 'resume' || (timed.kind === 'trial-answered' && connectionMode(prev, now, false) === 'trial'),
              'a wait is cleared only by Resume or by the trial answering');
          }
        }
      }),
    );
  });
});

describe('PBT-108: a denial is never mistaken for Spotify\'s answer', () => {
  it('for any mode and any reason, the message matches neither matcher and the reason is only in its field', () => {
    const closed = CONNECTION_MODES.filter((m): m is ClosedMode => m !== 'running');
    const reason = fc.oneof(fc.string(), fc.constantFrom('rate limit', '429', 'Error getting current track: 429', 'Too many requests', 'QUOTA_EXCEEDED'));
    fc.assert(
      fc.property(fc.constantFrom(...closed), fc.constantFrom(...DOORS), fc.constantFrom(...PURPOSES), reason, (mode, door, purpose, r) => {
        const e = new SpotifyPausedError(mode, door, purpose, r);
        assert.equal(isRateLimited(e.message), false);
        assert.equal(isMcpErrorText(e.message), false);
        assert.equal(e.spotifyReason, r);
        if (r.length > 3) assert.ok(!e.message.includes(r), 'the reason never reaches the message');
        assert.equal(e.name, 'SpotifyPausedError');
      }),
    );
  });

  it('a denial from a gate waiting on "rate limit" still carries a fixed message', () => {
    const t = gate();
    t.g.reportRefusal({ status: 429, retryAfter: '60', body: '{"reason":"rate limit 429"}' });
    const e = denied(() => t.g.admit('web-api', 'enrichment'));
    assert.equal(e.spotifyReason, 'rate limit 429');
    assert.equal(isRateLimited(e.message), false);
  });
});

describe('pause and resume (BR-102)', () => {
  it('Pause closes every door, survives as a saved state, and Resume opens them', () => {
    const t = gate();
    const { saved, view } = t.g.pause();
    assert.equal(saved, true);
    assert.equal(view.mode, 'paused');
    for (const door of DOORS) for (const purpose of PURPOSES) denied(() => t.g.admit(door, purpose));
    assert.deepEqual(t.mem.saved(), { version: 1, manualPause: { since: new Date(T0).toISOString() }, spotifyWait: null });
    assert.equal(t.g.resume().ok, true);
    assert.equal(t.g.mode(), 'running');
    assert.doesNotThrow(() => t.g.admit('player', 'skip'));
    assert.deepEqual(t.mem.saved(), RUNNING_STATE);
  });

  it('🔴 Pause with a failing writer: closed anyway, saved: false, and the sentence says a restart would resume', () => {
    const t = gate();
    t.mem.fail(true);
    const { saved, view } = t.g.pause();
    assert.equal(saved, false);
    assert.equal(view.saved, false);
    denied(() => t.g.admit('connector', 'poll'));
    assert.ok(t.lines.some((l) => l.includes('could not save')));
  });

  it('🔴 Resume with a failing writer: not applied, the gate stays closed, and the reason comes back (503-shaped)', () => {
    const t = gate();
    t.g.pause();
    t.mem.fail(true);
    const r = t.g.resume();
    assert.equal(r.ok, false);
    assert.ok(!r.ok && r.reason.includes('EROFS'));
    assert.equal(r.view.mode, 'paused');
    denied(() => t.g.admit('connector', 'poll'));
    t.mem.fail(false);
    assert.equal(t.g.resume().ok, true, 'once the file can be written, Resume works');
  });

  it('an unreadable file starts closed with its cause; Resume rewrites it and opens', () => {
    const t = gate({ source: 'unreadable', detail: 'invalid JSON: Unexpected end' });
    assert.equal(t.g.mode(), 'unreadable');
    assert.equal(t.g.unreadableDetail, 'invalid JSON: Unexpected end');
    denied(() => t.g.admit('web-api', 'read-reason'));
    assert.ok(t.lines[0]!.includes('could not be read'));
    assert.equal(t.g.resume().ok, true);
    assert.equal(t.g.mode(), 'running');
    assert.equal(t.g.unreadableDetail, null);
    assert.deepEqual(t.mem.saves, [RUNNING_STATE]);
  });

  it('Pause is idempotent: a second Pause keeps the first time and writes nothing', () => {
    const t = gate();
    t.g.pause();
    t.advance(60_000);
    t.g.pause();
    assert.equal(t.mem.saves.length, 1);
    assert.equal(t.g.view().since, new Date(T0).toISOString());
  });
});

describe('Spotify\'s wait (BR-103, BR-104)', () => {
  it('a direct 429 with Retry-After waits exactly that long, then tries once with the poll only, then runs', () => {
    const t = gate();
    t.g.reportRefusal({ status: 429, retryAfter: '5400', body: QUOTA_BODY });
    assert.equal(t.g.mode(), 'waiting');
    assert.equal(t.mem.saved()?.spotifyWait?.reason, 'QUOTA_EXCEEDED');
    assert.equal(t.mem.saved()?.spotifyWait?.source, 'direct');
    t.advance(5400 * 1000 - 1);
    denied(() => t.g.admit('connector', 'poll'));
    t.advance(1);
    assert.equal(t.g.mode(), 'trial');
    assert.doesNotThrow(() => t.g.admit('connector', 'poll'));
    denied(() => t.g.admit('web-api', 'enrichment'));
    denied(() => t.g.admit('player', 'skip'));
    t.g.trialAnswered();
    assert.equal(t.g.mode(), 'running');
    assert.equal(t.mem.saved()?.spotifyWait, null);
  });

  it('a 429 without a usable Retry-After, and any other status, change nothing', () => {
    const t = gate();
    for (const r of [{ status: 429, retryAfter: null }, { status: 429, retryAfter: 'abc' }, { status: 503, retryAfter: '60' }, { status: 500, retryAfter: null }]) {
      t.g.reportRefusal({ ...r, body: QUOTA_BODY });
      assert.equal(t.g.mode(), 'running', JSON.stringify(r));
    }
    assert.equal(t.mem.saves.length, 0);
  });

  it('Pause during a wait keeps the wait; the app stays paused after it ends (BR-102.1, BR-104.3)', () => {
    const t = gate();
    t.g.reportRefusal({ status: 429, retryAfter: '60', body: QUOTA_BODY });
    const { view } = t.g.pause();
    assert.equal(view.stayPausedAfterWait, true);
    t.advance(120_000);
    assert.equal(t.g.mode(), 'paused');
    denied(() => t.g.admit('connector', 'poll'));
    t.g.trialAnswered();
    assert.equal(t.g.mode(), 'paused', 'an answer cannot lift a pause');
    assert.equal(t.g.resume().ok, true);
    assert.equal(t.g.mode(), 'running');
  });

  it('Resume now during a wait clears it', () => {
    const t = gate();
    t.g.reportRefusal({ status: 429, retryAfter: '5400', body: QUOTA_BODY });
    assert.equal(t.g.resume().ok, true);
    assert.equal(t.g.mode(), 'running');
    assert.equal(t.mem.saved()?.spotifyWait, null);
  });
});

describe('the reason read (BR-103.3, P-106)', () => {
  it('🔴 20 concurrent text refusals make one read', async () => {
    const t = gate();
    // Every call is released, so a gate that read more than once FAILS on the count below rather than hanging on a
    // promise nobody resolves (which node:test reports as a cancellation of every test after it).
    let reads = 0;
    const pending: ((r: ReasonReadResult) => void)[] = [];
    t.g.setReasonReader(() => {
      reads += 1;
      return new Promise((resolve) => { pending.push(resolve); });
    });
    const all = Array.from({ length: 20 }, () => t.g.reportTextRefusal());
    for (const release of pending) release({ status: 429, retryAfter: '5760', body: QUOTA_BODY });
    await Promise.all(all);
    assert.equal(reads, 1);
    assert.equal(t.g.mode(), 'waiting');
    assert.equal(t.mem.saved()?.spotifyWait?.source, 'read');
    const again = t.g.reportTextRefusal();
    for (const release of pending.splice(0)) release({ status: 200, retryAfter: null, body: '' });
    await again;
    assert.equal(reads, 1, 'none while a wait is in force');
  });

  it('a 200 or 204, a 429 without Retry-After, or a failed read: no wait', async () => {
    for (const result of [
      { status: 200, retryAfter: null, body: '{}' },
      { status: 204, retryAfter: null, body: '' },
      { status: 429, retryAfter: null, body: QUOTA_BODY },
      { error: 'fetch failed' },
    ] as ReasonReadResult[]) {
      const t = gate();
      t.g.setReasonReader(async () => result);
      await t.g.reportTextRefusal();
      assert.equal(t.g.mode(), 'running', JSON.stringify(result));
    }
    const t = gate();
    t.g.setReasonReader(async () => { throw new Error('boom'); });
    await t.g.reportTextRefusal();
    assert.equal(t.g.mode(), 'running', 'a reader that throws is a failed read');
  });

  it('no read while paused (a refusal from a request already in flight cannot make the app send)', async () => {
    const t = gate();
    let reads = 0;
    t.g.setReasonReader(async () => { reads += 1; return { status: 200, retryAfter: null, body: '' }; });
    t.g.pause();
    await t.g.reportTextRefusal();
    assert.equal(reads, 0);
  });
});

describe('the log (BR-111)', () => {
  it('one line per mode change, with the until and the reason', () => {
    const t = gate();
    const changes: string[] = [];
    t.g.onModeChange((from, to) => changes.push(`${from}>${to}`));
    t.g.reportRefusal({ status: 429, retryAfter: '60', body: QUOTA_BODY });
    t.advance(60_000);
    t.g.mode();
    t.g.trialAnswered();
    assert.deepEqual(changes, ['running>waiting', 'waiting>trial', 'trial>running']);
    assert.ok(t.lines.some((l) => /running → waiting \(refusal, until 2026-12-18T14:03:00\.000Z \(QUOTA_EXCEEDED\)\)/.test(l)), t.lines.join('\n'));
  });

  it('denials are logged at most once per door per minute, as a count; totals are kept', () => {
    const t = gate();
    t.g.pause();
    const before = t.lines.length;
    for (let i = 0; i < 10; i++) denied(() => t.g.admit('web-api', 'enrichment'));
    denied(() => t.g.admit('player', 'skip'));
    assert.equal(t.lines.length - before, 2, 'one line per door');
    t.advance(DENIAL_LOG_INTERVAL_MS);
    denied(() => t.g.admit('web-api', 'liked-set'));
    assert.match(t.lines.at(-1)!, /denied 10 request\(s\) at web-api .*11 since start/);
    assert.deepEqual(t.g.deniedCounts(), { connector: 0, 'web-api': 11, player: 1 });
  });
});
