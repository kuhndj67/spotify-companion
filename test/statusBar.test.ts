/**
 * Status-bar state derivation (FC-1).
 *
 * ⚠️ This file exists because **a false green is the failure mode**, and it is this project's
 * central defect wearing a UI hat. Most of what follows asserts that something is NOT green.
 */

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  automationIndicator,
  connectionIndicator,
  recordingIndicator,
  rulesIndicator,
  spotifyIndicator,
  freshUnconfirmedSkip,
  statusBar,
  UNCONFIRMED_SKIP_VISIBLE_MS,
  type AutomationIndicatorState,
  type RecordingState,
  type RulesState,
} from '../src/ui/statusBar.js';

function recording(overrides: Partial<RecordingState> = {}): RecordingState {
  return { repositoryOpen: true, degraded: false, gaps: 0, startupError: null, ...overrides };
}

function rules(overrides: Partial<RulesState> = {}): RulesState {
  return {
    version: 6,
    state: 'applied',
    activeRules: 4,
    disabledRules: 1,
    rejectionErrors: [],
    ...overrides,
  };
}

describe('Recording — the indicator a false green would matter most on', () => {
  it('is unknown, never ok, before the first status', () => {
    const i = recordingIndicator(recording({ repositoryOpen: null }));

    assert.equal(i.level, 'unknown');
    assert.notEqual(i.level, 'ok', 'green before anything reported is the defect this prevents');
  });

  it('is ok when writing cleanly', () => {
    assert.equal(recordingIndicator(recording()).level, 'ok');
  });

  it('fails when the repository never opened, and says plays are not being saved', () => {
    const i = recordingIndicator(recording({ repositoryOpen: false, startupError: 'disk is read-only' }));

    assert.equal(i.level, 'fail');
    assert.match(i.detail, /NOT being saved/);
    assert.match(i.detail, /read-only/, 'the reason must reach the person');
  });

  /**
   * ⚠️ The correction the design review found. A null repository happens once, at startup; the
   * likelier fault is a runtime write failure, which the observer already tracks. An indicator
   * reading only `repository !== null` shows green while plays are being dropped.
   */
  it('FAILS while writes are failing, even though the repository is open', () => {
    const i = recordingIndicator(recording({ repositoryOpen: true, degraded: true, gaps: 3 }));

    assert.equal(i.level, 'fail');
    assert.notEqual(i.level, 'ok', 'an open handle is not a working write path');
    assert.match(i.detail, /3 play/);
  });

  /**
   * ⚠️ `gaps` is sticky. Recovery shows as `degraded` going false, but the plays that were
   * lost are gone — a counter that reset would erase the only record they existed.
   */
  it('warns after a recovery, because the lost plays do not come back', () => {
    const i = recordingIndicator(recording({ degraded: false, gaps: 2 }));

    assert.equal(i.level, 'warn');
    assert.match(i.detail, /cannot be recovered/);
  });
});

describe('Rules', () => {
  it('is unknown when the engine is not running', () => {
    assert.equal(rulesIndicator(rules({ version: null, state: null })).level, 'unknown');
  });

  it('is unknown at version 0 — no load has ever been accepted', () => {
    const i = rulesIndicator(rules({ version: 0 }));

    assert.equal(i.level, 'unknown');
    assert.notEqual(i.level, 'ok', 'v0 is not "a rule set with nothing in it"');
  });

  it('names the version and the active count when applied', () => {
    const i = rulesIndicator(rules());

    assert.equal(i.level, 'ok');
    assert.equal(i.label, 'Rules v6');
    assert.match(i.detail, /4 active, 1 disabled/);
  });

  /**
   * ⚠️ FQ5, and the reason the whole indicator exists. A red light that only says "something
   * failed" leaves the ambiguity it was meant to remove: a silent last-known-good is
   * indistinguishable from a successful reload, and the user believes an edit is live.
   */
  it('names the version STILL IN FORCE when a reload is rejected', () => {
    const i = rulesIndicator(
      rules({ state: 'rejected', rejectionErrors: ["unknown field 'album.kind'"] }),
    );

    assert.equal(i.level, 'fail');
    assert.equal(i.label, 'Rules v6', 'the running version must be on the dot itself');
    assert.match(i.detail, /Still running v6/);
    assert.match(i.detail, /album\.kind/);
  });

  it('says no rules are active when the very first load was rejected', () => {
    const i = rulesIndicator(rules({ version: 0, state: 'rejected', rejectionErrors: ['bad JSON'] }));

    assert.equal(i.level, 'fail');
    assert.match(i.detail, /No rules are active/, 'there is no earlier version to fall back to');
  });

  it('warns rather than fails while reloading', () => {
    assert.equal(rulesIndicator(rules({ state: 'reloading' })).level, 'warn');
  });
});

