/**
 * The running record (U14, LC-113; BR-113): `not-running` gaps, `tracking_since`, the sign of life. PBT-116, the guards
 * of `logical-components.md`, and the order in `server.ts` (P-116).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';

import { RunningRecord, SIGN_OF_LIFE_MS, type RunningStore } from '../src/history/RunningRecord.js';
import { SqliteHistoryRepository } from '../src/history/SqliteHistoryRepository.js';

const T0 = Date.parse('2026-06-01T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const noTimer = () => () => {};

/** An in-memory store; `gaps` in the order written. */
function memoryStore(): RunningStore & { gaps: { from: string; to: string }[]; aliveAt: string | null; trackingSince: string | null } {
  const store = {
    gaps: [] as { from: string; to: string }[],
    aliveAt: null as string | null,
    trackingSince: null as string | null,
    runningRecord: () => ({ aliveAt: store.aliveAt, trackingSince: store.trackingSince }),
    setTrackingSince: (v: string) => {
      store.trackingSince ??= v;
    },
    writeAliveAt: (v: string) => {
      store.aliveAt = v;
    },
    recordNotRunning: (from: string, to: string) => {
      store.gaps.push({ from, to });
    },
  };
  return store;
}

describe('BR-113 on the real database', () => {
  it('the first start writes tracking_since and no gap; a later start never moves it', () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const first = new RunningRecord(repo, { schedule: noTimer, log: () => {} });
    assert.deepEqual(first.start(T0), { kind: 'first' });
    assert.equal(repo.runningRecord().trackingSince, iso(T0));
    assert.deepEqual(repo.observationGaps(null, null), []);

    first.stop(T0 + 5_000);
    new RunningRecord(repo, { schedule: noTimer, log: () => {} }).start(T0 + 60_000);
    assert.equal(repo.runningRecord().trackingSince, iso(T0), 'tracking_since is written once');
    repo.setTrackingSince(iso(T0 + 99_000));
    assert.equal(repo.runningRecord().trackingSince, iso(T0), 'and the store itself refuses to move it');
    repo.close();
  });

  it('a stop then a start writes exactly one CLOSED not-running gap from the stop time to the start', () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const run = new RunningRecord(repo, { schedule: noTimer, log: () => {} });
    run.start(T0);
    run.stop(T0 + 10 * 60_000);
    const outcome = new RunningRecord(repo, { schedule: noTimer, log: () => {} }).start(T0 + 25 * 60_000);
    assert.deepEqual(outcome, { kind: 'gap', from: iso(T0 + 10 * 60_000), to: iso(T0 + 25 * 60_000) });
    const gaps = repo.observationGaps(null, null);
    assert.equal(gaps.length, 1);
    assert.deepEqual(
      { startedAt: gaps[0]!.startedAt, endedAt: gaps[0]!.endedAt, endInferred: gaps[0]!.endInferred, causes: gaps[0]!.causes },
      { startedAt: iso(T0 + 10 * 60_000), endedAt: iso(T0 + 25 * 60_000), endInferred: false, causes: ['not-running'] },
    );
    // Closed: the gap recorder's one-open-row index is untouched, so it can still open its own.
    assert.equal(repo.findOpenObservationGap(), null);
    repo.close();
  });

  it('and the catch-up reads it: an instant inside it is not observed (catchUpFacts)', () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const run = new RunningRecord(repo, { schedule: noTimer, log: () => {} });
    run.start(T0);
    run.stop(T0 + 60_000);
    new RunningRecord(repo, { schedule: noTimer, log: () => {} }).start(T0 + 3_600_000);
    assert.equal(repo.catchUpFacts('t', iso(T0 + 1_800_000)).gaps.length, 1);
    assert.equal(repo.catchUpFacts('t', iso(T0 + 30_000)).gaps.length, 0);
    assert.equal(repo.catchUpFacts('t', iso(T0)).trackingSince, iso(T0));
    repo.close();
  });

  it('a clock that moved backwards writes no gap, and logs it (113.7)', () => {
    const store = memoryStore();
    const lines: string[] = [];
    const run = new RunningRecord(store, { schedule: noTimer, log: (l) => lines.push(l) });
    run.start(T0);
    run.stop(T0 + 60_000);
    assert.equal(new RunningRecord(store, { schedule: noTimer, log: (l) => lines.push(l) }).start(T0).kind, 'clock-backwards');
    assert.deepEqual(store.gaps, []);
    assert.ok(lines.some((l) => l.includes('after this start')));
    assert.equal(store.aliveAt, iso(T0), 'the sign of life is replaced, so the next start compares against this clock');
  });

  it('a failed write is logged once and never thrown (113.5)', () => {
    const lines: string[] = [];
    const broken: RunningStore = {
      runningRecord: () => {
        throw new Error('disk I/O error');
      },
      setTrackingSince: () => {},
      writeAliveAt: () => {
        throw new Error('disk I/O error');
      },
      recordNotRunning: () => {},
    };
    const run = new RunningRecord(broken, { schedule: noTimer, log: (l) => lines.push(l) });
    assert.deepEqual(run.start(T0), { kind: 'failed' });
    run.beat(T0 + 60_000);
    run.stop(T0 + 120_000);
    assert.equal(lines.length, 1, lines.join('\n'));
    assert.match(lines[0]!, /could not write the running record/);
  });

  it('the sign of life is scheduled every 60 s, and the stop cancels it', () => {
    const store = memoryStore();
    let scheduled: { beat: () => void; every: number } | null = null;
    let cancelled = 0;
    let clock = T0;
    const run = new RunningRecord(store, {
      log: () => {},
      now: () => clock,
      schedule: (beat, every) => {
        scheduled = { beat, every };
        return () => cancelled++;
      },
    });
    run.start(T0);
    assert.equal(scheduled!.every, SIGN_OF_LIFE_MS);
    clock = T0 + 60_000;
    scheduled!.beat();
    assert.equal(store.aliveAt, iso(T0 + 60_000));
    run.stop(T0 + 90_000);
    assert.equal(cancelled, 1);
    assert.equal(store.aliveAt, iso(T0 + 90_000));
  });
});

