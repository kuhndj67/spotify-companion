# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ▶ Current state (2026-12-17) — Functional Design WRITTEN; awaiting the owner's approval

Plan Q1–Q12 all **A** (owner, 2026-12-17). Documents in [`functional-design/`](functional-design/):
[business-logic-model](functional-design/business-logic-model.md) ·
[business-rules](functional-design/business-rules.md) (BR-100…111) ·
[domain-entities](functional-design/domain-entities.md) ·
[frontend-components](functional-design/frontend-components.md). US-35 added (`stories.md`).

The design in one line: one `SpotifyGate` in front of the three doors (the connector, `SpotifyWebApiClient`, the
skip's `fetch`); five modes (`running`, `paused`, `waiting`, `trial`, `unreadable`) from a state file in `state/`; a
refusal at any door starts Spotify's wait (one read when the connector hides the `Retry-After`); an error or paused
tick is **not a sample** (fixes the defect below); an `observation_gap` table (schema 9) and two new close reasons.

⚖️ **For the owner at review**: the **15 s** bound after which a run of failed polls closes the play as
`observation-lost` (BR-107.3); and two additions the answers implied: the `observation-lost` close reason and
recording error runs as gaps too (BR-108), not only pauses.

**Q4 measured** on the local fallback copy (read from a copy in the scratchpad; `data/` untouched): 1,495 live plays,
2026-08-26 … 2026-10-24; no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed
poll; cause not distinguishable. Machine 2's history since 2026-10-28: **not measured** (needs a backup download).

Not yet measured, by design: the real `429` body (plan §5: the next lockout is FR-84's acceptance).

Branch: `spotify-request-budget`. Nothing built. Next after approval: NFR Requirements / NFR Design.

## Earlier

- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
