/**
 * Writes `observation_gap` rows from the tick stream (U12, LC-105; BR-108). 🔌 IMPURE.
 *
 * The decisions are `observationGap.ts`'s (pure, PBT-110); this applies them. Like the play observer it is never fatal:
 * a failed write is counted in `recording_gap` (BR-108.4) and never retried into a duplicate row.
 */

import type { Snapshot } from '../nowPlayingService.js';
import { NO_GAP, gapStep, gapTick, type GapAction, type GapRow, type GapState } from './observationGap.js';

export interface GapStore {
  openObservationGap(row: GapRow): number;
  updateObservationGap(id: number, row: GapRow): void;
  closeObservationGap(id: number, endedAt: string, inferred: boolean): void;
  findOpenObservationGap(): { id: number; startedAt: string } | null;
  recordGap(): void;
}

export class ObservationGapRecorder {
  readonly #store: GapStore;
  readonly #log: (line: string) => void;
  #state: GapState = NO_GAP;
  /** The open row's id; null when none is open, or when its insert failed (then nothing more is written for it). */
  #openId: number | null = null;
  #failing = false;

  constructor(store: GapStore, log: (line: string) => void = (line) => console.error(line)) {
    this.#store = store;
    this.#log = log;
  }

  /**
   * At startup, before the first tick (BR-108.3): a row still open was left by a stop that never closed it (a crash,
   * a killed container). It is closed at this start, marked `end_inferred`: the app does not know when it stopped.
   */
  start(atMs: number): void {
    this.#write(() => {
      const open = this.#store.findOpenObservationGap();
      if (open !== null) this.#store.closeObservationGap(open.id, new Date(atMs).toISOString(), true);
    });
  }

  tick(snapshot: Snapshot, atMs: number): void {
    const { state, actions } = gapStep(this.#state, gapTick(snapshot), atMs);
    this.#state = state;
    for (const action of actions) this.#apply(action);
  }

  /** A graceful stop closes the open row at the stop time, not inferred (BR-108.3). */
  shutdown(atMs: number): void {
    if (this.#openId !== null) {
      const id = this.#openId;
      this.#write(() => this.#store.closeObservationGap(id, new Date(atMs).toISOString(), false));
    }
    this.#openId = null;
    this.#state = NO_GAP;
  }

  #apply(action: GapAction): void {
    switch (action.kind) {
      case 'open':
        this.#openId = null;
        this.#write(() => {
          this.#openId = this.#store.openObservationGap(action.row);
        });
        return;
      case 'update': {
        const id = this.#openId;
        if (id !== null) this.#write(() => this.#store.updateObservationGap(id, action.row));
        return;
      }
      case 'close': {
        const id = this.#openId;
        this.#openId = null;
        if (id !== null) this.#write(() => this.#store.closeObservationGap(id, action.endedAt, false));
        return;
      }
    }
  }

  #write(run: () => void): void {
    try {
      run();
      if (this.#failing) {
        this.#failing = false;
        this.#log('[history] observation gap writes recovered');
      }
    } catch (error) {
      try {
        this.#store.recordGap();
      } catch {
        /* the counter itself failing adds nothing */
      }
      if (!this.#failing) {
        this.#failing = true;
        this.#log(`[history] could not write an observation gap (counted in recording_gap): ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}
