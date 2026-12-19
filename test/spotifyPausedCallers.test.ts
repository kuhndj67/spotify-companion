/**
 * U12 Step 12 (LC-107; BR-100.4, 109, 110.3): **a denial is not an answer**. Every caller of a Spotify door treats a
 * `SpotifyPausedError` as *not attempted*. Each test states what the caller must NOT write, and where a Spotify failure
 * would write something, shows the failure doing it (the control that makes the denial's silence mean something).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SpotifyPausedError } from '../src/spotify/SpotifyGate.js';
import { EnrichmentService } from '../src/spotify/enrichment.js';
import { LikedSetCache } from '../src/spotify/LikedSetCache.js';
import { RecentlyPlayedBackfill } from '../src/history/RecentlyPlayedBackfill.js';
import { SqliteHistoryRepository } from '../src/history/SqliteHistoryRepository.js';
import { PlaybackContextCache } from '../src/playback/playbackContext.js';
import { LabelBackfillJob } from '../src/musicbrainz/LabelBackfillJob.js';
import { LabelCache } from '../src/musicbrainz/LabelCache.js';
import { LabelEnrichmentService } from '../src/musicbrainz/LabelEnrichmentService.js';
import { MusicBrainzClient } from '../src/musicbrainz/MusicBrainzClient.js';
import { RequestQueue } from '../src/musicbrainz/RequestQueue.js';
import { skipRequestOutcome } from '../src/playback/upstreamMetrics.js';
import { CatchUpOnResume } from '../src/history/CatchUpOnResume.js';
import { connectionDiagnosticStep, runDiagnostics } from '../src/diagnostics.js';
import type { SpotifyWebApiClient } from '../src/spotify/webApiClient.js';
import type { SpotifyMcpClient } from '../src/mcp/spotifyMcpClient.js';
import type { ConnectionMode, ConnectionView } from '../src/spotify/connection.js';
import type { NewPlayRecord } from '../src/history/types.js';

const denied = () => new SpotifyPausedError('paused', 'web-api', 'enrichment', null);

/** A Web API client whose every request is answered by `respond` (throw to deny or fail); counts the calls. */
function api(respond: (path: string, call: number) => unknown) {
  let calls = 0;
  const client = {
    get: async (path: string) => {
      calls += 1;
      const r = respond(path, calls);
      if (r instanceof Error) throw r;
      return r;
    },
    getAccessToken: async () => {
      throw denied();
    },
  } as unknown as SpotifyWebApiClient;
  return { client, calls: () => calls };
}

const PAUSED_VIEW: ConnectionView = {
  mode: 'paused', since: '2026-12-18T14:02:00.000Z', until: null, reason: null, saved: true, stayPausedAfterWait: false,
};

describe('enrichment: a denial caches nothing', () => {
  it('the next fetch asks again; nothing is remembered as known', async () => {
    const a = api(() => denied());
    const service = new EnrichmentService(a.client);
    const first = await service.fetch('t1');
    assert.equal(first.isrc, null);
    assert.equal(service.get('t1'), undefined, 'not cached');
    await service.fetch('t1');
    assert.equal(a.calls(), 2, 'asked again: the denial was not remembered');
  });
});

describe('liked set: a denial keeps the last value, its availability and its asOf', () => {
  it('an empty set that loaded stays available; a FAILURE would mark it unavailable (control)', async () => {
    let mode: 'ok' | 'deny' | 'fail' = 'ok';
    let now = 1_000;
    const a = api(() => (mode === 'ok' ? { items: [], next: null } : mode === 'deny' ? denied() : new Error('500')));
    const cache = new LikedSetCache({ api: a.client, now: () => now });
    await cache.refresh();
    assert.equal(cache.available, true);
    assert.equal(cache.loadedAt, 1_000);

    now = 2_000;
    mode = 'deny';
    await cache.refresh();
    assert.equal(cache.available, true, 'a denial asked nothing, so it changed nothing');
    assert.equal(cache.loadedAt, 1_000);

    mode = 'fail';
    await cache.refresh();
    assert.equal(cache.available, false, 'control: a real failure on an empty set does mark it unavailable');
  });

  it('a denied grace-window check settles unknown (null), never false', async () => {
    let deny = false;
    let fire: (() => void) | null = null;
    const a = api(() => (deny ? denied() : { items: [{ added_at: '2026-01-01T00:00:00Z', track: { id: 'other' } }], next: null }));
    const cache = new LikedSetCache({ api: a.client, schedule: (fn) => { fire = fn; return { cancel: () => {} }; } });
    await cache.refresh();
    const result = cache.captureAtClose(1, 't1', '2026-12-18T10:00:00.000Z', false);
    deny = true;
    fire!();
    assert.deepEqual(await result, { likedAtEnd: null, likedAddedAt: null });
  });
});

