/**
 * The one gate in front of every request to Spotify (U12, LC-98; BR-100…104, BR-111; P-102, P-104, P-106, P-107).
 * 🔌 IMPURE: it holds the state, saves it, reads the clock it is given, and logs.
 *
 * The three doors (the connector call, the Web API client, the player client) call `admit(door, purpose)`
 * **immediately before** they send (P-103). The decision itself is `connection.ts`'s, pure; this class only holds the
 * state it decides from and applies the transitions, saving first.
 *
 * ## ⚠️ Save, then act, with one asymmetry (P-107, BR-102.3)
 *
 * Closing is the safe direction: *Pause* and a refusal's wait take effect even when the file cannot be written (the
 * view says *"Not saved: a restart would resume"*). *Resume* opens the gate, so it takes effect **only** after the file
 * is written; otherwise it answers with the reason and the gate stays closed.
 */

import { DENIAL_LOG_INTERVAL_MS, DENIAL_MESSAGES, DOORS, admit as decide, connectionMode, connectionView,
  parseRetryAfter, readRefusalReason, transition, waitFrom,
  type ClosedMode, type ConnectionEvent, type ConnectionMode, type ConnectionState, type ConnectionView, type Door,
  type LoadedState, type Purpose } from './connection.js';
import type { ConnectionLoad } from './ConnectionStateStore.js';
import type { AtomicWriteOutcome } from '../configuration/atomicWrite.js';

/**
 * A request the gate did not let leave (P-104). **Caught by class**, never by message: it is not a `SpotifyApiError`
 * or an `McpToolError`, and its message is a fixed sentence per mode, so no code that reads Spotify's failures from
 * text (`isRateLimited` matches "rate limit" or "429" anywhere) can mistake it for Spotify's answer. Spotify's reason
 * travels in `spotifyReason`, never in the message (PBT-108).
 */
export class SpotifyPausedError extends Error {
  override readonly name = 'SpotifyPausedError';
  constructor(
    readonly mode: ClosedMode,
    readonly door: Door,
    readonly purpose: Purpose,
    readonly spotifyReason: string | null,
  ) {
    super(DENIAL_MESSAGES[mode]);
  }
}

/** What BR-103.3's one read of `GET /me/player/currently-playing` came back with. */
export type ReasonReadResult =
  | { readonly status: number; readonly retryAfter: string | null; readonly body: string }
  | { readonly error: string };

/** What a door holds of the gate (P-102): ask before sending, report a refusal. Nothing else about the connection. */
export interface DoorGate {
  admit(door: Door, purpose: Purpose): void;
  reportRefusal(response: { readonly status: number; readonly retryAfter: string | null; readonly body: string | null }): void;
}

/** Door 1 also reports the connector's text refusal, which has no status and no `Retry-After` (BR-103.3). */
export interface ConnectorGate extends DoorGate {
  reportTextRefusal(): Promise<void>;
}

export interface GateStore {
  load(): ConnectionLoad;
  save(state: ConnectionState): AtomicWriteOutcome;
}

export interface GateOptions {
  readonly now?: () => number;
  readonly log?: (line: string) => void;
}

export type ResumeResult =
  | { readonly ok: true; readonly view: ConnectionView }
  | { readonly ok: false; readonly reason: string; readonly view: ConnectionView };

interface DenialCount { pending: number; total: number; lastLogMs: number }

export class SpotifyGate implements ConnectorGate {
  readonly #store: GateStore;
  readonly #now: () => number;
  readonly #log: (line: string) => void;
  #state: LoadedState;
  #saved = true;
  #unreadableDetail: string | null;
  #lastMode: ConnectionMode;
  #read: Promise<void> | null = null;
  #reader: (() => Promise<ReasonReadResult>) | null = null;
  readonly #denials = new Map<Door, DenialCount>();
  readonly #listeners: ((from: ConnectionMode, to: ConnectionMode) => void)[] = [];

