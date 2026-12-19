/**
 * Tests for NowPlayingService — the poll loop's change detection and enrichment attachment.
 *
 * The change-detection logic is what keeps the WebSocket from broadcasting on every poll:
 * progress advances constantly, so naive equality would push a message every 3 seconds to
 * every client. Getting this wrong is invisible in manual testing but wasteful at runtime.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { SpotifyMcpClient } from '../src/mcp/spotifyMcpClient.js';
import type { EnrichmentService, Enrichment } from '../src/spotify/enrichment.js';
import type { NowPlaying } from '../src/mcp/parseNowPlaying.js';
import type { PollGate, Snapshot } from '../src/nowPlayingService.js';
import type { ConnectionLoad } from '../src/spotify/ConnectionStateStore.js';
import type { ConnectionMode, ConnectionState } from '../src/spotify/connection.js';

// config.ts reads the environment once at import, and node:test gives each file its own
// process — so shortening the poll interval here affects only this suite. Without it the
// 3-second default means a single poll per test, and the change-detection assertions
// would pass vacuously.
const POLL_MS = 5;
process.env.POLL_INTERVAL_MS = String(POLL_MS);

const { NowPlayingService } = await import('../src/nowPlayingService.js');
// ⚠️ Dynamic too, and for the same reason: a STATIC import of the client loads config.ts before the line above
// sets the interval, and the change-detection tests then see one poll and fail (found 2026-10-08).
const { CredentialsDirectoryError, McpToolError } = await import('../src/mcp/spotifyMcpClient.js');
const { SpotifyGate, SpotifyPausedError } = await import('../src/spotify/SpotifyGate.js');

/** U12: a gate that is always open, for the tests that predate it. */
const OPEN_GATE: PollGate = {
  mode: () => 'running',
  view: () => ({ mode: 'running', since: null, until: null, reason: null, saved: true, stayPausedAfterWait: false }),
  trialAnswered: () => {},
  onModeChange: () => {},
};

/** Long enough for several poll cycles plus the async enrichment hop. */
const SEVERAL_POLLS = POLL_MS * 12;

const settle = (ms = SEVERAL_POLLS) => new Promise((resolve) => setTimeout(resolve, ms));

function track(overrides: Partial<NowPlaying> = {}): NowPlaying {
  return {
    isPlaying: true,
    track: 'Test Track',
    artist: 'Test Artist',
    album: 'Test Album',
    trackId: 'track-1',
    progress: '0:30',
    duration: '3:00',
    progressMs: 30_000,
    durationMs: 180_000,
    device: 'Desktop (Computer)',
    volume: '70%',
    shuffle: 'Off',
    repeat: 'off',
    raw: '# Currently Playing',
    ...overrides,
  };
}

function enrichment(overrides: Partial<Enrichment> = {}): Enrichment {
  return {
    trackId: 'track-1',
    isrc: 'USUM71703861',
    releaseDate: '2020-01-01',
    releaseDatePrecision: 'day',
    releaseYear: 2020,
    ageYears: 6,
    albumType: 'album',
    totalTracks: 10,
    trackNumber: 1,
    explicit: false,
    genres: [],
    genresUnavailableReason: null,
    primaryArtistId: 'artist-1',
    primaryArtistName: 'Test Artist',
    following: true,
    art: null,
    spotifyUrl: null,
    warnings: [],
    ...overrides,
  };
}

/** Stubs both collaborators and drives one poll cycle via start(). */
function makeService(options: {
  nowPlaying?: NowPlaying | null | (() => NowPlaying | null);
  mcpError?: Error;
  cached?: Enrichment;
  fetched?: Enrichment;
  onFetch?: () => void;
}) {
  const mcp = {
    async getNowPlaying() {
      if (options.mcpError) throw options.mcpError;
      return typeof options.nowPlaying === 'function'
        ? options.nowPlaying()
        : (options.nowPlaying ?? null);
    },
  } as unknown as SpotifyMcpClient;

  const enrichmentService = {
    get: () => options.cached,
    fetch: async () => {
      options.onFetch?.();
      return options.fetched ?? enrichment();
    },
  } as unknown as EnrichmentService;

  return new NowPlayingService(mcp, enrichmentService, OPEN_GATE);
}

/** Collects every event of one type until the service is stopped. */
function collect(
  service: InstanceType<typeof NowPlayingService>,
  event: 'tick' | 'change',
) {
  const seen: unknown[] = [];
  service.on(event, (snapshot: unknown) => seen.push(snapshot));
  return seen;
}

