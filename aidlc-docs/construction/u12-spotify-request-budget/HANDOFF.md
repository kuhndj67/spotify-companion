# U12 — Spotify Request Budget — HANDOFF

**The single entry point for U12.** Read this, then the current stage's document.

## ✅ CLOSED 2026-12-22 (owner)

Done means *pause and resume without stopping the container, a refusal waits until Spotify's time, a pause recorded as
a gap, + live on Machine 2*. Live on Machine 2 since 2026-12-19. **Manual Pause → Resume passed live** on 2026-12-22:
the pause saved, the gate denied a request, a `paused` gap matching the pause, the play in progress closed
`observation-paused`, and the catch-up recovered the track that finished during the pause (B&T summary §8). No lockout
since the deploy at 7 s (§7). The refusal path (FR-84) has run only in the suite and on `:3011`. Its live check is
now an ongoing operations task, **issue #44**.

Owner's dispositions: the two extra rows the catch-up inserted (2417, 2418) left in place; filed as issues **#41**
(catch-up dedup against a late `played_at`), **#42** (ISRC recovery never stores the ISRC) and **#43** (the liked set
after a start while closed). IN-U12-4 step 3's wrong sentence corrected (approved text kept).

## Earlier: state on 2026-12-19 — `1.0.0-beta.11` released and live on Machine 2; live acceptance open

Record: [`../build-and-test/u12-build-and-test-summary.md`](../build-and-test/u12-build-and-test-summary.md). ✅ Q4 measured
on a read-only copy of Machine 2's history (7 rows match one missed poll: 663, 1102, 1317, 1817, 1826, 1844, 1919; no row
changed). ✅ The `:3011` rehearsal with Machine 2's archive: restore, before-change backup verified, schema 9, counts equal;
the six hand checks pass, except that the catch-up and the gap closing after Resume need a real answer (live acceptance).
`verify:down` proved the live deployment unchanged.

✅ Released: tag `v1.0.0-beta.11` on `3b7165e`, pushed by the owner 2026-12-19; image published by CI; GitHub Release
created. ✅ Deployed to Machine 2 through the deploy task (the first try hit a transient refusal from GitHub's layer
server; the second answered healthy). Before-change backup and migration 8 → 9 seen in its log (B&T summary §6).
**Next**: the live acceptance at the next real lockout. ⚠️ Still awaiting the owner: the ISRC
recovery that never stores what it fetches; the liked set after a closed start; one wrong sentence in IN-U12-4 step 3
(B&T summary §5.1).

Machine 2: `1.0.0-beta.11`, running, polling at 7 s.

📈 2026-12-22: no lockout since the deploy. Idle stretches up to 29.6 h at 7 s, no refusal, no `spotify-wait` gap
(B&T summary §7, a baseline in case it changes; not the live acceptance, which needs a real refusal).

## Earlier

- 2026-12-18: Code Generation done (16 steps), PR #38 merged by the owner.
- 2026-12-18: Code Generation plan approved (Q1 = A, Q2 = A); PR #36 (design) merged; poll on Machine 2 set to 7 s.
- 2026-12-18: Infrastructure Design written and **approved** (IN-U12-1…6).
- 2026-12-17: Infrastructure Design plan (Q1); measured that schema-8 code opens a schema-9 database and applies nothing.
- 2026-12-17: NFR Design written and **approved** (P-102…111, LC-97…109, PBT-101…110).
- 2026-12-17: NFR Design plan Q1–Q4 all A. FD approved with the 15 s bound.
- 2026-12-17: FD written and **approved** by the owner with the 15 s bound (BR-107.3). Q4 measured on the local fallback copy: no play ended in the known lockout windows; 3 rows (ids 663, 1102, 1317) match one missed poll. Machine 2 not measured.
- 2026-12-16: FD plan written (Q1–Q12). Found reading the code: nine paths, three doors; an error snapshot closes the
  play in progress as if playback stopped (`src/server.ts:584`, `src/history/PlayObserver.ts:145–150`).
