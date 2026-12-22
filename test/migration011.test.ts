/**
 * Migration 11 (U14, LC-114; FR-87, BR-115): removal of the plays the owner approved as recorded in error, matched by
 * identity digest. PBT-115 and the guards of `logical-components.md`.
 *
 * ⚠️ The four real identities are not in this file, by design (BR-115.2): the tests use `removePlaysByIdentity` with
 * digests of synthetic rows, and check that migration 11 itself removes nothing on a database that is not the owner's,
 * however its ids collide.
 */

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import fc from 'fast-check';

import { MIGRATIONS, currentVersion, migrate, pendingVersions, removePlaysByIdentity } from '../src/history/migrations.js';
import { playIdentityDigest } from '../src/history/playIdentity.js';

const upTo = (v: number) => MIGRATIONS.filter((m) => m.version <= v);
const count = (db: DatabaseSync, sql: string) => (db.prepare(sql).get() as { n: number }).n;

interface Row {
  id: number;
  trackId: string;
  startedAt: string;
  endedAt: string;
  provenance: 'live' | 'backfilled';
}

function insertPlay(db: DatabaseSync, row: Row): void {
  db.prepare(
    `INSERT INTO play (id, track_id, title, artist_name, album_name, started_at, ended_at, outcome, close_reason,
                       provenance, classifier_version, ev_listened_ms, ev_duration_ms, ev_completion_ratio,
                       ev_max_progress_ms, ev_max_gap_ms, ev_observation_count, ev_saw_pause, ev_rewound,
                       ev_ended_with_idle)
     VALUES (?, ?, 'A Song', 'An Artist', 'An Album', ?, ?, 'unknown', 'playback-stopped', ?, 1, 0, 180000, 0, 0, 0, 0,
             0, 0, 1)`,
  ).run(row.id, row.trackId, row.startedAt, row.endedAt, row.provenance);
}

/** A row in `table` referring to `playId`, every other NOT NULL column filled with a neutral value. */
function insertReferencing(db: DatabaseSync, table: 'decision_log' | 'skip_attempt', playId: number): void {
  const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }[])
    .filter((c) => c.name === 'play_id' || (c.notnull === 1 && c.dflt_value === null && c.pk === 0));
  const value = (c: { name: string; type: string }) => {
    if (c.name === 'play_id') return playId;
    if (c.name === 'verdict') return 'no-match';
    return /INT|REAL/i.test(c.type) ? 0 : 'x';
  };
  db.prepare(`INSERT INTO ${table} (${cols.map((c) => c.name).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(
    ...cols.map(value),
  );
}

const row = (id: number, provenance: 'live' | 'backfilled' = 'backfilled', track = `track${id}`): Row => ({
  id,
  trackId: track,
  startedAt: `2026-06-01T10:${String(id % 60).padStart(2, '0')}:00.000Z`,
  endedAt: `2026-06-01T10:${String(id % 60).padStart(2, '0')}:30.000Z`,
  provenance,
});
const digest = (r: Row) => playIdentityDigest(r);

describe('migration 11: plays recorded in error (U14, BR-115)', () => {
  it('v10 → v11 changes no table or column, and reports what it removed', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(10));
    assert.deepEqual(pendingVersions(db, upTo(11)), [11]);
    const report = migrate(db, upTo(11));
    assert.equal(currentVersion(db), 11);
    assert.deepEqual(report.applied, [`11: ${MIGRATIONS.find((m) => m.version === 11)!.description} (removed 0 of 4 plays recorded in error)`]);
  });

  it('⭐ on a database whose plays carry the SAME IDS as the four, with other identities, it removes nothing', () => {
    // The public-image hazard (BR-115.1): these ids name other people's plays on their deployments.
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(10));
    for (const id of [259, 2299, 2417, 2418]) insertPlay(db, row(id));
    migrate(db, upTo(11));
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM play'), 4);
  });

  it('removes exactly the backfilled rows whose digest is listed; a digest matching nothing is skipped', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(11));
    const rows = [row(1), row(2), row(3), row(4, 'live')];
    for (const r of rows) insertPlay(db, r);
    db.exec('INSERT INTO observation (play_id, sequence, at_ms, progress_ms, duration_ms, is_playing) VALUES (1, 0, 0, 0, 180000, 1)');
    const removed = removePlaysByIdentity(db, new Set([digest(rows[0]!), digest(rows[2]!), digest(rows[3]!), 'f'.repeat(64)]));
    assert.equal(removed, 2, 'the live row is never removed, and the unmatched digest is skipped');
    assert.deepEqual((db.prepare('SELECT id FROM play ORDER BY id').all() as { id: number }[]).map((r) => r.id), [2, 4]);
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM observation'), 0, "a removed play's trail goes with it");
  });

  it('a play a decision or a skip attempt refers to is skipped, not forced (BR-115.4)', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db, upTo(11));
    for (const r of [row(1), row(2), row(3)]) insertPlay(db, r);
    insertReferencing(db, 'decision_log', 1);
    insertReferencing(db, 'skip_attempt', 2);
    assert.equal(removePlaysByIdentity(db, new Set([digest(row(1)), digest(row(2)), digest(row(3))])), 1);
    assert.deepEqual((db.prepare('SELECT id FROM play ORDER BY id').all() as { id: number }[]).map((r) => r.id), [1, 2]);
  });

  it('rollback: schema-10 code against a v11 database applies nothing and still records a play', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(11));
    assert.deepEqual(migrate(db, upTo(10)), { from: 11, to: 11, applied: [] });
    insertPlay(db, row(7));
    assert.equal(count(db, 'SELECT COUNT(*) AS n FROM play'), 1);
  });

  it('PBT-115: on generated plays with colliding ids, the removal deletes exactly the backfilled rows in the set', () => {
    const arbRow = fc.record({
      trackId: fc.constantFrom('a', 'b', 'c'),
      minute: fc.integer({ min: 0, max: 5 }),
      provenance: fc.constantFrom('live' as const, 'backfilled' as const),
      chosen: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(arbRow, { minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 5000 }), (specs, firstId) => {
        // Ids start anywhere (they collide with anyone's), identities may repeat (same track, same minute).
        const db = new DatabaseSync(':memory:');
        migrate(db, upTo(11));
        const rows = specs.map((s, i) => ({
          id: firstId + i,
          trackId: s.trackId,
          startedAt: `2026-06-01T10:0${s.minute}:00.000Z`,
          endedAt: `2026-06-01T10:0${s.minute}:30.000Z`,
          provenance: s.provenance,
        }));
        rows.forEach((r) => insertPlay(db, r));
        const set = new Set(rows.filter((_, i) => specs[i]!.chosen).map(digest));
        const expected = rows.filter((r) => !(r.provenance === 'backfilled' && set.has(digest(r)))).map((r) => r.id);
        const removed = removePlaysByIdentity(db, set);
        const left = (db.prepare('SELECT id FROM play ORDER BY id').all() as { id: number }[]).map((r) => r.id);
        return removed === rows.length - expected.length && JSON.stringify(left) === JSON.stringify(expected);
      }),
      { numRuns: 100 },
    );
  });
});