describe('NowPlayingService', () => {
  it('publishes a track snapshot on the first poll', async () => {
    const service = makeService({ nowPlaying: track() });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    assert.equal((snapshot as { playing: boolean }).playing, true);
    assert.equal((snapshot as { track: string }).track, 'Test Track');
  });

  it('publishes an idle snapshot when nothing is playing', async () => {
    const service = makeService({ nowPlaying: null });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    assert.deepEqual(snapshot, { playing: false });
  });

  it('publishes an error snapshot when MCP fails, instead of throwing', async () => {
    const service = makeService({ mcpError: new Error('mcp down') });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    const error = snapshot as { error: string; detail: string };
    assert.match(error.error, /Spotify MCP server/);
    assert.match(error.detail, /mcp down/);
  });

  it('FR-71: a Spotify error that arrived as TEXT is an error snapshot naming Spotify, not "could not reach"', async () => {
    // Verbatim from probe P-U7-3 (2026-10-08): a corrupted refresh token, on the real server.
    const text =
      'Error getting current track: Failed to refresh access token. Please run "npm run auth" to re-authenticate.';
    const service = makeService({ mcpError: new McpToolError('getNowPlaying', text) });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    const error = snapshot as { error: string; detail: string };
    assert.match(error.error, /^Spotify returned an error: Error getting current track: Failed to refresh/);
    assert.equal(error.detail, text);
    assert.ok(!('playing' in (snapshot as object)), 'never a now-playing snapshot — the F5 shape');
  });

  it('U9 (P-68): a blocked credentials directory shows ITS reason, not "could not reach the MCP server"', async () => {
    const reason = 'Credentials are mounted as single files, which cannot take a token refresh: mount ./secrets as a directory';
    const service = makeService({ mcpError: new CredentialsDirectoryError(reason) });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    const error = snapshot as { error: string; detail: string };
    assert.equal(error.error, reason);
    assert.equal(error.detail, reason);
    assert.doesNotMatch(error.error, /Spotify MCP server/);
  });

  it('BR-58.2: the reason on the indicator is bounded; the full text stays in detail', async () => {
    const text = `Error getting current track: ${'x'.repeat(500)}`;
    const service = makeService({ mcpError: new McpToolError('getNowPlaying', text) });
    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    service.stop();

    const error = snapshot as { error: string; detail: string };
    assert.ok(error.error.length <= 'Spotify returned an error: '.length + 200);
    assert.equal(error.detail, text);
  });

  it('U7 (P-49): pause() waits for a poll already IN FLIGHT, not just the next one', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    // Hold the first poll open inside "the MCP call".
    const mcp = { getNowPlaying: async () => { await gate; return null; } };
    const held = new NowPlayingService(mcp as unknown as SpotifyMcpClient, { get: () => undefined } as unknown as EnrichmentService, OPEN_GATE);
    held.start();
    let paused = false;
    const pausing = held.pause().then(() => (paused = true));
    await settle(POLL_MS * 3);
    assert.equal(paused, false, 'must not report paused while a poll is inside the MCP call');
    release();
    await pausing;
    assert.equal(paused, true);
  });

  it('exposes the latest snapshot via .current', async () => {
    const service = makeService({ nowPlaying: track() });
    assert.deepEqual(service.current, { playing: false });

    const tick = once(service, 'tick');
    service.start();
    await tick;
    service.stop();

    assert.equal((service.current as { track: string }).track, 'Test Track');
  });

  it('attaches enrichment asynchronously after the track appears', async () => {
    const service = makeService({ nowPlaying: track(), fetched: enrichment() });
    const ticks = collect(service, 'tick');

    service.start();
    await settle();
    service.stop();

    assert.ok(ticks.length >= 2, 'expected a bare tick then an enriched one');
    assert.equal((ticks[0] as { enrichment: unknown }).enrichment, null);
    const enriched = ticks.at(-1) as { enrichment: Enrichment | null };
    assert.equal(enriched.enrichment?.releaseDate, '2020-01-01');
  });

  it('uses a cached enrichment immediately without re-fetching', async () => {
    let fetched = false;
    const service = makeService({
      nowPlaying: track(),
      cached: enrichment(),
      onFetch: () => {
        fetched = true;
      },
    });

    const tick = once(service, 'tick');
    service.start();
    const [snapshot] = await tick;
    await settle();
    service.stop();

    assert.ok((snapshot as { enrichment: Enrichment }).enrichment);
    assert.equal(fetched, false, 'a cached enrichment must not trigger a fetch');
  });

  describe('change detection', () => {
    // Progress advances every poll. If that counted as a change, every client would get a
    // message every interval — the interpolation in the browser exists precisely so it
    // does not have to.
    it('does not emit change when only progress advances', async () => {
      let progressMs = 30_000;
      const service = makeService({
        nowPlaying: () => track({ progressMs: (progressMs += 3000) }),
        cached: enrichment(),
      });

      const changes = collect(service, 'change');
      service.start();
      await settle();
      service.stop();

      assert.equal(changes.length, 1, 'only the initial transition should count as a change');
    });

    it('emits change when the track changes', async () => {
      const ids = ['track-1', 'track-2'];
      let index = 0;
      const service = makeService({
        nowPlaying: () => track({ trackId: ids[Math.min(index++, 1)] }),
        cached: enrichment(),
      });

      const changes = collect(service, 'change');
      service.start();
      await settle();
      service.stop();

      assert.ok(changes.length >= 2, 'a new track must be announced');
    });

    it('emits change when playback is paused', async () => {
      let playing = true;
      const service = makeService({
        nowPlaying: () => track({ isPlaying: (playing = !playing) }),
        cached: enrichment(),
      });

      const changes = collect(service, 'change');
      service.start();
      await settle();
      service.stop();

      assert.ok(changes.length >= 2, 'a pause must be announced');
    });
  });

  it('is safe to start twice and stop when never started', async () => {
    const service = makeService({ nowPlaying: track() });
    service.start();
    service.start();
    service.stop();
    service.stop();
    // Reaching here without throwing is the assertion.
    assert.ok(true);
  });
});

