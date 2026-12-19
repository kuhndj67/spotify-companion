/**
 * U12 Step 11 (LC-103): toggling Pause/Resume cannot make the poll faster than its interval.
 *
 * Its own file because the interval must be read from the environment before config.ts loads, and must be well above
 * the platform's timer resolution: on Windows timers fire on a ~15 ms tick, so at the main suite's 5 ms interval a poll
 * scheduled at once and one scheduled a full interval later both land 15 ms apart and cannot be told apart (measured
 * 2026-12-18 with the mutant `#schedule(0)`).
 */

import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { SpotifyMcpClient } from '../src/mcp/spotifyMcpClient.js';
import type { EnrichmentService } from '../src/spotify/enrichment.js';

const POLL_MS = 60;
process.env.POLL_INTERVAL_MS = String(POLL_MS);
const { NowPlayingService } = await import('../src/nowPlayingService.js');
const { SpotifyGate } = await import('../src/spotify/SpotifyGate.js');

it('Resume never polls sooner than one base interval after the last request', async () => {
  const gate = new SpotifyGate(
    { load: () => ({ source: 'missing', state: { version: 1, manualPause: null, spotifyWait: null } }), save: () => ({ ok: true }) },
    { log: () => {} },
  );
  const times: number[] = [];
  const mcp = { getNowPlaying: async () => { times.push(performance.now()); return null; } } as unknown as SpotifyMcpClient;
  const service = new NowPlayingService(mcp, { get: () => undefined } as unknown as EnrichmentService, gate);
  // Toggle right after each tick has scheduled its successor (setImmediate runs after the tick's own chain): that is
  // when a mode change re-times the next tick.
  service.on('tick', () => setImmediate(() => { for (let i = 0; i < 5; i++) { gate.pause(); gate.resume(); } }));
  service.start();
  await new Promise((resolve) => setTimeout(resolve, POLL_MS * 6));
  service.stop();
  assert.ok(times.length >= 3, `${times.length} polls`);
  for (let i = 1; i < times.length; i++) {
    // 2 ms of slack for timer and clock rounding; the defect this catches polls ~15 ms apart.
    assert.ok(times[i]! - times[i - 1]! >= POLL_MS - 2, `polls ${(times[i]! - times[i - 1]!).toFixed(2)} ms apart`);
  }
});
