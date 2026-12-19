/**
 * U12 — the connection's saved state (`src/spotify/ConnectionStateStore.ts`, LC-99; BR-105; P-107, P-108).
 *
 * Every test here is about a way "paused" can be lost: a file that cannot be read must start closed (`unreadable`),
 * never `running`; only a missing file is a fresh install.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import fc from 'fast-check';
import './fc-config.js';

import { CONNECTION_STATE_FILE, ConnectionStateStore, validateConnectionState } from '../src/spotify/ConnectionStateStore.js';
import { RUNNING_STATE, connectionMode, waitFrom, type ConnectionState } from '../src/spotify/connection.js';

let dir: string;
let path: string;
let store: ConnectionStateStore;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'spotify-connection-'));
  path = join(dir, CONNECTION_STATE_FILE);
  store = new ConnectionStateStore(path);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const T0 = Date.parse('2026-12-18T14:02:00.000Z');
const PAUSED_IN_WAIT: ConnectionState = {
  version: 1,
  manualPause: { since: new Date(T0).toISOString() },
  spotifyWait: waitFrom(T0, 5400, 429, 'QUOTA_EXCEEDED', 'read'),
};

describe('load (BR-105.2, 105.3)', () => {
  it('a missing file is a fresh install: running', () => {
    const load = store.load();
    assert.deepEqual(load, { source: 'missing', state: RUNNING_STATE });
  });

  it('what is saved is what is loaded', () => {
    assert.deepEqual(store.save(PAUSED_IN_WAIT), { ok: true });
    assert.deepEqual(store.load(), { source: 'file', state: PAUSED_IN_WAIT });
    assert.deepEqual(readdirSync(dir), [CONNECTION_STATE_FILE], 'no temp file left behind');
  });

  const bad: Record<string, string> = {
    'truncated': JSON.stringify(PAUSED_IN_WAIT).slice(0, 40),
    'invalid JSON': '{ paused: yes }',
    'empty': '',
    'an array': '[]',
    'another version': JSON.stringify({ ...PAUSED_IN_WAIT, version: 2 }),
    'no version': JSON.stringify({ manualPause: null, spotifyWait: null }),
    'a missing field': JSON.stringify({ version: 1, manualPause: null }),
    'a pause that is not an object': JSON.stringify({ ...PAUSED_IN_WAIT, manualPause: true }),
    'a pause time that is not a date': JSON.stringify({ ...PAUSED_IN_WAIT, manualPause: { since: 'yesterday' } }),
    'a wrong type in until': JSON.stringify({ ...PAUSED_IN_WAIT, spotifyWait: { ...PAUSED_IN_WAIT.spotifyWait, until: 5400 } }),
    'an until that is not a real date': JSON.stringify({ ...PAUSED_IN_WAIT, spotifyWait: { ...PAUSED_IN_WAIT.spotifyWait, until: '2026-13-45T99:99:99Z' } }),
    'a status that is text': JSON.stringify({ ...PAUSED_IN_WAIT, spotifyWait: { ...PAUSED_IN_WAIT.spotifyWait, status: '429' } }),
    'an unknown source': JSON.stringify({ ...PAUSED_IN_WAIT, spotifyWait: { ...PAUSED_IN_WAIT.spotifyWait, source: 'guess' } }),
    'an over-long reason': JSON.stringify({ ...PAUSED_IN_WAIT, spotifyWait: { ...PAUSED_IN_WAIT.spotifyWait, reason: 'x'.repeat(201) } }),
  };
  for (const [what, content] of Object.entries(bad)) {
    it(`🔴 ${what} → unreadable (closed), never running`, () => {
      writeFileSync(path, content, 'utf8');
      const load = store.load();
      assert.equal(load.source, 'unreadable');
      assert.equal(connectionMode('unreadable', T0, false), 'unreadable');
      assert.equal(readFileSync(path, 'utf8'), content, 'the file is not touched until Resume rewrites it');
    });
  }

  it('an unknown extra field is ignored (a later version may add one)', () => {
    writeFileSync(path, JSON.stringify({ ...RUNNING_STATE, note: 'x' }), 'utf8');
    assert.deepEqual(store.load(), { source: 'file', state: RUNNING_STATE });
  });

  it('anything validate accepts round-trips; any random JSON value is either a valid state or rejected', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const s = validateConnectionState(v);
        if (s !== null) assert.deepEqual(validateConnectionState(JSON.parse(JSON.stringify(s))), s);
      }),
    );
  });
});

describe('save (P-107)', () => {
  it('a failing writer returns { ok: false } and never throws', () => {
    const failing = new ConnectionStateStore(path, () => ({ ok: false, reason: 'EROFS: read-only file system' }));
    assert.deepEqual(failing.save(PAUSED_IN_WAIT), { ok: false, reason: 'EROFS: read-only file system' });
    const throwing = new ConnectionStateStore(path, () => { throw new Error('EACCES'); });
    assert.deepEqual(throwing.save(PAUSED_IN_WAIT), { ok: false, reason: 'EACCES' });
  });

  it('a directory that cannot hold the file is a failed write, not an exception', () => {
    writeFileSync(join(dir, 'blocker'), 'x');
    const blocked = new ConnectionStateStore(join(dir, 'blocker', CONNECTION_STATE_FILE));
    const outcome = blocked.save(PAUSED_IN_WAIT);
    assert.equal(outcome.ok, false);
  });
});