describe('Connection and Spotify', () => {
  it('connection is unknown before the first attempt', () => {
    assert.equal(connectionIndicator(null).level, 'unknown');
  });

  it('distinguishes reconnecting from closed', () => {
    assert.equal(connectionIndicator('reconnecting').level, 'warn');
    assert.equal(connectionIndicator('closed').level, 'fail');
  });

  it('spotify is unknown before the first snapshot, not ok', () => {
    const i = spotifyIndicator({ snapshotError: null, hasSnapshot: false });

    assert.equal(i.level, 'unknown');
  });

  it('spotify fails when the snapshot carries an error, and quotes it', () => {
    const i = spotifyIndicator({ snapshotError: 'token refresh failed', hasSnapshot: true });

    assert.equal(i.level, 'fail');
    assert.match(i.detail, /token refresh failed/);
  });
});

describe('the bar as a whole', () => {
  it('renders four indicators', () => {
    const bar = statusBar({
      recording: recording(),
      rules: rules(),
      connection: 'open',
      spotify: { snapshotError: null, hasSnapshot: true },
      automation: null,
    });

    // ⚠️ FOUR, not five: `automation: null` omits the U5 dot entirely rather than drawing it as
    // `unknown`. A deployment without U5 has no automation to be unknown about.
    assert.equal(bar.indicators.length, 4);
  });

  it('⭐ (owner, 2026-10-23) has NO message: only labels show; a detail appears on click', () => {
    // Every indicator failing at once still produces no text beyond the labels.
    const bar = statusBar({
      recording: recording({ repositoryOpen: false }),
      rules: rules({ state: 'rejected', rejectionErrors: ['bad'] }),
      connection: 'closed',
      spotify: { snapshotError: 'down', hasSnapshot: true },
      automation: automation({ halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 } }),
    });
    assert.deepEqual(Object.keys(bar), ['indicators']);
    for (const i of bar.indicators) assert.ok(!('inMessage' in i));
  });

  it('⭐ the page has no message element and the client renders none (the copy that used to exist)', () => {
    const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    assert.doesNotMatch(html, /statusbar-message/);
    assert.doesNotMatch(app, /statusbar-message|MESSAGE_LEVELS/);
  });

  /** ⚠️ Colour is never the only channel — ~8% of men have red-green colour deficiency. */
  it('gives every level a distinct glyph as well as a colour', () => {
    const bar = statusBar({
      recording: recording({ repositoryOpen: null }),
      rules: rules({ state: 'reloading' }),
      connection: 'closed',
      spotify: { snapshotError: null, hasSnapshot: true },
      automation: null,
    });

    const glyphs = bar.indicators.map((i) => i.glyph);
    assert.equal(new Set(glyphs).size, 4, 'four states, four glyphs');
  });

  it('gives every indicator a text label beside its dot', () => {
    const bar = statusBar({
      recording: recording(),
      rules: rules(),
      connection: 'open',
      spotify: { snapshotError: null, hasSnapshot: true },
      automation: null,
    });

    for (const i of bar.indicators) {
      assert.ok(i.label.length > 0);
      assert.ok(i.detail.length > 0, 'and a detail worth opening');
    }
  });
});

// ── FC-U5-1: the evaluation-state indicator (U5) ────────────────────────────────────────────────

