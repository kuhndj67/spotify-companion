/**
 * Segments the poll stream into plays and persists them (BR-1, BR-3).
 *
 * ## It consumes `tick`, never `change`
 *
 * `NowPlayingService` emits both. `change` is signature-suppressed and the signature
 * deliberately excludes progress, so the UI is not spammed by a moving progress bar.
 *
 * **Consuming `change` here would be a silent, serious defect.** The observation trail would
 * contain only the samples where something *else* changed — losing precisely the progress data
 * the classifier depends on. Verdicts would still be produced. They would simply be wrong, and
 * the error would stay invisible until someone tried to analyse months of history.
 *
 * ## It decides where a play ends, not what it meant
 *
 * Segmentation is here; judgement lives in the pure classifier. This module is deliberately thin.
 *
 * ## There is no backward-jump branch
 *
 * Backward progress on the same track simply continues the play. Rewinding adds listening time,
 * which raises the ratio by itself, so the replay-versus-rewind question — once the hardest
 * disambiguation in this unit — no longer exists.
 *
 * Consequence worth knowing: a track played twice in a row is **one** record with a ratio near
 * 2.0, not two records.
 */

import type { HistoryRepository } from './HistoryRepository.js';
import { CLASSIFIER_VERSION, classify, summarise } from './outcomeClassifier.js';
import type {
  ClassifierTolerances,
  CloseReason,
  NewPlayRecord,
  Observation,
} from './types.js';

/**
 * U12 (BR-107.3, P-111; approved by the owner 2026-12-17): a run of unobserved ticks longer than this closes the play
 * in progress `observation-lost`. Three missed polls at 5 s. A fixed value, not configuration: two deployments must
 * never record differently by setting.
 */
export const OBSERVATION_LOST_AFTER_MS = 15_000;

/** The subset of a snapshot this module needs. Keeps it independent of the UI payload shape. */
export interface PlaybackSample {
  trackId: string;
  title: string;
  artistName: string;
  albumName: string;
  progressMs: number;
  durationMs: number;
  isPlaying: boolean;
  isrc: string | null;
  artistId: string | null;
  releaseDate: string | null;
  ageYears: number | null;
  following: boolean | null;
  contextType: string | null;
  contextUri: string | null;
  /** U4, schema v5. See the note on `PlayRecord.explicit` — null is unknown, never `false`. */
  explicit: boolean | null;
  albumType: string | null;
}

interface InProgressPlay {
  sample: PlaybackSample;
  trail: Observation[];
  startedAtMs: number;
}

/**
 * A stuck play — same track, never advancing, never ending — would otherwise grow the buffer
 * without bound. Beyond this many samples the trail is thinned by dropping every other interior
 * observation, which preserves shape while bounding memory.
 */
const MAX_TRAIL = 4000;

/**
 * Optional hooks for units built on top of recording (U2).
 *
 * Both are **fire-and-forget and individually guarded**: recording must never be affected by
 * whatever a hook does. `onPlayStarted` exists because liked state is point-in-time — BR-9.1's
 * `likedAtStart` cannot be recovered once the play has begun, unlike an observation trail.
 */
export interface PlayObserverHooks {
  onPlayStarted?(sample: PlaybackSample): void;
  onPlayRecorded?(playId: number, record: NewPlayRecord): void;
  /**
   * The play closed and its row could **not** be written (U4, BR-24.3a).
   *
   * ⚠️ **Without this, `onPlayRecorded` simply not firing is silent.** A consumer holding
   * state for the play — U4's coordinator holds a pending `playId` link — cannot distinguish
   * "the write failed" from "the play has not closed yet", and the two point at opposite
   * conclusions: one is a fault on the artefact that cannot be regenerated, the other is an
   * ordinary W-3 case. Recording already counts the gap; this tells the consumers.
   */
  onPlayDropped?(record: NewPlayRecord): void;
}

export class PlayObserver {
  #repo: HistoryRepository;
  #tolerances: ClassifierTolerances;
  #hooks: PlayObserverHooks;
  #current: InProgressPlay | null = null;
  #degraded = false;
  #recorded = 0;
  #gaps = 0;
  #lastRecordedAt: string | null = null;
  /** U12: a `notObserved` tick has arrived since the play's last sample (the bound applies only across such a run). */
  #unobservedSinceSample = false;

  constructor(
    repo: HistoryRepository,
    tolerances: ClassifierTolerances,
    hooks: PlayObserverHooks = {},
  ) {
    this.#repo = repo;
    this.#tolerances = tolerances;
    this.#hooks = hooks;
  }

