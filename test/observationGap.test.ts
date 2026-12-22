/**
 * U12 — when the app was not watching: `observation_gap` (LC-105, LC-106; BR-108.1–108.4): PBT-110, the recorder
 * against a real database, and migration 9.
 */

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import './fc-config.js';

import { NO_GAP, gapStep, gapTick, type GapCause, type GapState, type GapTick } from '../src/history/observationGap.js';
import { ObservationGapRecorder, type GapStore } from '../src/history/ObservationGapRecorder.js';
import { OBSERVATION_LOST_AFTER_MS } from '../src/history/PlayObserver.js';
import { MIGRATIONS, currentVersion, migrate, pendingVersions } from '../src/history/migrations.js';
import { SqliteHistoryRepository } from '../src/history/SqliteHistoryRepository.js';
import type { Snapshot } from '../src/nowPlayingService.js';

const T0 = Date.parse('2026-12-18T14:02:00.000Z');
const ERROR: Snapshot = { error: 'Spotify returned an error', detail: 'x' };
const TRACK = { playing: true, trackId: 't', progressMs: 1, durationMs: 2, isPlaying: true, enrichment: null } as unknown as Snapshot;
const paused = (mode: 'paused' | 'waiting' | 'trial' | 'unreadable', extra: Partial<{ since: string; until: string; reason: string }> = {}): Snapshot => ({
  paused: { mode, since: extra.since ?? null, until: extra.until ?? null, reason: extra.reason ?? null, saved: true, stayPausedAfterWait: false },
});

// ─── PBT-110 ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** A model database: the rows the actions would leave. */
interface ModelRow { startedAt: string; endedAt: string | null; causes: readonly GapCause[] }

const arbTick: fc.Arbitrary<{ tick: GapTick; dt: number }> = fc.record({
  dt: fc.integer({ min: 1, max: 40_000 }),
  tick: fc.oneof(
    fc.constant<GapTick>({ kind: 'observed' }),
    fc.constant<GapTick>(gapTick(ERROR)),
    fc.constantFrom<GapTick>(gapTick(paused('paused')), gapTick(paused('waiting', { until: '2026-12-18T16:00:00.000Z', reason: 'QUOTA_EXCEEDED' })), gapTick(paused('trial')), gapTick(paused('unreadable'))),
  ),
});

describe('PBT-110: the gap decisions', () => {
  it('at most one open row; closed by the next observation; started ≤ ended; causes first-seen, no repeats', () => {
    fc.assert(
      fc.property(fc.array(arbTick, { maxLength: 60 }), (ticks) => {
        let state: GapState = NO_GAP;
        let now = T0;
        const rows: ModelRow[] = [];
        for (const { tick, dt } of ticks) {
          now += dt;
          const step = gapStep(state, tick, now);
          for (const a of step.actions) {
            const open = rows.filter((r) => r.endedAt === null);
            if (a.kind === 'open') {
              assert.equal(open.length, 0, 'never a second open row');
              rows.push({ startedAt: a.row.startedAt, endedAt: null, causes: a.row.causes });
            } else if (a.kind === 'update') {
              assert.equal(open.length, 1);
              open[0]!.causes = a.row.causes;
            } else {
              assert.equal(open.length, 1);
              open[0]!.endedAt = a.endedAt;
            }
          }
          if (tick.kind === 'observed') assert.equal(rows.filter((r) => r.endedAt === null).length, 0, 'an observation closes the gap');
          state = step.state;
        }
        for (const r of rows) {
          if (r.endedAt !== null) assert.ok(r.startedAt <= r.endedAt);
          assert.equal(new Set(r.causes).size, r.causes.length, 'no repeats');
        }
      }),
    );
  });

  it('a run of error ticks shorter than the bound, with no pause, produces no row', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 4_000 }), { minLength: 1, maxLength: 20 }), (gaps) => {
        fc.pre(gaps.reduce((a, b) => a + b, 0) <= OBSERVATION_LOST_AFTER_MS);
        let { state } = gapStep(NO_GAP, { kind: 'observed' }, T0);
        let now = T0;
        for (const dt of gaps) {
          now += dt;
          const step = gapStep(state, gapTick(ERROR), now);
          assert.deepEqual(step.actions, []);
          state = step.state;
        }
        assert.deepEqual(gapStep(state, { kind: 'observed' }, now + 1).actions, []);
      }),
    );
  });

  it('causes accumulate in first-seen order', () => {
    let { state } = gapStep(NO_GAP, { kind: 'observed' }, T0);
    const seq: Snapshot[] = [paused('waiting', { until: '2026-12-18T16:00:00.000Z', reason: 'QUOTA_EXCEEDED' }), ERROR, paused('paused', { since: '2026-12-18T14:03:00.000Z' }), paused('waiting')];
    let causes: readonly GapCause[] = [];
    seq.forEach((snap, i) => {
      const step = gapStep(state, gapTick(snap), T0 + (i + 1) * 5_000);
      for (const a of step.actions) if (a.kind !== 'close') causes = a.row.causes;
      state = step.state;
    });
    assert.deepEqual(causes, ['spotify-wait', 'errors', 'paused']);
  });

  it('starts at the last observation, or at the pause when that is later; a closed tick opens at once', () => {
    let { state } = gapStep(NO_GAP, { kind: 'observed' }, T0);
    const step = gapStep(state, gapTick(paused('paused', { since: new Date(T0 + 2_000).toISOString() })), T0 + 5_000);
    assert.deepEqual(step.actions.map((a) => a.kind), ['open']);
    assert.equal(step.actions[0]!.kind === 'open' && step.actions[0]!.row.startedAt, new Date(T0 + 2_000).toISOString());
    state = step.state;
    const errorsOnly = gapStep(gapStep(NO_GAP, { kind: 'observed' }, T0).state, gapTick(ERROR), T0 + 16_000);
    assert.equal(errorsOnly.actions[0]!.kind === 'open' && errorsOnly.actions[0]!.row.startedAt, new Date(T0).toISOString(), 'errors: from the last observation');
    assert.deepEqual(gapStep(state, { kind: 'observed' }, T0 + 60_000).actions, [{ kind: 'close', endedAt: new Date(T0 + 60_000).toISOString() }]);
  });
});

