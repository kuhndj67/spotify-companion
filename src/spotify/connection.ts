/**
 * The Spotify connection's decisions (U12, LC-97; BR-101, BR-103.4–103.6, BR-110; P-102, P-105, P-110, P-111). ⚙️ PURE.
 *
 * ## Why this module exists
 *
 * Spotify locks the app out (`429`, reason `QUOTA_EXCEEDED`, `Retry-After` of 1.5 h and 1.6 h measured). U12 puts one
 * gate in front of the three network doors that reach Spotify; this module is the gate's whole judgement. Whether a
 * request may leave is a function of the saved state, the clock and whether the trial's try was answered, and nothing
 * else: no door reads a file, a clock or a flag of its own (P-102).
 *
 * ## ⚠️ The clock is a parameter, never read (P-105)
 *
 * Measured on Node 22.17: `setTimeout(fn, 2**31)` fires after 2 ms. A timer set to Spotify's `Retry-After` would end a
 * long wait at once. So the end of a wait is computed from `nowMs` whenever it is needed, and a `Date.now()` here would
 * make PBT-101 and PBT-104 test a different clock from the one the gate uses.
 */

// ─── Constants (P-111: fixed values are code, not configuration) ─────────────────────────────────────────────────

/** Spotify's reason is clipped to this many characters: it is shown on screen and written to the log (BR-103.5). */
export const REASON_MAX_CHARS = 200;

/**
 * The longest `Retry-After` taken at face value: ten years. ⚠️ Not a policy limit: any wait is honoured however long
 * (BR-103.4), and the owner can override it. It exists because a larger number would put `until` past the last date
 * JavaScript can represent (year 275760), and an invalid date must never decide whether the gate is open.
 */
export const MAX_RETRY_AFTER_S = 10 * 365 * 24 * 3600;

/** Denied requests are logged at most once per door per this interval, as a count (BR-111.1). */
export const DENIAL_LOG_INTERVAL_MS = 60_000;

// ─── Vocabulary (domain-entities.md) ─────────────────────────────────────────────────────────────────────────────

export type ConnectionMode = 'running' | 'paused' | 'waiting' | 'trial' | 'unreadable';
export type ClosedMode = Exclude<ConnectionMode, 'running'>;
export const CONNECTION_MODES: readonly ConnectionMode[] = ['running', 'paused', 'waiting', 'trial', 'unreadable'];

/** (1) the connector tool call, (2) the Web API client (`get` and the token refresh), (3) the player client's skip. */
export type Door = 'connector' | 'web-api' | 'player';
export const DOORS: readonly Door[] = ['connector', 'web-api', 'player'];

/** What a request is for. For the log and the per-door counts (BR-111); only `poll` and `read-reason` change a decision. */
export type Purpose =
  | 'poll' | 'read-reason' | 'enrichment' | 'liked-set' | 'catch-up' | 'label-isrc'
  | 'context' | 'diagnostics' | 'liked-refresh' | 'skip' | 'token';
export const PURPOSES: readonly Purpose[] = [
  'poll', 'read-reason', 'enrichment', 'liked-set', 'catch-up', 'label-isrc',
  'context', 'diagnostics', 'liked-refresh', 'skip', 'token',
];

export interface SpotifyWait {
  /** The earliest moment anything is sent again: `receivedAt + Retry-After`. ISO-8601 UTC. */
  readonly until: string;
  /** When the refusal carrying `Retry-After` was received. ISO-8601 UTC. */
  readonly receivedAt: string;
  /** The HTTP status of that response (`429`). */
  readonly status: number;
  /** Spotify's reason, e.g. `QUOTA_EXCEEDED`; at most `REASON_MAX_CHARS`. */
  readonly reason: string | null;
  /** From a door's own `429`, or from BR-103.3's one read. */
  readonly source: 'direct' | 'read';
}

/** What `state/spotify-connection.json` holds (BR-105.1). Both facts `null` = `running`. */
export interface ConnectionState {
  readonly version: 1;
  readonly manualPause: { readonly since: string } | null;
  readonly spotifyWait: SpotifyWait | null;
}

export const RUNNING_STATE: ConnectionState = { version: 1, manualPause: null, spotifyWait: null };

/** `'unreadable'` is the load result for a file that exists and could not be read (BR-105.3); never stored. */
export type LoadedState = ConnectionState | 'unreadable';

// ─── BR-101: the mode ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The one mode the gate is in (BR-101.1). `paused` whenever the manual fact is set, whatever the wait; `waiting` while
 * a wait is in the future; `trial` once it has passed and its one try is not yet answered; else `running`.
 *
 * A wait whose `until` cannot be read as a date counts as **in force** (closed): a corrupt date must fail closed, and
 * the store rejects one at load anyway (BR-105.3).
 */
export function connectionMode(state: LoadedState, nowMs: number, trialAnswered: boolean): ConnectionMode {
  if (state === 'unreadable') return 'unreadable';
  if (state.manualPause !== null) return 'paused';
  const wait = state.spotifyWait;
  if (wait === null) return 'running';
  const untilMs = Date.parse(wait.until);
  if (!(nowMs >= untilMs)) return 'waiting';
  return trialAnswered ? 'running' : 'trial';
}

