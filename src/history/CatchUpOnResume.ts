/**
 * U12 (BR-109): the recently-played catch-up after a pause, run **once per transition to `running`**, and only once the
 * first poll after it has answered.
 *
 * Armed when the gate reaches `running` from a closed mode (Resume, or the trial's poll answering); disarmed when it
 * closes again before a poll answered (that transition never reached an answer; the next one re-arms); fired, and
 * disarmed, by the first tick that is a poll's **answer** (a track, or nothing playing). An error tick is not an answer
 * and leaves it armed. So a second Resume with no pause between is no transition and runs nothing, and a failed try
 * runs nothing.
 *
 * Why after the first answer rather than at the transition: an answer is the evidence Spotify is talking to the app
 * again, and the catch-up is one more request; sent into a refusal it would only be refused too.
 */

import type { ConnectionMode } from '../spotify/connection.js';

export interface ModeSource {
  onModeChange(listener: (from: ConnectionMode, to: ConnectionMode) => void): void;
}

export class CatchUpOnResume {
  #armed = false;
  readonly #run: () => void;

  /** `run` starts the catch-up; it must not throw (the caller's promise handles its own failure). */
  constructor(gate: ModeSource, run: () => void) {
    this.#run = run;
    gate.onModeChange((from, to) => {
      if (to === 'running' && from !== 'running') this.#armed = true;
      else if (to !== 'running') this.#armed = false;
    });
  }

  get armed(): boolean {
    return this.#armed;
  }

  /** Every poll tick. Structural: a poll's answer carries `playing`; an error or paused tick does not. */
  tick(snapshot: object): void {
    if (!this.#armed || !('playing' in snapshot)) return;
    this.#armed = false;
    this.#run();
  }
}