// ─── The recorder against the real database ───────────────────────────────────────────────────────────────────────

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function repo(): SqliteHistoryRepository {
  const dir = mkdtempSync(join(tmpdir(), 'observation-gap-'));
  dirs.push(dir);
  return new SqliteHistoryRepository(join(dir, 'history.db'));
}

describe('ObservationGapRecorder (BR-108)', () => {
  it('a pause becomes one row with its causes and Spotify\'s wait, closed at the first observation after it', () => {
    const r = repo();
    const rec = new ObservationGapRecorder(r, () => {});
    rec.start(T0);
    rec.tick(TRACK, T0);
    rec.tick(paused('waiting', { until: '2026-12-18T15:32:00.000Z', reason: 'QUOTA_EXCEEDED' }), T0 + 7_000);
    rec.tick(paused('waiting', { until: '2026-12-18T15:32:00.000Z', reason: 'QUOTA_EXCEEDED' }), T0 + 14_000);
    rec.tick(paused('paused', { since: new Date(T0 + 20_000).toISOString() }), T0 + 21_000);
    assert.equal(r.findOpenObservationGap()?.startedAt, new Date(T0).toISOString());
    rec.tick({ playing: false }, T0 + 90_000);
    assert.deepEqual(r.observationGaps(null, null), [{
      id: 1, startedAt: new Date(T0).toISOString(), endedAt: new Date(T0 + 90_000).toISOString(), endInferred: false,
      causes: ['spotify-wait', 'paused'], spotifyReason: 'QUOTA_EXCEEDED', spotifyUntil: '2026-12-18T15:32:00.000Z',
    }]);
    r.close();
  });

  it('🔴 a row left open by an ungraceful stop is closed at the next start, end_inferred; never left open across a start', () => {
    const r = repo();
    const first = new ObservationGapRecorder(r, () => {});
    first.start(T0);
    first.tick(paused('paused'), T0 + 1_000);
    // no shutdown: the process died
    const second = new ObservationGapRecorder(r, () => {});
    second.start(T0 + 3_600_000);
    assert.equal(r.findOpenObservationGap(), null);
    const [row] = r.observationGaps(null, null);
    assert.equal(row!.endedAt, new Date(T0 + 3_600_000).toISOString());
    assert.equal(row!.endInferred, true);
    r.close();
  });

  it('a graceful shutdown closes the open row at the stop time, not inferred', () => {
    const r = repo();
    const rec = new ObservationGapRecorder(r, () => {});
    rec.start(T0);
    rec.tick(paused('paused'), T0 + 1_000);
    rec.shutdown(T0 + 5_000);
    const [row] = r.observationGaps(null, null);
    assert.equal(row!.endedAt, new Date(T0 + 5_000).toISOString());
    assert.equal(row!.endInferred, false);
    r.close();
  });

  it('🔴 a failed write is counted in recording_gap, never thrown, never retried into a duplicate', () => {
    let opens = 0;
    let counted = 0;
    const lines: string[] = [];
    const failing: GapStore = {
      openObservationGap: () => { opens += 1; throw new Error('SQLITE_FULL'); },
      updateObservationGap: () => assert.fail('no update for a row that was never written'),
      closeObservationGap: () => assert.fail('no close for a row that was never written'),
      findOpenObservationGap: () => null,
      recordGap: () => { counted += 1; },
    };
    const rec = new ObservationGapRecorder(failing, (l) => lines.push(l));
    rec.tick(paused('paused'), T0);
    rec.tick(paused('waiting'), T0 + 5_000);
    rec.tick(paused('paused'), T0 + 10_000);
    rec.tick(TRACK, T0 + 15_000);
    assert.equal(opens, 1, 'the insert is not retried');
    assert.equal(counted, 1);
    assert.equal(lines.length, 1, 'logged once per failure class');
  });

  it('the database refuses a second open row (the recorder is not the only guard)', () => {
    const r = repo();
    r.openObservationGap({ startedAt: new Date(T0).toISOString(), causes: ['paused'], spotifyReason: null, spotifyUntil: null });
    assert.throws(() => r.openObservationGap({ startedAt: new Date(T0 + 1).toISOString(), causes: ['errors'], spotifyReason: null, spotifyUntil: null }), /UNIQUE/);
    r.close();
  });
});

// ─── Migration 9 (LC-106) ─────────────────────────────────────────────────────────────────────────────────────────

describe('migration 9', () => {
  const upTo = (v: number) => MIGRATIONS.filter((m) => m.version <= v);

  it('v8 → v9 adds observation_gap and nothing else', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(8));
    const before = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    assert.deepEqual(pendingVersions(db, upTo(9)), [9]);
    assert.deepEqual(migrate(db, upTo(9)).applied, ['9: U12 Spotify request budget: observation_gap (when the app was not watching)']);
    assert.equal(currentVersion(db), 9);
    const after = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    assert.deepEqual(after.filter((n) => !before.includes(n)), ['observation_gap']);
  });

  it('additive: v8 code against a v9 database applies nothing and still reads its plays (rollback, as measured)', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(9));
    assert.deepEqual(migrate(db, upTo(8)), { from: 9, to: 9, applied: [] });
    assert.ok(db.prepare('SELECT COUNT(*) AS n FROM play').get());
  });
});