function play(over: Partial<NewPlayRecord> = {}): NewPlayRecord {
  return {
    trackId: 'track-1',
    isrc: null,
    title: 'A Song',
    artistName: 'An Artist',
    artistId: 'artist-1',
    albumName: 'An Album',
    releaseDate: '2022-03-14',
    ageYears: 4,
    following: true,
    startedAt: '2026-08-31T10:00:00.000Z',
    endedAt: '2026-08-31T10:03:00.000Z',
    outcome: 'completed',
    closeReason: 'track-change',
    provenance: 'live',
    skipSource: null,
    contextType: 'playlist',
    contextUri: null,
    explicit: null,
    albumType: null,
    successorLagMs: null,
    classifierVersion: 1,
    evidence: {
      listenedMs: 180_000,
      durationMs: 180_000,
      completionRatio: 1,
      maxProgressMs: 180_000,
      maxObservationGapMs: 3_000,
      observationCount: 60,
      sawPause: false,
      rewound: false,
      endedWithIdle: false,
    },
    ...over,
  };
}

describe('catch-up: a denial does not run it and is not an error', () => {
  it('notAttempted, no error, nothing inserted', async () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const a = api(() => denied());
    const report = await new RecentlyPlayedBackfill(a.client, repo).run();
    assert.equal(report.notAttempted, true);
    assert.equal(report.error, null);
    assert.equal(report.inserted, 0);
    assert.equal(repo.coverage().totalPlays, 0);
    repo.close();
  });

  it('control: a failure is an error, not "not attempted"', async () => {
    const repo = new SqliteHistoryRepository(':memory:');
    const report = await new RecentlyPlayedBackfill(api(() => new Error('500')).client, repo).run();
    assert.equal(report.notAttempted, false);
    assert.match(report.error ?? '', /500/);
    repo.close();
  });
});

describe('label sweep: a denied ISRC lookup is not an error, stops the Spotify part, and MusicBrainz carries on', () => {
  function stack() {
    const repository = new SqliteHistoryRepository(':memory:');
    let clock = 0;
    const queue = new RequestQueue({ minIntervalMs: 0, now: () => clock, sleep: async (ms) => { clock += ms; } });
    const client = new MusicBrainzClient({
      queue, userAgent: 'Test/0.1 ( test@example.invalid )', baseUrl: 'https://stub.invalid/ws/2',
      fetchImpl: (async () => new Response(JSON.stringify({ recordings: [], releases: [] }), { status: 200 })) as typeof fetch,
      sleep: async () => undefined,
    });
    const cache = new LabelCache({ repository });
    const enrichment = new LabelEnrichmentService({ client, cache, now: () => '2026-08-31T00:00:00.000Z' });
    return { repository, cache, enrichment };
  }

  it('three tracks needing an ISRC: one denied call, zero errors', async () => {
    const { repository, cache, enrichment } = stack();
    for (const id of ['a', 'b', 'c']) repository.recordPlay(play({ trackId: id }), []);
    const a = api(() => denied());
    const report = await new LabelBackfillJob({ repository, cache, enrichment, api: a.client }).runOnce();
    assert.equal(a.calls(), 1, 'stopped at the first denial');
    assert.equal(report.errors, 0, 'a denial is not counted as an error');
    assert.equal(report.isrcsRecovered, 0);
    repository.close();
  });

  it('control: failed lookups are counted as errors, one per track', async () => {
    const { repository, cache, enrichment } = stack();
    for (const id of ['a', 'b', 'c']) repository.recordPlay(play({ trackId: id }), []);
    const a = api(() => new Error('500'));
    const report = await new LabelBackfillJob({ repository, cache, enrichment, api: a.client }).runOnce();
    assert.equal(a.calls(), 3);
    assert.ok(report.errors >= 3);
    repository.close();
  });
});

describe('playback context: a denial is no request, no error, and not a fetched value', () => {
  it('onRequest is not called; the context stays unknown; the next ensure asks again', async () => {
    const outcomes: string[] = [];
    let deny = true;
    let calls = 0;
    const cache = new PlaybackContextCache(
      { get: async <T,>() => { calls++; if (deny) throw new SpotifyPausedError('waiting', 'web-api', 'context', null); return { context: { type: 'playlist', uri: 'u' } } as T; } },
      (o) => outcomes.push(o),
    );
    await cache.ensure('t1');
    assert.deepEqual(outcomes, [], 'nothing was sent, so nothing is counted');
    assert.deepEqual(cache.get('t1'), { contextType: null, contextUri: null });
    deny = false;
    await cache.ensure('t1');
    assert.equal(calls, 2, 'not marked fetched by the denial');
    assert.deepEqual(outcomes, ['ok']);
  });

  it("control: a failure IS counted as an 'error' request", async () => {
    const outcomes: string[] = [];
    const cache = new PlaybackContextCache({ get: async () => { throw new Error('500'); } }, (o) => outcomes.push(o));
    await cache.ensure('t1');
    assert.deepEqual(outcomes, ['error']);
  });
});