function automation(
  overrides: Partial<AutomationIndicatorState> = {},
): AutomationIndicatorState {
  return {
    automationEnabled: true,
    executorConstructed: true,
    halt: null,
    liveRules: 2,
    evaluation: null,
    unconfirmedSkipAt: null,
    ...overrides,
  };
}

describe('FC-U5-1 — seven states, each with its own glyph', () => {
  it('⭐ every state has a DISTINCT glyph, so colour is never the only channel', () => {
    // The user's proposed palette had both Green-passed and Yellowgreen-passed-with-missing-info --
    // the hardest pair to tell apart for ~8% of men, and the pair where being wrong means believing a
    // decision rested on facts that never arrived.
    const states: AutomationIndicatorState[] = [
      automation({ evaluation: null }), // idle
      automation({ automationEnabled: false }), // disabled
      automation({ evaluation: { decided: false, decidedOnPartialData: false, holding: true } }),
      automation({ evaluation: { decided: true, decidedOnPartialData: true, holding: false } }),
      automation({ evaluation: { decided: true, decidedOnPartialData: false, holding: false } }),
      automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }), // failed
      automation({ halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 } }),
    ];

    const seen = states.map((s) => automationIndicator(s));
    assert.equal(new Set(seen.map((i) => i.level)).size, 7, 'seven distinct levels');
    assert.equal(new Set(seen.map((i) => i.glyph)).size, 7, 'and seven distinct glyphs');
    for (const i of seen) {
      assert.ok(i.label.length > 0, 'and a text label, because the glyph alone is not enough');
      assert.ok(i.detail.length > 0);
    }
  });

  it('⚠️ no glyph is an emoji, so the row does not jump when a state changes', () => {
    // An emoji renders at a different size and baseline from the geometric shapes, and colour fonts
    // vary by platform -- so a state change would visibly shift the whole bar.
    const states = [
      automation(),
      automation({ automationEnabled: false }),
      automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }),
      automation({ halt: { trigger: 'hourly-rate', observedCount: 10, threshold: 10 } }),
      automation({ evaluation: { decided: false, decidedOnPartialData: false, holding: true } }),
      automation({ evaluation: { decided: true, decidedOnPartialData: true, holding: false } }),
      automation({ evaluation: { decided: true, decidedOnPartialData: false, holding: false } }),
    ];
    for (const i of states.map(automationIndicator)) {
      assert.equal([...i.glyph].length, 1, `${i.label}: one codepoint`);
      assert.ok(i.glyph.codePointAt(0)! < 0x1f000, `${i.label}: not an emoji plane codepoint`);
    }
  });
});

describe('⭐ FC-U5-1 — the halt outranks the switch it turned off', () => {
  it('reports halted even though automation is also off', () => {
    // A halt sets the switch off, so reporting `disabled` would show the consequence and hide the
    // cause -- leaving automation apparently idle for ever, since only an acknowledgement clears it.
    const i = automationIndicator(
      automation({
        automationEnabled: false,
        halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 },
      }),
    );
    assert.equal(i.level, 'halted');
    assert.match(i.label, /HALTED/);
  });

  it('⭐ ⚠️ the detail is a POINTER, not an explanation — the main screen stays clean', () => {
    // Changed 2026-10-04 at the user's direction, after the first live halt put a paragraph on the
    // primary screen. The counts, trigger, threshold and attempt ids belong on the Rules pop-up beside
    // the buttons that can clear it. This text also reaches the aria-label, so it is read aloud in full.
    for (const halt of [
      { trigger: 'hourly-rate' as const, observedCount: 10, threshold: 10 },
      { trigger: 'consecutive' as const, observedCount: 3, threshold: 3 },
    ]) {
      const i = automationIndicator(automation({ halt }));
      assert.match(i.detail, /Rules panel/, 'it says where to go');
      assert.match(i.detail, /stopped itself/i, 'and what happened');
      // ⚠️ No counts, no threshold, no trigger name. Those are the Rules panel's job.
      assert.doesNotMatch(i.detail, /\d/, 'no numbers on the primary screen');
      assert.doesNotMatch(i.detail, /hourly-rate|consecutive/);
      assert.ok(i.detail.length < 120, `one sentence, got ${i.detail.length} chars`);
    }
  });

  it('⚠️ halted is NOT `fail` — the system protecting you is not the system breaking', () => {
    const halted = automationIndicator(
      automation({ halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 } }),
    );
    const failed = automationIndicator(automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }));
    assert.equal(halted.level, 'halted');
    assert.equal(failed.level, 'fail');
    assert.notEqual(halted.glyph, failed.glyph);
  });
});