describe('PBT-116: the not-running gaps cover every downtime, and at most 60 s of running, only before a crash', () => {
  const arbRun = fc.record({
    runMs: fc.integer({ min: 1_000, max: 10 * SIGN_OF_LIFE_MS }),
    downMs: fc.integer({ min: 1, max: 48 * 3_600_000 }),
    crash: fc.boolean(),
  });

  it('holds for generated run histories', () => {
    fc.assert(
      fc.property(fc.array(arbRun, { minLength: 1, maxLength: 8 }), (runs) => {
        const store = memoryStore();
        const stops: { atMs: number; crash: boolean }[] = [];
        const starts: number[] = [];
        let t = T0;
        for (const run of runs) {
          const record = new RunningRecord(store, { schedule: noTimer, log: () => {} });
          starts.push(t);
          record.start(t);
          // The schedule's beats, every 60 s while running.
          for (let beat = t + SIGN_OF_LIFE_MS; beat < t + run.runMs; beat += SIGN_OF_LIFE_MS) record.beat(beat);
          const end = t + run.runMs;
          if (!run.crash) record.stop(end);
          stops.push({ atMs: end, crash: run.crash });
          t = end + run.downMs;
        }
        // One gap per restart, each ending exactly at the next start.
        if (store.gaps.length !== runs.length - 1) return false;
        return store.gaps.every((gap, i) => {
          const from = Date.parse(gap.from);
          const to = Date.parse(gap.to);
          const stop = stops[i]!;
          const covered = from <= stop.atMs && to === starts[i + 1];
          const overreach = stop.atMs - from;
          return covered && (stop.crash ? overreach <= SIGN_OF_LIFE_MS : overreach === 0);
        });
      }),
    );
  });
});

describe('P-116: the order in server.ts', () => {
  const SERVER = readFileSync(new URL('../src/server.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const at = (needle: string) => {
    const i = SERVER.indexOf(needle);
    assert.ok(i >= 0, `server.ts no longer contains ${needle}`);
    return i;
  };

  it('the running record starts before the gap recorder and before startRecording() (which runs the startup catch-up)', () => {
    assert.ok(at('runningRecord.start(') < at('gapRecorder.start('));
    assert.ok(at('runningRecord.start(') < at('\nstartRecording();'));
    assert.equal(SERVER.split('runningRecord.start(').length, 2, 'started in one place');
  });

  it('at shutdown, it is written after the gap recorder closed its row and before the database closes', () => {
    const body = SERVER.slice(at('function closeHistory(): void {'));
    assert.ok(body.indexOf('gapRecorder?.shutdown(') < body.indexOf('runningRecord?.stop('));
    assert.ok(body.indexOf('runningRecord?.stop(') < body.indexOf('repository?.close()'));
    assert.ok(body.indexOf('runningRecord?.stop(') > 0);
  });
});
