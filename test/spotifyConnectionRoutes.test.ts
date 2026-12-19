/**
 * U12 Step 13 (LC-108; BR-102): `GET`/`POST /api/spotify-connection`, over the real gate and a memory store whose
 * writer can be made to fail.
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createApi, type ApiDeps } from '../src/api.js';
import { SpotifyGate } from '../src/spotify/SpotifyGate.js';
import type { ConnectionLoad } from '../src/spotify/ConnectionStateStore.js';
import type { ConnectionState } from '../src/spotify/connection.js';

const NOW = '2026-12-18T14:02:00.000Z';
const servers: Server[] = [];
after(() => Promise.all(servers.map((s) => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); }))));

function deps(extra: Partial<ApiDeps>): ApiDeps {
  return {
    repository: null, historyStartupError: null, exportService: null, likedSet: null, labelStartupError: null,
    observerStats: null, nowPlaying: { current: { playing: false } }, listToolNames: async () => [],
    diagnostics: async () => ({ ok: true, steps: [] }) as never, likedFor: () => undefined, ruleSet: null, decisionLog: null,
    backTest: null, reloadRules: null, automation: null, skipExecutorEnabled: false, skipAttempts: null,
    now: () => NOW, reportTimeZone: 'UTC', ...extra,
  };
}

async function install(initial: ConnectionLoad = { source: 'missing', state: { version: 1, manualPause: null, spotifyWait: null } }) {
  let failing = false;
  const saves: ConnectionState[] = [];
  const gate = new SpotifyGate(
    { load: () => initial, save: (s) => (failing ? { ok: false, reason: 'EROFS: read-only file system' } : (saves.push(s), { ok: true })) },
    { now: () => Date.parse(NOW), log: () => {} },
  );
  const app = express();
  app.use(createApi(deps({ spotifyConnection: gate })));
  const server = createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/spotify-connection`;
  const post = (body: string) => fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  return { gate, base, post, saves, fail: (on: boolean) => { failing = on; } };
}

describe('GET /api/spotify-connection', () => {
  it('the view, the sentence and (after an unreadable start) why', async () => {
    const s = await install({ source: 'unreadable', detail: 'Unexpected end of JSON input' });
    const r = await fetch(s.base);
    assert.equal(r.status, 200);
    const body = await r.json() as Record<string, unknown>;
    assert.equal(body.mode, 'unreadable');
    assert.equal(body.unreadableDetail, 'Unexpected end of JSON input');
    assert.equal(typeof body.sentence, 'string');
  });

  it('503 when the control is absent', async () => {
    const app = express();
    app.use(createApi(deps({})));
    const server = createServer(app);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    servers.push(server);
    const port = (server.address() as AddressInfo).port;
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/spotify-connection`)).status, 503);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/spotify-connection`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"pause"}' })).status, 503);
  });
});

describe('POST /api/spotify-connection (BR-102)', () => {
  it('pause, then resume: 200 each, the state saved, the gate follows', async () => {
    const s = await install();
    const p = await s.post('{"action":"pause"}');
    assert.equal(p.status, 200);
    const paused = await p.json() as { mode: string; since: string; saved: boolean; sentence: string };
    assert.deepEqual([paused.mode, paused.since, paused.saved], ['paused', NOW, true]);
    assert.match(paused.sentence, /Paused by you since 14:02 UTC/);
    assert.equal(s.gate.mode(), 'paused');

    const r = await s.post('{"action":"resume"}');
    assert.equal(r.status, 200);
    assert.equal((await r.json() as { mode: string }).mode, 'running');
    assert.equal(s.gate.mode(), 'running');
    assert.equal(s.saves.length, 2);
  });

  it('🔴 400 for anything but exactly {"action":"pause"|"resume"}; the gate is untouched', async () => {
    const s = await install();
    for (const body of ['{"action":"Pause"}', '{"pause":true}', '{"action":"pause","extra":1}', '{"action":true}', '[]', '"pause"', 'null', '{}', 'not json']) {
      const r = await s.post(body);
      assert.equal(r.status, 400, body);
      assert.equal(s.gate.mode(), 'running', body);
    }
    assert.equal(s.saves.length, 0);
  });

  it('🔴 an unsaved Pause still closes the gate (200, saved: false, the sentence says a restart would resume)', async () => {
    const s = await install();
    s.fail(true);
    const r = await s.post('{"action":"pause"}');
    assert.equal(r.status, 200);
    const body = await r.json() as { mode: string; saved: boolean; sentence: string };
    assert.equal(body.mode, 'paused');
    assert.equal(body.saved, false);
    assert.match(body.sentence, /Not saved: a restart would resume\./);
    assert.equal(s.gate.mode(), 'paused');
  });

  it('🔴 an unsaved Resume does not take effect: 503, the gate stays closed, the body says why', async () => {
    const s = await install({ source: 'file', state: { version: 1, manualPause: { since: NOW }, spotifyWait: null } });
    s.fail(true);
    const r = await s.post('{"action":"resume"}');
    assert.equal(r.status, 503);
    const body = await r.json() as { mode: string; error: string };
    assert.equal(body.mode, 'paused', 'the state as it stands, not an echo of the request');
    assert.match(body.error, /Not resumed: the state could not be saved \(EROFS/);
    assert.equal(s.gate.mode(), 'paused');
  });
});