describe('⭐ FC-U5-1 — unknown is never idle', () => {
  it('automationEnabled null is unknown, not idle and certainly not ok', () => {
    // A dot that is green, or calmly idle, because nothing has reported yet is this project's central
    // defect wearing a UI hat.
    const i = automationIndicator(automation({ automationEnabled: null }));
    assert.equal(i.level, 'unknown');
    assert.match(i.detail, /No automation status/i);
  });

  it('⚠️ unknown outranks disabled, so a silent app is not read as a deliberate off', () => {
    const i = automationIndicator(automation({ automationEnabled: null, liveRules: 0 }));
    assert.equal(i.level, 'unknown');
  });
});

describe('⭐ FC-U5-1 — the `failed` state, which a test MUST be able to reach', () => {
  it('an unconfirmed attempt reads as fail, and says it is not retried', () => {
    // A state no test can enter is the `recordSuccessorLag` trap in UI form -- a method that was dead
    // for its whole life inside a live, heavily-executed file.
    const i = automationIndicator(automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }));
    assert.equal(i.level, 'fail');
    assert.match(i.label, /unconfirmed/i);
    // P-30: re-sending it later would skip whatever is playing then, which is not the action decided.
    assert.match(i.detail, /NOT retried/);
  });

  it('⚠️ outranks disabled, because switching off is what someone does when it seems broken', () => {
    const i = automationIndicator(
      automation({ automationEnabled: false, unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }),
    );
    assert.equal(i.level, 'fail');
  });

  it('says WHEN the skip was, so a freshly opened page does not present an old event as new', () => {
    const i = automationIndicator(automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }));
    assert.match(i.detail, /A skip at 19:56 UTC/);
    assert.match(i.detail, /clears after a few minutes/);
  });

  it('⭐ (2026-10-11) it EXPIRES: fresh for 3 minutes, then gone — and only the latest attempt counts', () => {
    const fired = '2026-10-11T19:56:40.000Z';
    const at = (ms: number) => Date.parse(fired) + ms;
    const latest = { state: 'unconfirmed', firedAt: fired };
    assert.equal(freshUnconfirmedSkip(latest, at(0)), fired);
    assert.equal(freshUnconfirmedSkip(latest, at(UNCONFIRMED_SKIP_VISIBLE_MS - 1)), fired);
    assert.equal(freshUnconfirmedSkip(latest, at(UNCONFIRMED_SKIP_VISIBLE_MS)), null, 'stale: off the bar');
    assert.equal(freshUnconfirmedSkip({ state: 'confirmed', firedAt: fired }, at(0)), null, 'a later success clears it');
    assert.equal(freshUnconfirmedSkip({ state: 'refused', firedAt: null }, at(0)), null);
    assert.equal(freshUnconfirmedSkip(null, at(0)), null);
  });

  it('⭐ (2026-10-11) an unconfirmed skip shows on the automation dot, and its detail on click', () => {
    const bar = statusBar({ recording: recording(), rules: rules(), connection: 'open', spotify: { snapshotError: null, hasSnapshot: true }, automation: automation({ unconfirmedSkipAt: '2026-10-11T19:56:40.298Z' }) });
    assert.equal(bar.indicators.at(-1)!.level, 'fail', 'the dot still shows it');
  });

  it('⚠️ is NOT sticky — a later confirmed attempt clears it', () => {
    // Unlike `recording.gaps`, which is sticky because a dropped play is a permanent hole in the
    // corpus. An unconfirmed skip is a question about the device that the next skip re-asks, and a
    // latch that never cleared would be red for ever after one flaky transition.
    assert.equal(automationIndicator(automation({ unconfirmedSkipAt: null })).level, 'idle');
  });

  it('but the halt still outranks it', () => {
    const i = automationIndicator(
      automation({
        unconfirmedSkipAt: '2026-10-11T19:56:40.298Z',
        halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 },
      }),
    );
    assert.equal(i.level, 'halted');
  });
});

