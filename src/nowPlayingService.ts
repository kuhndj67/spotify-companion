/**
 * Polls the MCP server, attaches enrichment, and publishes changes.
 *
 * The browser no longer polls (Q5 selected WebSocket push). One backend loop drives all
 * connected clients, so load against Spotify is a function of time, not of how many tabs
 * are open. Spotify's Development Mode rate limits make that distinction worth keeping.
 *
 * Enrichment is fetched off the critical path: the track appears immediately, and the
 * enrichment panel fills in a moment later when the three Web API calls return. Results are
 * cached per track, so a 3-second poll of an unchanged track costs no Web API calls at all.
 */

import type { ClosedMode, ConnectionMode, ConnectionView } from './spotify/connection.js';
import { SpotifyPausedError } from './spotify/SpotifyGate.js';
import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { CredentialsDirectoryError, McpToolError, SpotifyMcpClient } from './mcp/spotifyMcpClient.js';
import type { NowPlaying } from './mcp/parseNowPlaying.js';
import type { EnrichmentService, Enrichment } from './spotify/enrichment.js';
import { nextPoll, RATE_LIMIT_STEPS_MS, type BackoffState, type PollResult } from './pollBackoff.js';

/**
 * U12 (domain-entities.md *PauseView*): the gate is closed, so this tick asked Spotify nothing. Published instead of
 * a poll's answer (BR-106.1). Not an error, and not "nothing playing": the app was not looking.
 */
export interface PauseView extends ConnectionView {
  readonly mode: ClosedMode;
}

/**
 * U12 (LC-103): what the poll loop needs from the gate. The loop reads the mode on every tick (P-105: the clock, not a
 * timer, ends a wait), reports the trial's answer, and hears mode changes so a pause shows at once.
 */
export interface PollGate {
  mode(): ConnectionMode;
  view(): ConnectionView;
  trialAnswered(): void;
  onModeChange(listener: (from: ConnectionMode, to: ConnectionMode) => void): void;
}

export type Snapshot =
  | { playing: false }
  | ({ playing: true; enrichment: Enrichment | null } & NowPlaying)
  | { error: string; detail: string }
  | { paused: PauseView };

/** BR-58.2: the reason shown on the Spotify indicator is bounded; the full text stays in `detail` and the log. */
const MAX_REASON_CHARS = 200;

function clip(text: string): string {
  return text.length <= MAX_REASON_CHARS ? text : `${text.slice(0, MAX_REASON_CHARS - 1)}…`;
}

/** Fields that mean "something actually changed", ignoring progress ticks. */
function signature(snapshot: Snapshot): string {
  if ('error' in snapshot) return `error:${snapshot.detail}`;
  // U12: a change of mode, wait or saved-ness is a change the screen must repaint for.
  if ('paused' in snapshot) return `paused:${snapshot.paused.mode}|${snapshot.paused.until}|${snapshot.paused.saved}|${snapshot.paused.stayPausedAfterWait}`;
  if (!snapshot.playing) return 'idle';
  return [snapshot.trackId, snapshot.isPlaying, snapshot.device, snapshot.volume,
    snapshot.shuffle, snapshot.repeat, snapshot.enrichment ? 'enriched' : 'bare'].join('|');
}

export class NowPlayingService extends EventEmitter {
  #spotify: SpotifyMcpClient;
  #enrichment: EnrichmentService;
  #timer: NodeJS.Timeout | null = null;
  #running = false;
  /** NFR-17: consecutive rate-limit refusals, and the waits (injectable so tests need not wait 30 s). */
  #backoff: BackoffState = { refusals: 0 };
  readonly #steps: readonly number[];
  #current: Snapshot = { playing: false };
  #lastSignature = '';
  readonly #gate: PollGate;
  /** A tick is between its start and its next schedule: a mode change then needs no re-timing (the tick does it). */
  #busy = false;
  /** When the last tick that could reach Spotify started; null before the first. */
  #lastRequestAtMs: number | null = null;

