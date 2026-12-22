/**
 * The running record (U14, LC-113; BR-113): when the app was NOT running, written as `not-running` observation gaps.
 * 🔌 IMPURE.
 *
 * U12's gaps cover a running app that could not see (paused, Spotify's wait, errors, an unreadable state). Nothing
 * recorded the time the app was not running at all, so the catch-up could not tell "the app watched and saw nothing"
 * from "the app was not there". With this, `catchUpJudgement.isObserving` can (BR-112).
 *
 *   start(now)   alive_at present → a CLOSED gap [alive_at, now], cause `not-running` (113.3)
 *                alive_at absent  → tracking_since = now, once; no gap (the first start of this code)
 *                then alive_at = now, and every 60 s after (113.1)
 *   stop(now)    alive_at = now (113.2): after an orderly stop the next gap starts exactly at the stop
 *
 * After a crash the next gap starts at the last sign of life, up to 60 s BEFORE the real stop (113.4): those seconds
 * read as not observing, so an entry in them is inserted rather than rejected. That is the safe direction, and so is
 * every failure here: a sign of life that could not be written makes the next gap start earlier (113.5). Nothing here
 * ever throws into the app.
 */

/** How often the sign of life is written (Q4 = A). */
export const SIGN_OF_LIFE_MS = 60_000;

export interface RunningStore {
  runningRecord(): { aliveAt: string | null; trackingSince: string | null };
  setTrackingSince(iso: string): void;
  writeAliveAt(iso: string): void;
  recordNotRunning(fromIso: string, toIso: string): void;
}

export type RunningStart =
  | { readonly kind: 'first' }
  | { readonly kind: 'gap'; readonly from: string; readonly to: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'clock-backwards'; readonly aliveAt: string }
  | { readonly kind: 'failed' };

export interface RunningRecordOptions {
  readonly log?: (line: string) => void;
  /** The clock the sign of life reads. */
  readonly now?: () => number;
  /** Starts the repeating sign of life; returns its cancel. Default: an unref'd `setInterval`. */
  readonly schedule?: (beat: () => void, everyMs: number) => () => void;
}

const defaultSchedule = (beat: () => void, everyMs: number): (() => void) => {
  const timer = setInterval(beat, everyMs);
  // Never hold the process open for a sign of life.
  timer.unref?.();
  return () => clearInterval(timer);
};

export class RunningRecord {
  readonly #store: RunningStore;
  readonly #log: (line: string) => void;
  readonly #now: () => number;
  readonly #schedule: (beat: () => void, everyMs: number) => () => void;
  #cancel: (() => void) | null = null;
  #failing = false;

  constructor(store: RunningStore, options: RunningRecordOptions = {}) {
    this.#store = store;
    this.#log = options.log ?? ((line) => console.error(line));
    this.#now = options.now ?? (() => Date.now());
    this.#schedule = options.schedule ?? defaultSchedule;
  }

  /**
   * At startup, BEFORE the gap recorder's start and before the startup catch-up (P-116, pinned by a test on
   * `server.ts`), so the downtime that just ended already counts as not observing when the catch-up asks.
   */
  start(atMs: number): RunningStart {
    const now = new Date(atMs).toISOString();
    let outcome: RunningStart = { kind: 'failed' };
    this.#write(() => {
      const { aliveAt } = this.#store.runningRecord();
      if (aliveAt === null) {
        this.#store.setTrackingSince(now);
        outcome = { kind: 'first' };
        this.#log(`[history] recording when the app is not running, from ${now} (U14)`);
      } else {
        const from = Date.parse(aliveAt);
        if (Number.isNaN(from) || from > atMs) {
          // BR-113.7: a clock that moved backwards (or an unreadable value) writes no row. The sign of life below
          // replaces the value, so the next start compares against this clock.
          outcome = { kind: 'clock-backwards', aliveAt };
          this.#log(`[history] the last sign of life (${aliveAt}) is after this start (${now}): no not-running gap written`);
        } else if (from < atMs) {
          this.#store.recordNotRunning(aliveAt, now);
          outcome = { kind: 'gap', from: aliveAt, to: now };
        } else {
          outcome = { kind: 'none' };
        }
      }
      this.#store.writeAliveAt(now);
    });
    this.#cancel?.();
    this.#cancel = this.#schedule(() => this.beat(this.#now()), SIGN_OF_LIFE_MS);
    return outcome;
  }

  /** The sign of life (BR-113.1). Public for the tests; the schedule calls it. */
  beat(atMs: number): void {
    this.#write(() => this.#store.writeAliveAt(new Date(atMs).toISOString()));
  }

  /** At an orderly stop, AFTER the gap recorder has closed its open row (BR-113.2). */
  stop(atMs: number): void {
    this.#cancel?.();
    this.#cancel = null;
    this.beat(atMs);
  }

  #write(run: () => void): void {
    try {
      run();
      if (this.#failing) {
        this.#failing = false;
        this.#log('[history] the running record is being written again');
      }
    } catch (error) {
      if (!this.#failing) {
        this.#failing = true;
        this.#log(`[history] could not write the running record (the next start's gap begins earlier): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}