describe('FC-U5-1 — `disabled` has three causes, and the detail names which', () => {
  it('the machinery is not built, and it names the restart rather than the switch', () => {
    const i = automationIndicator(automation({ executorConstructed: false }));
    assert.equal(i.level, 'disabled');
    assert.match(i.detail, /SKIP_EXECUTOR_ENABLED/);
    assert.match(i.detail, /restart/);
  });

  it('the switch is off, and it says rules are still logged', () => {
    const i = automationIndicator(automation({ automationEnabled: false }));
    assert.equal(i.level, 'disabled');
    assert.match(i.detail, /evaluated and logged/);
    assert.match(i.detail, /Rules panel/);
  });

  it('⚠️ every rule is dry-run or disabled — on, and still unable to act', () => {
    // A rule set of ten dry-run rules looks busy in `Rules v#` and can skip nothing. The honest word
    // for that is off, and `idle` would wrongly suggest it is armed and waiting.
    const i = automationIndicator(automation({ automationEnabled: true, liveRules: 0 }));
    assert.equal(i.level, 'disabled');
    assert.match(i.detail, /no rule can act/);
    assert.match(i.detail, /dry-run or disabled/);
  });

  it('⚠️ the three causes give three DIFFERENT details, not one generic off', () => {
    const details = [
      automation({ executorConstructed: false }),
      automation({ automationEnabled: false }),
      automation({ liveRules: 0 }),
    ].map((s) => automationIndicator(s).detail);
    assert.equal(new Set(details).size, 3);
  });
});

describe('FC-U5-1 — where this play got to', () => {
  it('idle when armed with nothing playing, and says how many rules are live', () => {
    const i = automationIndicator(automation({ evaluation: null, liveRules: 3 }));
    assert.equal(i.level, 'idle');
    assert.match(i.detail, /3 live rule/);
  });

  it('hold while a rule waits for a fact, and says it will not hold for ever', () => {
    const i = automationIndicator(
      automation({ evaluation: { decided: false, decidedOnPartialData: false, holding: true } }),
    );
    assert.equal(i.level, 'hold');
    assert.match(i.label, /holding/i);
    assert.match(i.detail, /rest of the track/);
  });

  it('also hold while merely waiting for enrichment, with a different label', () => {
    const i = automationIndicator(
      automation({ evaluation: { decided: false, decidedOnPartialData: false, holding: false } }),
    );
    assert.equal(i.level, 'hold');
    assert.match(i.label, /Evaluating/);
  });

  it('⭐ passed-partial when the decision was taken before the facts arrived', () => {
    // ⚠️ `ok` here would hide that a fact never arrived, and this is the pair the glyph test exists
    // for: green and yellowgreen are the hardest two to tell apart.
    const i = automationIndicator(
      automation({ evaluation: { decided: true, decidedOnPartialData: true, holding: false } }),
    );
    assert.equal(i.level, 'passed-partial');
    assert.match(i.detail, /before all the facts/);
    assert.match(i.detail, /decision log/);
  });

  it('ok when it decided on complete facts', () => {
    const i = automationIndicator(
      automation({ evaluation: { decided: true, decidedOnPartialData: false, holding: false } }),
    );
    assert.equal(i.level, 'ok');
    assert.match(i.detail, /complete facts/);
  });
});