  /** Reads the saved state at once: construct it **before** anything can send (P-108, BR-105.2). */
  constructor(store: GateStore, options: GateOptions = {}) {
    this.#store = store;
    this.#now = options.now ?? Date.now;
    this.#log = options.log ?? ((line) => console.log(line));
    const load = store.load();
    this.#state = load.source === 'unreadable' ? 'unreadable' : load.state;
    this.#unreadableDetail = load.source === 'unreadable' ? load.detail : null;
    for (const door of DOORS) this.#denials.set(door, { pending: 0, total: 0, lastLogMs: -Infinity });
    this.#lastMode = this.#modeNow();
    if (this.#lastMode !== 'running') {
      this.#log(`[spotify-gate] starting ${this.#lastMode}${this.#unreadableDetail ? ` (the pause file could not be read: ${this.#unreadableDetail})` : ''}`);
    }
  }

  /** The request goes, or `SpotifyPausedError` is thrown and nothing is sent. Call it immediately before sending. */
  admit(door: Door, purpose: Purpose): void {
    const mode = this.mode();
    const decision = decide(mode, door, purpose);
    if (decision.admit) return;
    this.#countDenial(door, purpose, mode);
    const reason = this.#state === 'unreadable' ? null : this.#state.spotifyWait?.reason ?? null;
    throw new SpotifyPausedError(mode as ClosedMode, door, purpose, reason);
  }