export type Admission = { readonly admit: true } | { readonly admit: false; readonly mode: ConnectionMode };

/**
 * Whether one request may leave (BR-101.2). `running` admits everything. `trial` admits the poll at door 1 only.
 * `read-reason` (BR-103.3's one read of Spotify's wait, which travels through door 2) is admitted in `running` and
 * `trial`, the two modes in which a refusal can arrive; the gate adds its own single-flight limit (P-106).
 *
 * ⚠️ Deliberately narrower than PBT-102's bound ("nothing except `read-reason`"): `paused`, `waiting` and `unreadable`
 * admit **nothing at all**, so a refusal from a request already in flight when the owner pressed *Pause* cannot make
 * the app send a read while it says it is sending nothing.
 */
export function admit(mode: ConnectionMode, door: Door, purpose: Purpose): Admission {
  if (mode === 'running') return { admit: true };
  if (mode === 'trial') {
    if (door === 'connector' && purpose === 'poll') return { admit: true };
    if (door === 'web-api' && purpose === 'read-reason') return { admit: true };
  }
  return { admit: false, mode };
}

// ─── BR-103: Spotify's wait ──────────────────────────────────────────────────────────────────────────────────────

/**
 * `Retry-After` as whole seconds (Spotify's form, as measured), or `null` (BR-103.4). Anything but a run of digits is
 * absent: empty, whitespace, negative, fractional, an HTTP date, text. Beyond `MAX_RETRY_AFTER_S` it is that maximum,
 * never absent: a huge wait is still a wait.
 */
export function parseRetryAfter(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || !/^[0-9]+$/.test(raw)) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds <= MAX_RETRY_AFTER_S ? seconds : MAX_RETRY_AFTER_S;
}

/**
 * Spotify's reason from a refusal's body, read defensively (BR-103.5): `error.reason`, else `reason`, else
 * `error.message`, else none. Never throws. Control characters become spaces (the reason is written to the log and
 * shown on screen) and it is clipped to `REASON_MAX_CHARS` characters.
 *
 * ⚠️ The real body's shape is **unmeasured** until the next lockout: this is built from the recorded facts (status
 * `429`, reason `QUOTA_EXCEEDED`), and a body it cannot read leaves the reason empty without failing the wait.
 */