describe('skip: a refusal `spotify-paused` is no request for M1/M2', () => {
  it('null for a denial; the other outcomes unchanged', () => {
    assert.equal(skipRequestOutcome({ kind: 'refused', reason: 'spotify-paused' }), null);
    assert.equal(skipRequestOutcome({ kind: 'refused', reason: 'upstream-rate-limited' }), 'rate-limited');
    assert.equal(skipRequestOutcome({ kind: 'failed' }), 'error');
    assert.equal(skipRequestOutcome({ kind: 'fired' }), 'ok');
  });
});

describe('catch-up once per transition to running (BR-109)', () => {
  function harness() {
    const listeners: ((from: ConnectionMode, to: ConnectionMode) => void)[] = [];
    let runs = 0;
    const catchUp = new CatchUpOnResume({ onModeChange: (l) => listeners.push(l) }, () => { runs++; });
    const change = (from: ConnectionMode, to: ConnectionMode) => listeners.forEach((l) => l(from, to));
    return { catchUp, change, runs: () => runs };
  }
  const ANSWER = { playing: false };
  const ERROR = { error: 'x', detail: 'x' };
  const PAUSED = { paused: PAUSED_VIEW };

  it('⭐ resume, answer → one; two transitions with answers → two; ticks after the first answer → none', () => {
    const h = harness();
    h.change('paused', 'running');
    h.catchUp.tick(ANSWER);
    h.catchUp.tick(ANSWER);
    assert.equal(h.runs(), 1);
    h.change('running', 'paused');
    h.change('paused', 'running');
    h.catchUp.tick(ANSWER);
    assert.equal(h.runs(), 2);
  });

  it('not on a failed try: an error tick leaves it armed; it runs at the first answer', () => {
    const h = harness();
    h.change('trial', 'running');
    h.catchUp.tick(ERROR);
    h.catchUp.tick(PAUSED);
    assert.equal(h.runs(), 0);
    h.catchUp.tick({ playing: true, trackId: 'x' });
    assert.equal(h.runs(), 1);
  });

  it('closed again before an answer: disarmed; no transition, no catch-up; startup in running arms nothing', () => {
    const h = harness();
    h.catchUp.tick(ANSWER);
    assert.equal(h.runs(), 0, 'no transition at all');
    h.change('paused', 'running');
    h.change('running', 'waiting');
    h.catchUp.tick(ANSWER);
    assert.equal(h.runs(), 0);
  });
});

describe('Diagnostics in a closed mode (BR-110.3)', () => {
  it('every step that would reach Spotify is skip "Not checked", nothing fails for it, and getNowPlaying is not a poll', async () => {
    const purposes: string[] = [];
    const mcp = {
      listToolNames: async () => ['getNowPlaying'],
      getNowPlaying: async (purpose: string) => { purposes.push(purpose); throw new SpotifyPausedError('paused', 'connector', 'diagnostics', null); },
    } as unknown as SpotifyMcpClient;
    const a = api(() => denied());
    const report = await runDiagnostics(mcp, a.client, new EnrichmentService(a.client),
      undefined, undefined, undefined, undefined, undefined, undefined, { view: PAUSED_VIEW, nowMs: Date.parse('2026-12-18T15:00:00Z') });
    const byName = new Map(report.steps.map((s) => [s.name, s]));

    for (const name of ['Spotify auth (token refresh)', 'Web API query (GET /me)', 'MCP getNowPlaying', 'Followed artists (GET /me/following)']) {
      assert.equal(byName.get(name)?.status, 'skip', name);
      assert.equal(byName.get(name)?.detail, 'Not checked: the Spotify connection is paused', name);
    }
    for (const name of ['Track lookup (GET /tracks/{id})', 'Follow status for current artist', 'Full enrichment chain']) {
      assert.equal(byName.get(name)?.status, 'skip', `${name}: its prerequisite was not checked`);
    }
    assert.deepEqual(purposes, ['diagnostics']);
    const connection = byName.get('Spotify connection');
    assert.equal(connection?.status, 'warn');
    assert.match(connection!.detail, /Paused by you since 14:02 UTC/);
    const names = report.steps.map((s) => s.name);
    assert.ok(names.indexOf('Spotify connection') < names.indexOf('Spotify auth (token refresh)'), 'explains the skips below it');
  });

  it('running: the connection step is ok', () => {
    const step = connectionDiagnosticStep({ view: { ...PAUSED_VIEW, mode: 'running', since: null }, nowMs: 0 });
    assert.equal(step.status, 'ok');
    assert.equal(step.detail, 'Running: the app talks to Spotify.');
  });
});
