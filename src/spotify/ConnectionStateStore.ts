/**
 * The Spotify connection's saved state: `state/spotify-connection.json` (U12, LC-99; BR-105; P-107, P-108). 🔌 IMPURE.
 *
 * Holds the two facts the gate decides from: the owner's manual pause and Spotify's own wait. It lives beside the
 * automation latch in `state/`, never in `data/` (a restored backup would bring back an old pause) or `config/` (the
 * owner's rules, which this app must not be able to write).
 *
 * ## ⚠️ Fails closed, and says so (BR-105.3)
 *
 * A missing file is a fresh install: `running`. A file that exists and cannot be read (truncated, invalid JSON, a
 * field of the wrong kind) is **not** `running`: it is `unreadable`, a closed mode, with the cause, until *Resume*
 * writes a fresh file. A pause file that silently read as "not paused" would send requests the owner had stopped.
 */

import { existsSync, readFileSync } from 'node:fs';

import { writeFileAtomic, type AtomicWriteOutcome } from '../configuration/atomicWrite.js';
import { REASON_MAX_CHARS, RUNNING_STATE, type ConnectionState, type SpotifyWait } from './connection.js';

export const CONNECTION_STATE_FILE = 'spotify-connection.json';

export type ConnectionLoad =
  | { readonly source: 'file' | 'missing'; readonly state: ConnectionState }
  | { readonly source: 'unreadable'; readonly detail: string };

export class ConnectionStateStore {
  readonly #path: string;
  readonly #write: (path: string, content: string) => AtomicWriteOutcome;

  /** `write` is injectable so P-107's failing-writer branches can be tested; production uses `writeFileAtomic`. */
  constructor(path: string, write: (path: string, content: string) => AtomicWriteOutcome = writeFileAtomic) {
    this.#path = path;
    this.#write = write;
  }

  get path(): string {
    return this.#path;
  }

  /** Never throws: a store that threw at startup would take recording down with it. */
  load(): ConnectionLoad {
    if (!existsSync(this.#path)) return { source: 'missing', state: RUNNING_STATE };
    let raw: string;
    try {
      raw = readFileSync(this.#path, 'utf8');
    } catch (error) {
      return { source: 'unreadable', detail: describe(error) };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      return { source: 'unreadable', detail: `invalid JSON: ${describe(error)}` };
    }
    const state = validateConnectionState(parsed);
    return state === null
      ? { source: 'unreadable', detail: 'the file does not have the expected shape' }
      : { source: 'file', state };
  }

  /** Write-temp-then-rename (BR-34.2). Returns an outcome, never throws: the gate applies P-107's asymmetry. */
  save(state: ConnectionState): AtomicWriteOutcome {
    try {
      return this.#write(this.#path, `${JSON.stringify(state, null, 2)}\n`);
    } catch (error) {
      return { ok: false, reason: describe(error) };
    }
  }
}

/**
 * The shape, checked field by field; `null` on anything unexpected. Unknown extra fields are ignored (a later version
 * may add one); a known field of the wrong kind is never defaulted, because a default is how a corrupt file becomes
 * "not paused".
 */
export function validateConnectionState(value: unknown): ConnectionState | null {
  if (!isObject(value) || value['version'] !== 1) return null;
  const pause = value['manualPause'];
  let manualPause: ConnectionState['manualPause'] = null;
  if (pause !== null) {
    if (!isObject(pause) || !isIsoDate(pause['since'])) return null;
    manualPause = { since: pause['since'] };
  }
  const waitRaw = value['spotifyWait'];
  let spotifyWait: SpotifyWait | null = null;
  if (waitRaw !== null) {
    if (!isObject(waitRaw)) return null;
    const { until, receivedAt, status, reason, source } = waitRaw;
    if (!isIsoDate(until) || !isIsoDate(receivedAt)) return null;
    if (typeof status !== 'number' || !Number.isInteger(status)) return null;
    if (reason !== null && (typeof reason !== 'string' || Array.from(reason).length > REASON_MAX_CHARS)) return null;
    if (source !== 'direct' && source !== 'read') return null;
    spotifyWait = { until, receivedAt, status, reason, source };
  }
  return { version: 1, manualPause, spotifyWait };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An ISO-8601 UTC timestamp as `toISOString` writes it, and a real date. */
function isIsoDate(value: unknown): value is string {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)
    && !Number.isNaN(Date.parse(value));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
