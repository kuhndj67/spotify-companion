/**
 * Migration 10 (issue #42): `play.isrc_lookup`, the terminator of the ISRC work set.
 *
 * Additive (BR-37.4): one nullable column, so a schema-9 image (a rollback) opens a v10 database, applies nothing and
 * keeps recording plays.
 */

import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';

import { MIGRATIONS, currentVersion, migrate, pendingVersions } from '../src/history/migrations.js';

const upTo = (v: number) => MIGRATIONS.filter((m) => m.version <= v);
const columns = (db: DatabaseSync) =>
  (db.prepare('PRAGMA table_info(play)').all() as { name: string }[]).map((c) => c.name);

function insertPlay(db: DatabaseSync, isrc: string | null): void {
  db.prepare(
    `INSERT INTO play (track_id, isrc, title, artist_name, album_name, started_at, ended_at, outcome, close_reason,
                       provenance, classifier_version, ev_listened_ms, ev_duration_ms, ev_completion_ratio,
                       ev_max_progress_ms, ev_max_gap_ms, ev_observation_count, ev_saw_pause, ev_rewound,
                       ev_ended_with_idle)
     VALUES ('t', ?, 'A Song', 'An Artist', 'An Album', '2026-08-31T10:00:00.000Z', '2026-08-31T10:03:00.000Z',
             'unknown', 'playback-stopped', 'backfilled', 1, 0, 180000, 0, 0, 0, 0, 0, 0, 1)`,
  ).run(isrc);
}

describe('migration 10: play.isrc_lookup (issue #42)', () => {
  it('v9 → v10 adds isrc_lookup to play and nothing else', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(9));
    const tables = () => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
    const before = { columns: columns(db), tables: tables() };
    assert.deepEqual(pendingVersions(db, upTo(10)), [10]);

    migrate(db, upTo(10));
    assert.equal(currentVersion(db), 10);
    assert.deepEqual(columns(db).filter((c) => !before.columns.includes(c)), ['isrc_lookup']);
    assert.deepEqual(tables(), before.tables);
  });

  it('existing plays are untouched: isrc_lookup starts null', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(9));
    insertPlay(db, null);
    migrate(db, upTo(10));
    assert.deepEqual({ ...(db.prepare('SELECT isrc, isrc_lookup FROM play').get() as object) }, { isrc: null, isrc_lookup: null });
  });

  it("accepts only Spotify's two answers (positive control: any other value is refused)", () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(10));
    insertPlay(db, null);
    db.exec("UPDATE play SET isrc_lookup = 'no-isrc'");
    db.exec("UPDATE play SET isrc_lookup = 'not-found'");
    assert.throws(() => db.exec("UPDATE play SET isrc_lookup = 'error'"), /CHECK constraint failed/);
  });

  it('additive: schema-9 code against a v10 database applies nothing and still records a play (rollback)', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, upTo(10));
    assert.deepEqual(migrate(db, upTo(9)), { from: 10, to: 10, applied: [] });
    insertPlay(db, 'USAAA0000001');
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM play').get() as { n: number }).n, 1);
  });
});