describe('⭐ the bar with automation present', () => {
  it('renders five indicators, with automation last', () => {
    const bar = statusBar({
      recording: recording(),
      rules: rules(),
      connection: 'open',
      spotify: { snapshotError: null, hasSnapshot: true },
      automation: automation(),
    });
    assert.equal(bar.indicators.length, 5);
    assert.match(bar.indicators[4]!.label, /Automation/);
  });

  it('⭐ ⚠️ a standing halt is carried by the dot', () => {
    // Changed 2026-10-04 at the user's direction. The primary screen stays visible for hours and a halt
    // stands until acknowledged, so a halt here would park a paragraph indefinitely -- noise, and a
    // hiding place for the next real fault. The DOT still says `Automation HALTED`.
    const bar = statusBar({
      recording: recording(),
      rules: rules(),
      connection: 'open',
      spotify: { snapshotError: null, hasSnapshot: true },
      automation: automation({ halt: { trigger: 'consecutive', observedCount: 3, threshold: 3 } }),
    });
    assert.match(bar.indicators[4]!.label, /HALTED/, 'but the dot is unmistakable');
    assert.equal(bar.indicators[4]!.level, 'halted');
  });
});

// ── U12 Step 14 (BR-110; frontend-components.md §1–§3) ─────────────────────────────────────────────────────────────