describe('NFR-17 — the poll backs off while Spotify refuses it (2026-10-23)', () => {
  const REFUSAL = 'Error getting current track: The app has exceeded its rate limits.';

  function counting(responses: () => NowPlaying | null | Error, steps: readonly number[]) {
    let calls = 0;
    const mcp = {
      async getNowPlaying() {
        calls++;
        const r = responses();
        if (r instanceof Error) throw r;
        return r;
      },
    } as unknown as SpotifyMcpClient;
    const enrichmentService = { get: () => undefined, fetch: async () => enrichment() } as unknown as EnrichmentService;
    const service = new NowPlayingService(mcp, enrichmentService, OPEN_GATE, { rateLimitStepsMs: steps });
    return { service, calls: () => calls };
  }

  it('⭐ refused: one request per wait, not one per interval; the indicator says so', async () => {
    const s = counting(() => new McpToolError('getNowPlaying', REFUSAL), [10_000]);
    s.service.start();
    await settle(POLL_MS * 30);
    s.service.stop();
    assert.equal(s.calls(), 1, 'a 10 s wait allows no second request in 150 ms');
    const current = s.service.current as { error: string; detail: string };
    assert.match(current.error, /Spotify is limiting this app's requests\. Next try in 10 s\./);
    assert.equal(current.detail, REFUSAL);
  });

  it('positive control: an ordinary error still polls at the normal interval', async () => {
    const s = counting(() => new McpToolError('getNowPlaying', 'Not found'), [10_000]);
    s.service.start();
    await settle(POLL_MS * 30);
    s.service.stop();
    assert.ok(s.calls() > 5, `expected many polls, got ${s.calls()}`);
  });

  it('recovers: after the refusals stop, polling returns to the normal interval at once', async () => {
    let n = 0;
    const s = counting(() => (n++ < 2 ? new McpToolError('getNowPlaying', REFUSAL) : null), [20, 20]);
    s.service.start();
    await settle(POLL_MS * 40);
    s.service.stop();
    assert.ok(s.calls() > 8, `expected the normal cadence after recovery, got ${s.calls()} calls`);
    assert.deepEqual(s.service.current, { playing: false });
  });
});

describe('U12 Step 11 (LC-103; BR-104, 106): the poll while the gate is closed', () => {
  const REFUSAL = 'Error getting current track: The app has exceeded its rate limits.';
  const HOUR = 3_600_000;

  function realGate(initial: ConnectionLoad) {
    return new SpotifyGate({ load: () => initial, save: () => ({ ok: true }) }, { log: () => {} });
  }
  const state = (s: Partial<ConnectionState>): ConnectionLoad => ({
    source: 'file',
    state: { version: 1, manualPause: null, spotifyWait: null, ...s },
  });
  const wait = (untilMs: number) => ({
    until: new Date(untilMs).toISOString(), receivedAt: new Date(untilMs - HOUR).toISOString(),
    status: 429, reason: 'quota exceeded', source: 'direct' as const,
  });

  function counting(gate: PollGate, respond: () => NowPlaying | null | Error = () => null, steps: readonly number[] = [10_000]) {
    let calls = 0;
    const mcp = {
      async getNowPlaying() {
        calls++;
        const r = respond();
        if (r instanceof Error) throw r;
        return r;
      },
    } as unknown as SpotifyMcpClient;
    const enrichmentService = { get: () => undefined, fetch: async () => enrichment() } as unknown as EnrichmentService;
    const service = new NowPlayingService(mcp, enrichmentService, gate, { rateLimitStepsMs: steps });
    const ticks: Snapshot[] = [];
    service.on('tick', (t: Snapshot) => ticks.push(t));
    return { service, ticks, calls: () => calls };
  }

  for (const [name, load, mode] of [
    ['paused by hand', state({ manualPause: { since: new Date().toISOString() } }), 'paused'],
    ["Spotify's wait", state({ spotifyWait: wait(Date.now() + HOUR) }), 'waiting'],
    ['an unreadable state file', { source: 'unreadable', detail: 'truncated' }, 'unreadable'],
  ] as const) {
    it(`⭐ ${name}: many ticks at the base interval, zero connector calls, each a paused snapshot`, async () => {
      const s = counting(realGate(load as ConnectionLoad));
      s.service.start();
      await settle(POLL_MS * 30);
      s.service.stop();
      assert.equal(s.calls(), 0);
      assert.ok(s.ticks.length > 5, `the heartbeat continues: ${s.ticks.length} ticks`);
      for (const t of s.ticks) {
        assert.ok('paused' in t, JSON.stringify(t));
        assert.equal(t.paused.mode, mode);
      }
    });
  }

  it('⭐ trial (a past wait): one poll; its answer opens the gate, and polling continues', async () => {
    const gate = realGate(state({ spotifyWait: wait(Date.now() - 1000) }));
    assert.equal(gate.mode(), 'trial');
    const s = counting(gate);
    s.service.start();
    await settle(POLL_MS * 30);
    s.service.stop();
    assert.equal(gate.mode(), 'running');
    assert.deepEqual(s.ticks[0], { playing: false }, 'the trial tick polled; it was not a paused tick');
    assert.ok(s.calls() > 5);
  });

  it('trial whose poll is refused: one call, the trial is NOT answered (the gate stays shut for the read to decide)', async () => {
    let answered = 0;
    let mode: ConnectionMode = 'trial';
    const gate: PollGate = {
      mode: () => mode,
      view: () => ({ mode, since: null, until: null, reason: null, saved: true, stayPausedAfterWait: false }),
      trialAnswered: () => { answered++; },
      onModeChange: () => {},
    };
    const s = counting(gate, () => { mode = 'waiting'; return new McpToolError('getNowPlaying', REFUSAL); });
    s.service.start();
    await settle(POLL_MS * 30);
    s.service.stop();
    assert.equal(s.calls(), 1);
    assert.equal(answered, 0);
  });

  it('a pause between ticks shows at once (not after a 10 s backoff); Resume resets NFR-17 (BR-106.3)', async () => {
    const gate = realGate({ source: 'missing', state: { version: 1, manualPause: null, spotifyWait: null } });
    const s = counting(gate, () => new McpToolError('getNowPlaying', REFUSAL), [10_000, 20_000]);
    s.service.start();
    await settle(POLL_MS * 4);
    assert.equal(s.calls(), 1);
    assert.match((s.service.current as { error: string }).error, /Next try in 10 s/);

    gate.pause();
    await settle(POLL_MS * 4);
    assert.ok('paused' in s.service.current, 'the paused snapshot did not wait for the backoff timer');

    gate.resume();
    await settle(POLL_MS * 4);
    s.service.stop();
    assert.equal(s.calls(), 2, 'Resume polls once its interval has passed, not after the 10 s backoff');
    assert.match((s.service.current as unknown as { error: string }).error, /Next try in 10 s/, 'refusal count reset: not 20 s');
  });

  it("U7's quiesce composes: after pause()/resume() the first tick still asks the gate (BR-106.2)", async () => {
    const gate = realGate(state({ manualPause: { since: new Date().toISOString() } }));
    const s = counting(gate);
    await s.service.pause();
    s.service.resume();
    await settle(POLL_MS * 10);
    s.service.stop();
    assert.equal(s.calls(), 0);
    assert.ok(s.ticks.length > 0 && s.ticks.every((t) => 'paused' in t));
  });

  it('a denial at the door (the gate closed after the mode check) is a paused tick, not "could not reach"', async () => {
    const gate: PollGate = {
      mode: () => 'running',
      view: () => ({ mode: 'paused', since: new Date().toISOString(), until: null, reason: null, saved: true, stayPausedAfterWait: false }),
      trialAnswered: () => {},
      onModeChange: () => {},
    };
    const s = counting(gate, () => new SpotifyPausedError('paused', 'connector', 'poll', null));
    s.service.start();
    await settle(POLL_MS * 2);
    s.service.stop();
    assert.ok('paused' in s.service.current, JSON.stringify(s.service.current));
  });
});