export function readRefusalReason(body: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const error = field(parsed, 'error');
  const candidate = [field(error, 'reason'), field(parsed, 'reason'), field(error, 'message')].find(
    (v): v is string => typeof v === 'string' && v.trim() !== '',
  );
  if (candidate === undefined) return null;
  const clean = candidate.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return clean === '' ? null : Array.from(clean).slice(0, REASON_MAX_CHARS).join('');
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/** The wait a refusal starts (BR-103.2, 103.6): `until` is exactly `receivedAt + Retry-After`, never shorter. */
export function waitFrom(
  receivedAtMs: number,
  retryAfterS: number,
  status: number,
  reason: string | null,
  source: SpotifyWait['source'],
): SpotifyWait {
  return {
    until: new Date(receivedAtMs + retryAfterS * 1000).toISOString(),
    receivedAt: new Date(receivedAtMs).toISOString(),
    status,
    reason,
    source,
  };
}

// ─── BR-110: what is said ────────────────────────────────────────────────────────────────────────────────────────

/**
 * What the indicator, the Status light, Diagnostics and the routes describe (P-110). Built from the state and the
 * clock by `connectionView`, so all of them describe the same thing.
 */
export interface ConnectionView {
  readonly mode: ConnectionMode;
  /** Paused: when the owner paused. Waiting or trial: when Spotify's refusal arrived. Running, unreadable: null. */
  readonly since: string | null;
  /** The end of Spotify's wait while it is in the future; null otherwise (BR-104.3 clears a past one from view). */
  readonly until: string | null;
  readonly reason: string | null;
  /** False after BR-102.3's failed write: a restart would not keep this. */
  readonly saved: boolean;
  /** A manual pause stands over a wait still in force: the app stays paused when the wait ends. */
  readonly stayPausedAfterWait: boolean;
}

export function connectionView(state: LoadedState, nowMs: number, trialAnswered: boolean, saved: boolean): ConnectionView {
  const mode = connectionMode(state, nowMs, trialAnswered);
  if (state === 'unreadable') {
    return { mode, since: null, until: null, reason: null, saved, stayPausedAfterWait: false };
  }
  const wait = state.spotifyWait;
  const waitAhead = wait !== null && !(nowMs >= Date.parse(wait.until));
  const waitShown = wait !== null && (mode === 'waiting' || mode === 'trial' || (mode === 'paused' && waitAhead));
  return {
    mode,
    since: mode === 'paused' ? state.manualPause!.since : waitShown ? wait.receivedAt : null,
    until: waitAhead && mode !== 'running' ? wait.until : null,
    reason: waitShown ? wait.reason : null,
    saved,
    stayPausedAfterWait: mode === 'paused' && waitAhead,
  };
}

/** How long until `untilMs`, rounded up to the minute: "1 h 32 min", "45 min", "under 1 min". */
export function formatRemaining(untilMs: number, nowMs: number): string {
  const ms = untilMs - nowMs;
  if (!(ms > 0)) return 'under 1 min';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 1) return 'under 1 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** `QUOTA_EXCEEDED` → "quota exceeded". Spotify's codes read as words; anything else is shown as it came. */
export function reasonWords(reason: string): string {
  return /^[A-Z0-9_]+$/.test(reason) ? reason.toLowerCase().replace(/_+/g, ' ').trim() : reason;
}

/**
 * The sentence for a view (frontend-components.md §1). `clock` renders a time ("14:02"): the caller decides the zone,
 * so this module never reads one.
 */
export function describeConnection(view: ConnectionView, nowMs: number, clock: (iso: string) => string): string {
  const sentence = baseSentence(view, nowMs, clock);
  return view.saved ? sentence : `${sentence} Not saved: a restart would resume.`;
}

function baseSentence(view: ConnectionView, nowMs: number, clock: (iso: string) => string): string {
  const why = view.reason === null ? null : reasonWords(view.reason);
  switch (view.mode) {
    case 'running':
      return 'Running: the app talks to Spotify.';
    case 'paused':
      if (view.stayPausedAfterWait && view.until !== null) {
        return `Paused by you. Spotify's own wait ends at ${clock(view.until)}${why === null ? '' : ` (${why})`}; the app stays paused after it.`;
      }
      return view.since === null
        ? 'Paused by you. Nothing is being recorded.'
        : `Paused by you since ${clock(view.since)}. Nothing is being recorded.`;
    case 'waiting': {
      const until = view.until === null ? 'the end of its wait' : `${clock(view.until)} (${formatRemaining(Date.parse(view.until), nowMs)})`;
      return `${why === null ? 'Spotify refused requests' : `Spotify ${why}`}; waiting until ${until}. Nothing is being recorded.`;
    }
    case 'trial':
      return "Spotify's wait has ended; trying once.";
    case 'unreadable':
      return 'Paused: the pause file could not be read. Resume rewrites it.';
  }
}

/**
 * The message of a denial (`SpotifyPausedError`, P-104): **fixed per mode**. Spotify's reason never goes in it: the
 * codebase reads Spotify failures from message text (`isRateLimited` matches "rate limit" or "429" anywhere), and a
 * denial read as Spotify's answer would be recorded as one. PBT-108 holds these against both matchers.
 */
export const DENIAL_MESSAGES: Readonly<Record<ClosedMode, string>> = {
  paused: 'Not sent: Spotify is paused in this app.',
  waiting: "Not sent: the app is waiting until Spotify's own wait ends.",
  trial: "Not sent: only the poll may try while Spotify's wait ends.",
  unreadable: 'Not sent: the Spotify pause file could not be read.',
};

// ─── BR-102, BR-103, BR-104: transitions ─────────────────────────────────────────────────────────────────────────

/**
 * What can happen to the saved state. Time is not an event: the clock only changes the mode `connectionMode` derives
 * (P-105), so a wait can never be cleared by time alone, and a manual pause outlives any wait.
 */
export type ConnectionEvent =
  | { readonly kind: 'pause'; readonly atMs: number }
  | { readonly kind: 'resume' }
  | { readonly kind: 'refusal'; readonly wait: SpotifyWait }
  | { readonly kind: 'trial-answered'; readonly atMs: number };

/**
 * The next saved state (PBT-106).
 *
 * - *Pause* sets the manual fact, keeps any wait, and is idempotent (BR-102.1). From `unreadable` it writes a fresh
 *   paused file.
 * - *Resume* clears both facts: "talk to Spotify now" (BR-102.2), from every mode including `unreadable`.
 * - A *refusal* with a wait replaces the wait and keeps the manual fact. In `unreadable` nothing was sent, so nothing
 *   changes.
 * - The *trial answered* clears the wait, only when the mode at that moment is `trial` (BR-104.2): an answer that
 *   arrives while paused or waiting changes nothing (BR-104.3).
 */
export function transition(state: LoadedState, event: ConnectionEvent): LoadedState {
  switch (event.kind) {
    case 'resume':
      return RUNNING_STATE;
    case 'pause':
      if (state === 'unreadable') return { version: 1, manualPause: { since: new Date(event.atMs).toISOString() }, spotifyWait: null };
      return state.manualPause !== null ? state : { ...state, manualPause: { since: new Date(event.atMs).toISOString() } };
    case 'refusal':
      return state === 'unreadable' ? state : { ...state, spotifyWait: event.wait };
    case 'trial-answered':
      return connectionMode(state, event.atMs, false) === 'trial' && state !== 'unreadable' ? { ...state, spotifyWait: null } : state;
  }
}
