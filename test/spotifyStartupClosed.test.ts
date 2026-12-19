/**
 * U12 Step 13 (P-108; BR-105.2, 105.3): a start with a closed state file sends **nothing** to Spotify.
 *
 * The real `ConnectionStateStore` reads a real file; the real gate is built from it; the three real door clients sit on
 * recording transports (the global `fetch` for doors 2 and 3, a fake connector for door 1); then every startup action
 * `server.ts` takes is run: the poll loop, the catch-up, the liked-set refresh, the label sweep, the playback context,
 * a skip, and a Diagnostics sweep. A missing file (a fresh install, `running`) is the control: the same transports do
 * see traffic, so their silence in the closed cases means something.
 *
 * Plus a structural check on `server.ts`: the gate is built above every startup call that can send.
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';

const scratch = mkdtempSync(join(tmpdir(), 'spotify-startup-'));
writeFileSync(join(scratch, 'spotify-config.json'), JSON.stringify({ clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh' }));
// config.ts reads the environment once at import: set before the dynamic imports below.
process.env.SPOTIFY_CONFIG_PATH = join(scratch, 'spotify-config.json');
process.env.POLL_INTERVAL_MS = '5';

const { ConnectionStateStore, CONNECTION_STATE_FILE } = await import('../src/spotify/ConnectionStateStore.js');
const { SpotifyGate } = await import('../src/spotify/SpotifyGate.js');
const { SpotifyMcpClient } = await import('../src/mcp/spotifyMcpClient.js');
const { SpotifyWebApiClient } = await import('../src/spotify/webApiClient.js');
const { SpotifyPlayerClient } = await import('../src/playback/spotifyPlayerClient.js');
const { NowPlayingService } = await import('../src/nowPlayingService.js');
const { EnrichmentService } = await import('../src/spotify/enrichment.js');
const { LikedSetCache } = await import('../src/spotify/LikedSetCache.js');
const { RecentlyPlayedBackfill } = await import('../src/history/RecentlyPlayedBackfill.js');
const { SqliteHistoryRepository } = await import('../src/history/SqliteHistoryRepository.js');
const { PlaybackContextCache } = await import('../src/playback/playbackContext.js');
const { runDiagnostics } = await import('../src/diagnostics.js');

const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
  rmSync(scratch, { recursive: true, force: true });
});

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One start of the app's Spotify side, on a state file holding `file` (undefined: no file). Returns what was sent. */
async function startWith(file: string | undefined) {
  const dir = mkdtempSync(join(scratch, 'state-'));
  const path = join(dir, CONNECTION_STATE_FILE);
  if (file !== undefined) writeFileSync(path, file);

  const sent: string[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    const url = String(input);
    sent.push(url);
    if (url.includes('accounts.spotify.com')) {
      return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600 }), { status: 200 });
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  let toolCalls = 0;
  const connect = async () => ({
    callTool: async () => { toolCalls++; return { content: [{ type: 'text', text: 'Nothing is currently playing on Spotify' }] }; },
    listTools: async () => ({ tools: [] }),
    close: async () => {},
  }) as unknown as Client;

  // The order server.ts uses: the gate first, from the file, then the doors.
  const gate = new SpotifyGate(new ConnectionStateStore(path), { log: () => {} });
  const mcp = new SpotifyMcpClient({ gate, connect });
  const webApi = new SpotifyWebApiClient(gate);
  gate.setReasonReader(() => webApi.readRefusal());
  const player = new SpotifyPlayerClient(() => webApi.getAccessToken('skip'), () => {}, gate);
  const enrichment = new EnrichmentService(webApi);
  const repo = new SqliteHistoryRepository(':memory:');

  const nowPlaying = new NowPlayingService(mcp, enrichment, gate);
  nowPlaying.start();
  await Promise.all([
    new RecentlyPlayedBackfill(webApi, repo).run(),
    new LikedSetCache({ api: webApi }).refresh(),
    new PlaybackContextCache(webApi).ensure('t1'),
    player.skipToNext(),
    webApi.get('/tracks/t1', 'label-isrc').catch(() => null),
    runDiagnostics(mcp, webApi, enrichment),
  ]);
  await settle(60);
  nowPlaying.stop();
  repo.close();
  return { mode: gate.mode(), spotifyRequests: sent.filter((u) => /spotify\.com/.test(u)).length, toolCalls, current: nowPlaying.current };
}

const iso = (ms: number) => new Date(ms).toISOString();

describe('startup with a closed state file sends nothing (P-108, BR-105.2–105.3)', () => {
  for (const [name, file, mode] of [
    ['paused by hand', JSON.stringify({ version: 1, manualPause: { since: iso(Date.now() - 60_000) }, spotifyWait: null }), 'paused'],
    ["Spotify's wait in force", JSON.stringify({ version: 1, manualPause: null, spotifyWait: { until: iso(Date.now() + 3_600_000), receivedAt: iso(Date.now() - 60_000), status: 429, reason: 'quota', source: 'direct' } }), 'waiting'],
    ['a truncated file', '{"version":1,"manualPa', 'unreadable'],
    ['a wrong type in until', JSON.stringify({ version: 1, manualPause: null, spotifyWait: { until: 12, receivedAt: iso(Date.now()), status: 429, reason: null, source: 'direct' } }), 'unreadable'],
  ] as const) {
    it(`🔴 ${name}: zero Web API requests, zero connector calls, every tick paused`, async () => {
      const r = await startWith(file);
      assert.equal(r.mode, mode);
      assert.equal(r.spotifyRequests, 0);
      assert.equal(r.toolCalls, 0);
      assert.ok('paused' in r.current, JSON.stringify(r.current));
    });
  }

  it('control: no file (a fresh install) is running, and the same transports DO see traffic', async () => {
    const r = await startWith(undefined);
    assert.equal(r.mode, 'running');
    assert.ok(r.spotifyRequests > 0, `${r.spotifyRequests} Web API requests`);
    assert.ok(r.toolCalls > 0, `${r.toolCalls} connector calls`);
  });
});

describe('server.ts builds the gate before anything can send (P-108)', () => {
  const server = readFileSync(new URL('../src/server.ts', import.meta.url), 'utf8');
  const at = (needle: string) => {
    const i = server.indexOf(needle);
    assert.ok(i >= 0, `server.ts no longer contains ${JSON.stringify(needle)}: update this guard`);
    return i;
  };

  it('the gate is constructed above the doors and every startup sender', () => {
    const gate = at('new SpotifyGate(');
    for (const sender of [
      'new SpotifyMcpClient(', 'new SpotifyWebApiClient(', 'new SpotifyPlayerClient(', 'nowPlaying.start()',
      'void likedSet\n      .refresh()', 'runCatchUp(\'at startup\')', '.runOnce()',
    ]) {
      assert.ok(gate < at(sender), `${sender} comes before the gate`);
    }
  });
});