  mode(): ConnectionMode {
    const mode = this.#modeNow();
    if (mode !== this.#lastMode) this.#changed(this.#lastMode, mode, 'time');
    return mode;
  }

  view(): ConnectionView {
    this.mode();
    return connectionView(this.#state, this.#now(), false, this.#saved);
  }

  /** Why the file could not be read at startup, until *Resume* rewrites it. */
  get unreadableDetail(): string | null {
    return this.#unreadableDetail;
  }

  /** Denied requests per door since startup (BR-111), for Diagnostics and the live acceptance. */
  deniedCounts(): Readonly<Record<Door, number>> {
    return Object.fromEntries(DOORS.map((d) => [d, this.#denials.get(d)!.total])) as Record<Door, number>;
  }

  onModeChange(listener: (from: ConnectionMode, to: ConnectionMode) => void): void {
    this.#listeners.push(listener);
  }

  /** Closes the gate even when the file cannot be written (the safe direction); `saved` says which. */
  pause(): { readonly saved: boolean; readonly view: ConnectionView } {
    this.#apply({ kind: 'pause', atMs: this.#now() }, 'pause', false);
    return { saved: this.#saved, view: this.view() };
  }

  /** Opens the gate only after the file is written (BR-102.3). */
  resume(): ResumeResult {
    const outcome = this.#apply({ kind: 'resume' }, 'resume', true);
    if (!outcome.ok) return { ok: false, reason: outcome.reason, view: this.view() };
    this.#unreadableDetail = null;
    return { ok: true, view: this.view() };
  }

  /**
   * A door's own refusal with a status (door 2 or 3, BR-103.2). A `429` carrying a readable `Retry-After` starts the
   * wait at once with no extra request; anything else changes nothing (NFR-17 still applies to the poll).
   */
  reportRefusal(response: { readonly status: number; readonly retryAfter: string | null; readonly body: string | null }): void {
    if (response.status !== 429) return;
    const seconds = parseRetryAfter(response.retryAfter);
    if (seconds === null) return;
    const reason = response.body === null ? null : readRefusalReason(response.body);
    this.#apply({ kind: 'refusal', wait: waitFrom(this.#now(), seconds, response.status, reason, 'direct') }, 'refusal', false);
  }

  /** Who performs BR-103.3's read; set at wiring, through door 2 with purpose `read-reason`. */
  setReasonReader(reader: () => Promise<ReasonReadResult>): void {
    this.#reader = reader;
  }

  /**
   * The connector's text refusal (door 1, no status, no `Retry-After`): **one** read of Spotify's wait, single flight
   * (P-106). None while a read is in flight (the same promise is returned), none while a wait is in force or the gate
   * is closed for another reason.
   */
  reportTextRefusal(): Promise<void> {
    if (this.#read !== null) return this.#read;
    const mode = this.mode();
    if ((mode !== 'running' && mode !== 'trial') || this.#reader === null) return Promise.resolve();
    const reader = this.#reader;
    this.#read = (async () => {
      let result: ReasonReadResult;
      try {
        result = await reader();
      } catch (error) {
        result = { error: error instanceof Error ? error.message : String(error) };
      }
      if ('error' in result) {
        this.#log(`[spotify-gate] the reason read failed (${result.error}); no wait, the poll's backoff applies`);
        return;
      }
      const seconds = result.status === 429 ? parseRetryAfter(result.retryAfter) : null;
      if (seconds === null) {
        this.#log(`[spotify-gate] the reason read answered ${result.status}${result.status === 429 ? ' without a usable Retry-After' : ''}; no wait`);
        return;
      }
      const wait = waitFrom(this.#now(), seconds, result.status, readRefusalReason(result.body), 'read');
      this.#apply({ kind: 'refusal', wait }, 'refusal', false);
    })().finally(() => {
      this.#read = null;
    });
    return this.#read;
  }

  /** The trial's poll answered (a track or nothing playing): the wait is cleared (BR-104.2). */
  trialAnswered(): void {
    this.#apply({ kind: 'trial-answered', atMs: this.#now() }, 'trial answered', false);
  }

  #modeNow(): ConnectionMode {
    return connectionMode(this.#state, this.#now(), false);
  }

  /**
   * Save the next state, then hold it. `requireSaved`: only *Resume*, which opens the gate, waits for the write; every
   * other event takes effect in memory whatever the outcome and records whether it was saved.
   */
  #apply(event: ConnectionEvent, cause: string, requireSaved: boolean): AtomicWriteOutcome {
    this.mode(); // a change by time alone (waiting → trial) is logged as such, before this event's own change
    const next = transition(this.#state, event);
    if (next === this.#state && this.#saved) return { ok: true };
    const outcome = next === 'unreadable' ? { ok: true as const } : this.#store.save(next);
    if (!outcome.ok) this.#log(`[spotify-gate] could not save the connection state (${cause}): ${outcome.reason}`);
    if (requireSaved && !outcome.ok) return outcome;
    this.#state = next;
    this.#saved = outcome.ok;
    const after = this.#modeNow();
    if (after !== this.#lastMode) this.#changed(this.#lastMode, after, cause);
    return outcome;
  }

  #changed(from: ConnectionMode, to: ConnectionMode, cause: string): void {
    this.#lastMode = to;
    const wait = this.#state === 'unreadable' ? null : this.#state.spotifyWait;
    const until = (to === 'waiting' || to === 'paused') && wait ? `, until ${wait.until}${wait.reason ? ` (${wait.reason})` : ''}` : '';
    this.#log(`[spotify-gate] ${from} → ${to} (${cause}${until})${this.#saved ? '' : ' NOT SAVED'}`);
    for (const listener of this.#listeners) {
      try {
        listener(from, to);
      } catch (error) {
        this.#log(`[spotify-gate] a mode-change listener failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  #countDenial(door: Door, purpose: Purpose, mode: ConnectionMode): void {
    const count = this.#denials.get(door)!;
    count.pending += 1;
    count.total += 1;
    const now = this.#now();
    if (now - count.lastLogMs >= DENIAL_LOG_INTERVAL_MS) {
      this.#log(`[spotify-gate] denied ${count.pending} request(s) at ${door} (${mode}; latest: ${purpose}); ${count.total} since start`);
      count.pending = 0;
      count.lastLogMs = now;
    }
  }
}