describe('U12: the Spotify indicator for each mode (frontend §1)', async () => {
  const { connectionActions, connectionStatusSource, localTimeMark, LOCAL_TIME_MARK, PAUSED_GLYPH, statusIndicator } = await import('../src/ui/statusBar.js');
  type View = import('../src/spotify/connection.js').ConnectionView;
  const NOW = Date.parse('2026-12-18T14:02:00.000Z');
  const UNTIL = '2026-12-18T15:34:00.000Z';
  const base: View = { mode: 'running', since: null, until: null, reason: null, saved: true, stayPausedAfterWait: false };
  const at = (view: Partial<View>, snapshotError: string | null = null) =>
    spotifyIndicator({ hasSnapshot: true, snapshotError, connection: { view: { ...base, ...view }, nowMs: NOW } });
  const mark = localTimeMark;

  // Each row of §1: mode, level, glyph, label, sentence (times marked for the browser's zone).
  const rows: [string, Partial<View>, string, string, string, string][] = [
    ['running', {}, 'ok', '●', 'Spotify', 'The last poll succeeded.'],
    ['paused', { mode: 'paused', since: '2026-12-18T14:02:00.000Z' }, 'warn', PAUSED_GLYPH, 'Spotify paused',
      `Paused by you since ${mark('2026-12-18T14:02:00.000Z')}. Nothing is being recorded.`],
    ['paused + wait', { mode: 'paused', since: '2026-12-18T14:00:00.000Z', until: UNTIL, reason: 'QUOTA_EXCEEDED', stayPausedAfterWait: true },
      'warn', PAUSED_GLYPH, 'Spotify paused', `Paused by you. Spotify's own wait ends at ${mark(UNTIL)} (quota exceeded); the app stays paused after it.`],
    ['waiting', { mode: 'waiting', since: '2026-12-18T14:00:00.000Z', until: UNTIL, reason: 'QUOTA_EXCEEDED' }, 'warn', PAUSED_GLYPH,
      'Spotify waiting', `Spotify quota exceeded; waiting until ${mark(UNTIL)} (1 h 32 min). Nothing is being recorded.`],
    ['trial', { mode: 'trial', since: '2026-12-18T14:00:00.000Z' }, 'warn', PAUSED_GLYPH, 'Spotify', "Spotify's wait has ended; trying once."],
    ['unreadable', { mode: 'unreadable' }, 'warn', PAUSED_GLYPH, 'Spotify paused', 'Paused: the pause file could not be read. Resume rewrites it.'],
    ['unsaved (waiting)', { mode: 'waiting', until: UNTIL, saved: false }, 'warn', PAUSED_GLYPH, 'Spotify paused',
      `Spotify refused requests; waiting until ${mark(UNTIL)} (1 h 32 min). Nothing is being recorded. Not saved: a restart would resume.`],
  ];
  for (const [name, view, level, glyph, label, detail] of rows) {
    it(`${name}: ${level} ${glyph} "${label}"`, () => {
      const i = at(view);
      assert.deepEqual([i.level, i.glyph, i.label, i.detail], [level, glyph, label, detail]);
      assert.equal(i.key, 'spotify', 'one key for every label, so the open detail survives a Pause');
    });
  }

  it('the paused glyph is distinct from every level glyph (colour is never the only channel)', () => {
    for (const level of ['ok', 'warn', 'fail', 'unknown'] as const) {
      assert.notEqual(PAUSED_GLYPH, spotifyIndicator({ hasSnapshot: level !== 'unknown', snapshotError: level === 'fail' ? 'x' : null }).glyph);
    }
    assert.notEqual(PAUSED_GLYPH, '◐');
  });

  it('fail stays for real errors while running; in trial a failed try is said after the sentence', () => {
    assert.equal(at({}, 'Could not reach the Spotify MCP server.').level, 'fail');
    assert.equal(at({}, 'x').key, 'spotify');
    const trial = at({ mode: 'trial' }, 'Could not reach the Spotify MCP server.');
    assert.equal(trial.level, 'warn');
    assert.match(trial.detail, /trying once\. The last try failed: Could not reach/);
  });

  it('without a connection the indicator is as before U12: no key, no buttons', () => {
    const i = spotifyIndicator({ hasSnapshot: true, snapshotError: null });
    assert.equal(i.key, undefined);
    assert.equal(i.actions, undefined);
  });

  // §2: the label says what will happen.
  for (const [name, view, labels, note] of [
    ['running', {}, ['pause:Pause Spotify'], undefined],
    ['paused', { mode: 'paused' }, ['resume:Resume Spotify'], undefined],
    ['unreadable', { mode: 'unreadable' }, ['resume:Resume Spotify'], undefined],
    ['paused + wait', { mode: 'paused', until: UNTIL, stayPausedAfterWait: true }, ['resume:Resume now'], undefined],
    ['waiting', { mode: 'waiting', until: UNTIL }, ['resume:Resume now', 'pause:Stay paused after the wait'], 'Another refusal starts a new wait.'],
    ['trial', { mode: 'trial' }, ['resume:Resume now', 'pause:Stay paused after the wait'], 'Another refusal starts a new wait.'],
  ] as [string, Partial<View>, string[], string | undefined][]) {
    it(`buttons, ${name}: ${labels.join(' · ')}`, () => {
      const i = at(view);
      assert.deepEqual(i.actions?.map((a) => `${a.action}:${a.label}`), labels);
      assert.equal(i.note, note);
      assert.deepEqual(connectionActions({ ...base, ...view }).actions.map((a) => `${a.action}:${a.label}`), labels);
    });
  }

  it('the Status light (§3): warn with the same sentence while closed; nothing while running', () => {
    assert.equal(connectionStatusSource(base, NOW), null);
    const view: View = { ...base, mode: 'paused', since: '2026-12-18T14:02:00.000Z' };
    const source = connectionStatusSource(view, NOW)!;
    assert.equal(source.level, 'warn');
    assert.equal(source.sentence, at(view).detail);
    const light = statusIndicator([source]);
    assert.equal(light.level, 'warn');
    assert.match(light.detail, /Nothing is being recorded\./);
  });

  it("public/app.js replaces the same time mark statusBar.ts writes", () => {
    const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
    const declared = /const LOCAL_TIME_MARK = (\/.+\/g);/.exec(app);
    assert.ok(declared, 'app.js no longer declares LOCAL_TIME_MARK');
    assert.equal(declared[1], LOCAL_TIME_MARK.toString(), 'the two patterns differ');
    const text = `since ${localTimeMark('2026-12-18T14:02:00.000Z')}.`;
    assert.deepEqual([...text.matchAll(new RegExp(LOCAL_TIME_MARK.source, 'g'))].map((m) => m[1]), ['2026-12-18T14:02:00.000Z']);
  });
});
