# U12 Build & Test — Spotify Request Budget

**Started**: 2026-12-18 (PR #38, Code Generation, merged by the owner) · **Status**: ✅ released and deployed — `1.0.0-beta.11` published (2026-12-19) and running on Machine 2; the live
acceptance (Spotify's wait, and the catch-up after Resume) waits for the next real lockout · Branch
`u12-build-and-test`

Times are UTC. The rehearsal ran 2026-12-19 02:38Z → 02:55Z (the evening of 2026-12-18 in local time).

---

## 1. CI — ✅

PR #38 merged to `main` (`3b7165e`) with every required check green: Typecheck, test, smoke, knip, build · Container
image builds · Secret scan.

## 2. Q4 on Machine 2's history (IN-U12-4 step 2) — measured, reported to the owner, no row changed

The owner took **Settings → Create backup** on Machine 2 and kept the archive outside the repository
(`spotify-backup-20261219T023526Z.tar.gz`; taken 02:35:25Z, app `1.0.0-beta.10`, schema 8, 2,251 plays). Its
`history.db` was extracted into the session scratchpad. The extracted file's SHA-256 matched the manifest, and it was
read **read-only** with the same query as the local measurement (FD §5). As a control, the query was first run on a
copy of `data/` here, and it reproduced the earlier result: 1,495 live plays; ids 663, 1102 and 1317.

| | Machine 2 |
|---|---|
| Live plays | 2,032 (2026-08-26T14:07Z → 2026-12-19T02:35Z) |
| By close reason | track-change 1,846 · playback-stopped 75 · pause-idle 69 · app-shutdown 42 |
| Same-track continuation after a stopped/idle close | 49, of which 12 had a last sample `playing` (outcomes: unknown 9, completed 3) |
| **Match one missed poll** (gap ≈ progress gap ≈ 6 s) | **7**: 663, 1102, 1317 (known), and **1817, 1826, 1844** (2026-11-13, 14:36–15:51Z), **1919** (2026-11-19 16:40Z). All `unknown` |
| Overnight gaps with progress barely moved | 5 (ids 59, 209, 448, 539, 584): genuine pauses, not missed polls |

No play ended inside the 2026-10 lockout windows; those windows belonged to this PC's recorder. Machine 2's lockout
times were not given, so no window count was made. The three rows on 2026-11-13 within 75 minutes **may** mark an
episode of errors there; that is an inference, not a measurement.

## 3. Rehearsal on `:3011` with Machine 2's history (IN-U12-4 steps 3–6) — ✅

`npm run verify:up -- --candidate --poll-ms 5000` built the merged tree as `spotify-companion:candidate` with the
**placeholder** credentials (never `--probe-credentials`). For the upload, the archive was copied into the gitignored
`verify-install/upload/`, because the browser tool reads only inside the workspace. The copy was deleted before
`verify:down`.

| # | Check | Result |
|---|---|---|
| 1 | Restore through `:3011`'s own **Restore backup** | ✅ The comparison showed 2,251 plays · 2,548 decisions · v8 (backup) against 0 · 0 · v9 (install). Rules left unticked. Confirmed with the typed word |
| 2 | The startup sequence, from the log | ✅ *A restore was staged, shutting down* → *applied at startup: 2251 plays* → **before-change backup kept** (`migration 8→9 · version 1.0.0-beta.10→1.0.0-beta.11`, 4.0 MB, 2.3 s) → *History … (schema v9)* |
| 3 | The before-change backup verifies | ✅ A copy, extracted: `db:restore --verify-only` → sha256, integrity, schema v8 and every count and max(id) match its manifest (2,251 plays, 2,548 decisions); *VERIFIED RESTORABLE* |
| 4 | Schema and counts after the restore | ✅ A copy of the live database (with its WAL): schema 9, **2,251 plays, 2,548 decisions**, 129,226 observations, equal to the archive |
| 5 | `npm run verify:down` | ✅ *Removed. The live deployment is unchanged* (same container, start time, restart count, image and health); no `verify-install/` left |

## 4. Hand checks (IN-U12-5)

| Check | Result |
|---|---|
| **Pause from the indicator** | ✅ 02:41:24Z: the gate logged `running → paused (pause)`; `state/spotify-connection.json` written (`manualPause.since`). The indicator reads *⏸ Spotify paused*; the detail reads *Paused by you since 09:41 PM. Nothing is being recorded.* in the reader's local time, with *Resume Spotify*. The Status light shows warn with the same sentence; the main panel reads *SPOTIFY PAUSED: NOTHING IS BEING RECORDED*. Light and dark: the same colours in both, because the bar is near-black in both schemes by design (U4; `statusBarContrast.test.ts`) |
| **Nothing sent while paused** | ✅ with one correction to the design's wording (§5.1). Before the pause, a failed poll logged a line every 5 s. For **5 min 43 s** after it there were **none**, and no denial either: nothing knocked at a door. Then Diagnostics was run three times while paused. The log showed per-door denials rising: connector 1 → 3, web-api 1 → 4 since start, with each line's *denied N* adding up to the total |
| **A pause survives a restart** | ✅ `docker restart` → *starting paused*; `GET /api/spotify-connection` → `paused`, same `since`; no poll in the log. The startup catch-up ran and stopped at the local credential check, before the gate (§5.2): nothing was sent |
| **A damaged file starts closed** | ✅ File truncated to 40 bytes, `docker restart` → *starting unreadable (… invalid JSON …)*; the indicator and Status light read *Paused: the pause file could not be read. Resume rewrites it.* *Resume* → `unreadable → running (resume)`; the file was rewritten whole (`manualPause: null, spotifyWait: null`) |
| **Resume** | ◐ Partly observable. The poll was attempted **117 ms** after Resume (02:50:58.717 → .834), then every 5 s. The catch-up and the closing of the gap row need a poll that **answers**, which placeholder credentials cannot produce; neither happened, correctly, and the open gap took the cause `errors`. They are covered by the suite (Step 12) and wait for the live acceptance |
| **Diagnostics while paused** | ✅ *Spotify connection* ◐ with the mode's sentence (UTC). *MCP getNowPlaying* is skip, *"Not checked: the Spotify connection is paused"*. With the placeholder file, three Web API steps failed on its missing fields first (§5.2). With a **fake but complete** credentials file (fake values, still paused), all four Spotify steps showed that skip. The example file was copied back (`cmp` equal) before anything resumed |

Also seen:
- **Gap rows over the session.** Errors from startup: `errors` → `errors,paused`, closed at the first restart's
  shutdown. Then `paused`, closed at the second. Then `unreadable-state` → `unreadable-state,errors`, still open
  because nothing answered.
- **Keyboard.** Pause and Resume were pressed with real key events. In both cases focus fell back to the indicator
  when the pressed button gave way to its opposite, and it stayed there across a 5 s tick, with the detail open.

## 5. Findings

1. **The infrastructure design's rationale for the 5 s poll is wrong about the poll.** IN-U12-4 step 3 says the 5 s
   poll makes the per-door denial counts show attempts denied. In closed modes the poll loop does **not** knock: it
   returns `'paused'` before any door (Step 11, by design, so a paused tick is no request). Denials come only from
   the other callers: Diagnostics, the liked set, the label sweep and the catch-up. *"Nothing sent"* was observed as
   the polls' absence, and the denial counts as a separate observation through Diagnostics. The code is right; the
   sentence in the design is not. *Corrected 2026-12-22 in IN-U12-4 step 3 and the IN-U12-5 row (approved text kept there).*
2. **A local credential check runs before the gate** (`webApiClient` reads and checks the file, then calls `admit`).
   With a broken file, a closed gate shows *missing clientId…*, not *not attempted*. Nothing is sent either way, and
   the gate is asked immediately before `fetch`, as designed. Only the wording differs.
3. **Pre-existing, minor**: after the automatic restart that finishes a restore, Settings' *Automatic backups* line
   still read *before a change: none yet* until the page refreshed its status (the API already reported count 1).
   Diagnostics' *Listening history* says *0 gap(s)*: it counts U3's `recording_gap`, not `observation_gap`.
4. **Not exercised here**, as planned: Spotify's wait (FR-84), *Stay paused after the wait* with a real refusal, and
   the live catch-up after Resume. They wait for the live acceptance at the next real lockout.

## 6. Release (IN-U12-6)

✅ 2026-12-18, on the owner's go-ahead (*"push the branch and open the PR, then run the release"*): `npm run release --
--apply --no-deploy` from `main` at `3b7165e` (the merge of PR #38; v1.0.0-beta.10 also sits on a `main` merge commit).
verify 2,167 pass, 0 fail; `spotify-companion:1.0.0-beta.11` built; healthy on the verification install; `verify:down`
proved the live deployment unchanged; annotated tag `v1.0.0-beta.11` on `3b7165e`, **not pushed**. Nothing started here.

**Published** (2026-12-19): the owner pushed `v1.0.0-beta.11` (the release-tags ruleset let the owner through, as
designed). The tag's CI run passed all four jobs, including *Publish image*. `ghcr.io/kuhndj67/spotify-companion:1.0.0-beta.11`
can be pulled without a login. The GitHub Release `1.0.0-beta.11` (pre-release) was created from the drafted notes, with
the same upgrade and image lines as beta.10. PR #39 (these records) was merged by the owner.

⚠️ The image's format changed with no change to `ci.yml`. beta.10 was one Docker v2 manifest; beta.11 is an OCI index
with a provenance attestation (`unknown/unknown`), most likely from a newer Docker on GitHub's runners. Docker 24.0.2 on
Machine 2 reads it.

**Deployed on Machine 2** (owner: *"create the release and send deploy to Machine 2"*):

| When (UTC) | Request | Answer |
|---|---|---|
| 15:16:03 | `deploy 1.0.0-beta.11` | `exit=1`, *could not pull*; still beta.10, running, healthy, `image:` line unchanged |
| — | the owner, on Machine 2 | `docker pull` refused at the layer download: `dial tcp [2606:50c0:8000::154]:443: connect: connection refused` (IPv6, GitHub's range), after the manifest had been read. Then `curl -4` and `curl -6` to `pkg-containers.githubusercontent.com` both answered (400), and a retried pull completed: a transient refusal, not the image's format and not Machine 2's IPv6 |
| 15:28:23 | `deploy 1.0.0-beta.11` (sent during the owner's retry; its helper was stopped mid-wait, and the answer was read from `result.<id>`) | `exit=0`, running, healthy, `ghcr.io/kuhndj67/spotify-companion:1.0.0-beta.11`, poll 7 s |

The app's log on that start, in order: lock acquired → **before-change backup kept** (`migration 8→9 · version
1.0.0-beta.10→1.0.0-beta.11`, 4.0 MB, 2.8 s) → schema v9, *migrated 9* → listening (no pause file, so `running`, and
nothing logged by the gate) → catch-up *1 inserted, 49 already known*. No error.

**Live acceptance**: the manual Pause → Resume half passed live on 2026-12-22 (§8). The refusal half (at the next real
lockout, the indicator shows Spotify's wait in local time, nothing is sent until it ends, one try follows, and the
catch-up runs once after the first answered poll and closes the gap) moved to an ongoing operations task, issue #44,
when the owner closed U12.

## 7. Live observation after release: no lockout at 7 s (2026-12-19 → 2026-12-22)

Recorded on the owner's report (2026-12-22: *"the new timeouts seem to be doing better with Spotify. Several extended
pauses without having Spotify lock the api"*), kept as a baseline in case Spotify's behaviour changes. This is **not**
the live acceptance in §6: no refusal arrived, so the gate's wait, its single retry and the catch-up after Resume were
never exercised.

**Sources**, all read-only:
- Machine 2's container log: `npm run deploy:remote -- logs` at 2026-12-22T15:08Z (`running`, `healthy`, `1.0.0-beta.11`,
  `poll_ms=7000`). The task returns the last 200 lines with no timestamps. They begin at play 2334
  (2026-12-20T23:49Z), so the log covers 2026-12-20T23:49Z → 2026-12-22T15:08Z.
- Machine 2's scheduled backup `spotify-backup-20261221T201301Z.tar.gz` (app `1.0.0-beta.11`, schema 9), copied off the
  share into the session scratchpad. Its `history.db` SHA-256 matched the manifest, and it was opened read-only. It
  covers the deploy (2026-12-19T15:28Z) → 2026-12-21T20:13Z.
- `U:/companion-server/state/`: there is no `spotify-connection.json`, so no pause or wait is in force now.

**What was seen**

| | |
|---|---|
| Rate limiting | **None.** No `Spotify is limiting this app` line in the log window. No `observation_gap` with cause `spotify-wait` since migration 9 |
| Gaps in observation | **One**: 2026-12-21T16:56:23Z → 16:56:41Z (17.7 s), cause `errors`. It matches the log's one `[now-playing] Spotify returned an error: Error getting current track: fetch failed` (a network failure, not a refusal). It fell inside an idle stretch, so the recorder does record gaps while nothing plays: absent `spotify-wait` rows are a negative that could have been positive |
| Plays (deploy → backup) | 111 live, 0 backfilled. Closes: track-change 99, playback-stopped 9, pause-idle 3 |
| Idle stretches (nothing playing, polling continued) | 2026-12-19T15:28Z → 16:26Z (≈ 1 h, after the deploy) · **2026-12-19T17:24:54Z → 2026-12-20T23:03:01Z (29.6 h)** · 2026-12-21T01:25:44Z → 04:15:53Z (2.8 h) · from 2026-12-21T06:22:15Z: at least 13.8 h to the backup. The log then shows a long run of token refreshes with no track decision, so it probably ran on well into 2026-12-22. Its end was not measured |
| Token refreshes | Every few lines, all `refreshed successfully` |

**Request volume, counted from the code, not measured.** The poll loop has no idle back-off. One poll is one
`GET /me/player` every `POLL_INTERVAL_MS` whether anything plays or not (`src/nowPlayingService.ts`; `src/pollBackoff.ts`
slows it only after a rate-limit refusal). At 7 s that is about 514 an hour. The 29.6 h stretch alone was about 15,000
polls, and deploy → backup (52.75 h) about 27,000, plus enrichment and token calls.

**Compared with before** (audit 2026-10-29, 2026-12-16, 2026-12-18): Machine 2's *running* container polled at **3 s**
(about 1,200 an hour) through every earlier lockout. The 2026-10-29 lockout came after one overnight idle run and was
the hours-long `QUOTA_EXCEEDED` quota (`Retry-After: 5923`). The owner's 5 s edit of 2026-10-30 never reached the
container. The 7 s set on 2026-12-18 first took effect at this deploy, so the change is 3 s → 7 s (about 43% of the
earlier request rate).

**What this does and does not show.** The observation fits a quota that 3 s exceeded and 7 s does not. It does not
prove that: there was one change and no control, Spotify's quota is undocumented and may itself have moved, and the
earlier lockouts were not counted per window. Spotify's threshold is unknown. All we can say is that it lies above
about 514 requests an hour sustained for 30 h.

**If lockouts return**, compare against this baseline first:
- `poll_ms` in `npm run deploy:remote -- status`: it must still be 7000 (the 3 s surprise came from a compose edit that never reached the container).
- Whether another caller shares the Spotify app registration (the 2026-10-22/23 lockouts coincided with a walk environment on the same app).
- The refusal's reason and `Retry-After`: a `spotify-wait` gap now records both (`observation_gap.spotify_reason`, `spotify_until`).
- The length of the idle run before it. Issue #35 (a slower idle poll) is the filed lever.

## 8. Live test on Machine 2: manual Pause → Resume (2026-12-22) — ✅ pass

The owner, on Machine 2's page, with music playing throughout: **Pause** at 15:18:22Z, about 5 minutes with one whole
track finishing, **Resume**, then **Settings → Create backup** (`spotify-backup-20261222T152507Z.tar.gz`, app
`1.0.0-beta.11`, schema 9; its `history.db` SHA-256 matched the manifest; read read-only from a copy). Each check was
set up so that it could come out positive: a track finishing during the pause gives the catch-up something to recover.

| Check | Seen |
|---|---|
| Pause saved | `state/spotify-connection.json` read over the share while paused: `manualPause.since` 2026-12-22T15:18:22.202Z, `spotifyWait` null. After Resume: `manualPause` null |
| Gate | log: `running → paused (pause)`; `denied 1 request(s) at web-api (paused; latest: liked-set)`; `paused → running (resume)`. No Spotify error while paused |
| Gap | `observation_gap` 2: cause `paused`, 15:18:22.202Z → 15:23:37.541Z, `end_inferred` 0. It starts at the pause's own instant |
| Play in progress at Pause | play 2416 closed `observation-paused`, ended 15:18:19Z (its last sample before the pause; BR-107.4) |
| Catch-up after Resume | log: `[backfill] after the pause: 3 inserted, 47 already known`. One is the track that finished during the pause: play 2419, `backfilled`, 15:18:44Z → 15:22:28Z |
| After Resume | the next track was evaluated by the rules as usual |

**The other two inserted plays are not U12's.** Spotify's recently-played list gave two tracks the **same**
`played_at`, 2026-12-21T07:11:29.410Z. That is 59 minutes after the live record of the first (play 2409, completed,
ended 06:12:13Z). The second (play 2410) sat at 0 s progress, paused, and never played. The catch-up's dedup matches
only an end near `played_at`, so it inserted a duplicate (2418) and a play that never happened (2417). No catch-up had
run between them and this one. That Spotify stamped them late in one batch is inferred, not probed. Owner: **rows
left in place** (`backfilled`, outcome `unknown`, 0 observations); the dedup filed as issue #41. U12 makes this more
frequent, because the catch-up now also runs after every Resume.

Not covered by this test: Spotify's own wait (FR-84), *Stay paused after the wait* with a real refusal, and the
`trial` poll. Issue #44.