  /**
   * Run a hook without letting it affect recording.
   *
   * U1 works whether or not U2 exists, and a throw from label enrichment must not cost a play
   * record — the same containment that keeps history from affecting the display.
   */
  #safely(what: string, run: () => void): void {
    try {
      run();
    } catch (error) {
      console.error(`[history] ${what} hook failed:`, error);
    }
  }

  get stats(): {
    recorded: number;
    gaps: number;
    degraded: boolean;
    lastRecordedAt: string | null;
    inProgressTrackId: string | null;
  } {
    return {
      recorded: this.#recorded,
      gaps: this.#gaps,
      degraded: this.#degraded,
      lastRecordedAt: this.#lastRecordedAt,
      inProgressTrackId: this.#current?.sample.trackId ?? null,
    };
  }

  /**
   * Call on every poll, including unchanged ones. `null` means Spotify **answered** that nothing is playing; a tick on
   * which the app did not learn anything is `notObserved`, never `null` (BR-107.2).
   */
  observe(sample: PlaybackSample | null, atMs: number): void {
    // U12 (BR-107.3): a play whose last sample is older than the bound, across a run of unobserved ticks, ended at
    // that sample: what happened in between is unknown, so it is not a track change and not a stop.
    if (this.#unobservedSinceSample && this.#current) {
      const last = this.#current.trail.at(-1);
      if (last && atMs - last.atMs > OBSERVATION_LOST_AFTER_MS) this.#close('observation-lost');
    }
    this.#unobservedSinceSample = false;
    if (sample === null) {
      // Nothing playing. Whether the last sample was paused distinguishes "walked away
      // mid-track" from "playback stopped" — both classify as unknown, but the distinction is
      // worth keeping in the evidence.
      const paused = this.#current?.trail.at(-1)?.isPlaying === false;
      this.#close(paused ? 'pause-idle' : 'playback-stopped');
      return;
    }

    if (this.#current && this.#current.sample.trackId !== sample.trackId) {
      this.#close('track-change');
    }

    if (!this.#current) {
      this.#current = { sample, trail: [], startedAtMs: atMs };
      // BR-9.1 — liked state is point-in-time and cannot be recovered once the play is under
      // way, unlike an observation trail. It has to be sampled here or not at all.
      this.#safely('onPlayStarted', () => this.#hooks.onPlayStarted?.(sample));
    } else {
      // Refresh the metadata: enrichment usually lands a moment after the track starts, so the
      // first sample of a play often has null isrc/following that later samples carry.
      this.#current.sample = sample;
    }

    this.#current.trail.push({
      atMs,
      trackId: sample.trackId,
      progressMs: Math.max(0, sample.progressMs),
      durationMs: Math.max(0, sample.durationMs),
      isPlaying: sample.isPlaying,
    });

    if (this.#current.trail.length > MAX_TRAIL) this.#thin();
  }

  /**
   * U12 (BR-107.3, 107.4): a tick on which the app learned nothing about playback.
   *
   * - `paused`: the connection is closed, so nothing more will be seen: the play closes `observation-paused` at once,
   *   ended at its last sample. On resume a track still playing opens a NEW play from its current position.
   * - `errors`: the play is KEPT OPEN (the trail simply has a gap) until the run passes `OBSERVATION_LOST_AFTER_MS`
   *   since its last sample; then it closes `observation-lost`. Below the bound the classifier's existing accounting
   *   handles the gap.
   */
  notObserved(cause: 'errors' | 'paused', atMs: number): void {
    if (cause === 'paused') {
      this.#close('observation-paused');
      this.#unobservedSinceSample = false;
      return;
    }
    this.#unobservedSinceSample = true;
    const last = this.#current?.trail.at(-1);
    if (last && atMs - last.atMs > OBSERVATION_LOST_AFTER_MS) {
      this.#close('observation-lost');
      this.#unobservedSinceSample = false;
    }
  }

  /** Flush the in-progress play on shutdown. Recorded as `unknown` — never discarded (BR-2.6). */
  flush(): void {
    this.#close('app-shutdown');
  }

  /** Drop every other interior sample, keeping first and last. Bounds a pathological trail. */
  #thin(): void {
    const trail = this.#current!.trail;
    const kept: Observation[] = [trail[0]!];
    for (let i = 1; i < trail.length - 1; i += 2) kept.push(trail[i]!);
    kept.push(trail[trail.length - 1]!);
    this.#current!.trail = kept;
  }

  #close(reason: CloseReason): void {
    const play = this.#current;
    this.#current = null;
    if (!play || play.trail.length === 0) return; // BR-1.4: no evidence, no record

    const endedWithIdle = reason === 'playback-stopped' || reason === 'pause-idle';
    const evidence = summarise(play.trail, this.#tolerances, endedWithIdle);
    const { outcome } = classify(evidence, this.#tolerances, reason);

    // ⚠️ Hoisted so the record and the `skippedByRule` lookup below use the SAME window. Computing
    // `endedAt` twice would be two expressions of one fact, and the second could drift.
    const startedAt = new Date(play.startedAtMs).toISOString();
    const endedAt = new Date(play.trail[play.trail.length - 1]!.atMs).toISOString();

    const record: NewPlayRecord = {
      trackId: play.sample.trackId,
      isrc: play.sample.isrc,
      title: play.sample.title,
      artistName: play.sample.artistName,
      artistId: play.sample.artistId,
      albumName: play.sample.albumName,
      releaseDate: play.sample.releaseDate,
      ageYears: play.sample.ageYears,
      following: play.sample.following,
      explicit: play.sample.explicit,
      albumType: play.sample.albumType,
      startedAt,
      endedAt,
      outcome,
      closeReason: reason,
      evidence,
      provenance: 'live',
      // US-13, U1 half: a live-observed skip is the listener's; `rule` becomes reachable in U5.
      // Recording it from the first play is what stops Phases 1–3 being permanently unattributed
      // and needing a migration that *assumes* the answer.
      //
      // ⚠️ THIS WAS AN ASSERTION UNTIL CLASSIFIER v2, AND IT WAS WRONG. Before 2026-09-21 the
      // outcome itself was over-broad: 18 of 35 live skips were tracks that played to 81-90% and
      // were then replaced by something the listener did not choose, and this line called every
      // one of them `user`. It was caught by a listener saying "I never skip Ren", not by a test.
      //
      // ✅ It is now **sound rather than merely preserved**, because the correction moved upstream
      // of it: v2 only returns `skipped` when the unobserved tail exceeds its budget, so the
      // rejections have already been separated from the transitions by the time this runs. The
      // `skip_attribution` column that used to carry that separation is retired — see
      // `skipAttribution.ts`. `user` vs `rule` remains a real question, and it is U5's.
      // ⚠️ **`'user'` HERE IS A PROVISIONAL VALUE, and `markSkippedByRule` corrects it.** It is not
      // the final answer, and this is the one place in the project that writes a value expecting it to
      // be overwritten — so it is worth saying why.
      //
      // ⚠️ A rule-skip is identified by `skip_attempt.play_id`, and **that column cannot be set until
      // this row exists** — `recordPlay` below is what creates the id. So the question *"did a rule do
      // this?"* is unanswerable at this instant by the key that actually works. `server.ts` answers it
      // microseconds later, in the same close path, in the callback that creates the link.
      //
      // ⚠️ A previous fix tried to answer it HERE, matching the attempt against this play's time
      // window. It failed live by **11–14 ms**: `endedAt` is the last observation in the trail, and the
      // attempt is enqueued from the decision taken on that same tick, just after it. See
      // `RULE_SKIPPED_THIS_PLAY_SQL`.
      skipSource: outcome === 'skipped' ? 'user' : null,
      // Measured when the NEXT play starts; unknowable now. ⚠️ Still never measured — see
      // `recordSuccessorLag`, which has no callers.
      successorLagMs: null,
      contextType: play.sample.contextType,
      contextUri: play.sample.contextUri,
      classifierVersion: CLASSIFIER_VERSION,
    };

    try {
      const playId = this.#repo.recordPlay(record, play.trail);
      this.#recorded++;
      this.#lastRecordedAt = record.endedAt;
      this.#safely('onPlayRecorded', () => this.#hooks.onPlayRecorded?.(playId, record));
      if (this.#degraded) {
        console.log('[history] recording recovered');
        this.#degraded = false;
      }
    } catch (error) {
      // BR-3.9: a dropped play is indistinguishable from "nothing was playing" — a plausible
      // reading of the data, and therefore an undetectable corruption. Count it instead.
      this.#gaps++;
      this.#repo.recordGap();
      // Guarded like the others: a consumer's failure must not compound a write failure.
      this.#safely('onPlayDropped', () => this.#hooks.onPlayDropped?.(record));
      if (!this.#degraded) {
        // BR-3.8 / P-6: once per failure class, not once per tick. At a 3 s poll the alternative
        // is 1,200 identical lines an hour, burying everything else.
        this.#degraded = true;
        console.error(
          '[history] recording failed; continuing in display-only mode:',
          error instanceof Error ? error.message : String(error),
        );
      }
    }
  }
}