  constructor(
    spotify: SpotifyMcpClient,
    enrichment: EnrichmentService,
    gate: PollGate,
    options: { rateLimitStepsMs?: readonly number[] } = {},
  ) {
    super();
    this.#steps = options.rateLimitStepsMs ?? RATE_LIMIT_STEPS_MS;
    this.#spotify = spotify;
    this.#enrichment = enrichment;
    this.#gate = gate;
    gate.onModeChange((_from, to) => this.#modeChanged(to));
  }

  get current(): Snapshot {
    return this.#current;
  }

  #publish(snapshot: Snapshot): void {
    this.#current = snapshot;

    const next = signature(snapshot);
    if (next !== this.#lastSignature) {
      this.#lastSignature = next;
      this.emit('change', snapshot);
    }

    // Always emit a tick so clients can resynchronise progress and detect liveness.
    this.emit('tick', snapshot);
  }

  /** U12 (BR-106.1): the gate is closed; this tick asked Spotify nothing. */
  #publishPaused(): void {
    const view = this.#gate.view();
    // The view's mode is read once more here; a gate that opened in between is shown on the next tick.
    if (view.mode === 'running') return;
    this.#publish({ paused: { ...view, mode: view.mode } });
  }

  /** `'paused'`: no request was made (a closed mode, or the door denied it); the loop keeps the base interval. */
  async #poll(): Promise<PollResult | 'paused'> {
    let snapshot: Snapshot;

    // U12 (BR-104, 106): only `running` and `trial` poll. Read per tick, so the end of a wait is noticed by the clock.
    const mode = this.#gate.mode();
    if (mode !== 'running' && mode !== 'trial') {
      this.#publishPaused();
      return 'paused';
    }

    try {
      this.#lastRequestAtMs = Date.now();
      const nowPlaying = await this.#spotify.getNowPlaying();
      // BR-104.2: the trial's one poll answered (a track or nothing playing): the wait is over.
      if (mode === 'trial') this.#gate.trialAnswered();

      if (!nowPlaying) {
        this.#publish({ playing: false });
        return { kind: 'ok' };
      }

      const cached = nowPlaying.trackId ? this.#enrichment.get(nowPlaying.trackId) ?? null : null;
      snapshot = { playing: true, enrichment: cached, ...nowPlaying };
    } catch (error) {
      // U12: the gate closed between the mode check and the door (a refusal elsewhere, a Pause). Nothing was sent:
      // that is a paused tick, not "could not reach the MCP server".
      if (error instanceof SpotifyPausedError) {
        this.#publishPaused();
        return 'paused';
      }
      // FR-71 (BR-58.2): Spotify ANSWERED and refused — the MCP server is fine. Say so, with Spotify's reason,
      // rather than "could not reach", which would send the user looking at the wrong component.
      if (error instanceof McpToolError) {
        const result: PollResult = { kind: 'error', text: error.toolText };
        // NFR-17: a RATE-LIMIT refusal backs off (pollBackoff.ts). Logged when the wait changes, not every poll.
        const next = nextPoll(this.#backoff, result, config.pollIntervalMs, this.#steps);
        if (next.backingOff) {
          console.error(
            `[now-playing] Spotify is limiting this app (refusal ${next.state.refusals}): next try in ` +
              `${Math.round(next.delayMs / 1000)} s. Spotify said: ${error.toolText}`,
          );
          this.#publish({
            error: `Spotify is limiting this app's requests. Next try in ${Math.round(next.delayMs / 1000)} s.`,
            detail: error.toolText,
          });
        } else {
          console.error('[now-playing] Spotify returned an error:', error.toolText);
          this.#publish({ error: `Spotify returned an error: ${clip(error.toolText)}`, detail: error.toolText });
        }
        return result;
      }
      // U9 (P-68): the connector was deliberately NOT started -- the credentials mount cannot take a token refresh.
      // The message names the fix; "could not reach" would send the user looking at the connector.
      if (error instanceof CredentialsDirectoryError) {
        this.#publish({ error: clip(error.message), detail: error.message });
        return { kind: 'error', text: error.message };
      }
      const detail = error instanceof Error ? error.message : String(error);
      console.error('[now-playing] MCP call failed:', detail);
      this.#publish({ error: 'Could not reach the Spotify MCP server.', detail });
      return { kind: 'error', text: detail };
    }

    this.#publish(snapshot);

    // Fetch enrichment for a track we haven't seen, then republish with it attached. NOT awaited: the poll's
    // cadence must not wait on three Web API calls (with self-scheduled polls it would; `setInterval` never did).
    if (snapshot.playing && snapshot.trackId && !snapshot.enrichment) void this.#enrich(snapshot.trackId);
    return { kind: 'ok' };
  }

  async #enrich(trackId: string): Promise<void> {
    try {
      const enrichment = await this.#enrichment.fetch(trackId);
      const current = this.#current;
      // Guard against the track having changed while the lookup was in flight.
      if ('playing' in current && current.playing && current.trackId === trackId) {
        this.#publish({ ...current, enrichment });
      }
    } catch (error) {
      console.error('[enrichment] lookup failed:', error);
    }
  }

  /**
   * Polls now, then schedules each next poll from the last one's result (NFR-17, `pollBackoff.ts`): the normal
   * interval measured START to START, as `setInterval` kept it (the recording classifier depends on the gaps), or
   * the backoff wait while Spotify is refusing. One poll at a time.
   */
  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#loop();
  }

  stop(): void {
    this.#running = false;
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }

  #loop(): void {
    const startedAt = Date.now();
    this.#busy = true;
    const poll = this.#poll().then((result) => {
      // BR-106.1: a paused tick keeps the base interval and leaves NFR-17's state as it was.
      if (result === 'paused') return config.pollIntervalMs;
      const wasBackingOff = this.#backoff.refusals > 0;
      const next = nextPoll(this.#backoff, result, config.pollIntervalMs, this.#steps);
      if (wasBackingOff && !next.backingOff) {
        console.log(`[now-playing] Spotify is answering again after ${this.#backoff.refusals} refused poll(s).`);
      }
      this.#backoff = next.state;
      return next.delayMs;
    });
    this.#track(poll.then(() => undefined));
    void poll.then((delayMs) => {
      this.#busy = false;
      if (!this.#running) return;
      this.#schedule(Math.max(0, delayMs - (Date.now() - startedAt)));
    });
  }

  #schedule(delayMs: number): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#loop(), delayMs);
    this.#timer.unref();
  }

  /**
   * U12. To `running` (Resume, or the trial answered): NFR-17's backoff is reset (BR-106.3). Between ticks, the next
   * tick is re-timed to one base interval after the last tick that could reach Spotify (at once if that has passed):
   * a pause shows, and a Resume polls, without waiting out a backoff of up to 10 min, and toggling the button cannot
   * make the app poll faster than its interval. During a tick nothing is re-timed: the tick schedules itself.
   */
  #modeChanged(to: ConnectionMode): void {
    if (to === 'running') this.#backoff = { refusals: 0 };
    if (!this.#running || this.#busy) return;
    const since = this.#lastRequestAtMs === null ? Infinity : Date.now() - this.#lastRequestAtMs;
    this.#schedule(Math.max(0, config.pollIntervalMs - since));
  }

  /**
   * U7 (P-49): stop polling AND wait for any poll already in flight, so nothing is inside an MCP call while the
   * credentials file is replaced. `stop()` alone only prevents the NEXT poll.
   */
  async pause(): Promise<void> {
    this.stop();
    await Promise.allSettled([...this.#inFlight]);
  }

  /** Resume after `pause()`. Polls immediately, so the new credentials are tried at once. */
  resume(): void {
    this.start();
  }

  readonly #inFlight = new Set<Promise<void>>();

  #track(poll: Promise<void>): void {
    this.#inFlight.add(poll);
    void poll.finally(() => this.#inFlight.delete(poll));
  }
}
