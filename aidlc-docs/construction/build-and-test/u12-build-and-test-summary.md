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
   sentence in the design is not. Not changed here.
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

**Live acceptance, open**: at the next real lockout, the indicator shows Spotify's wait in local time, nothing is sent
until it ends, one try follows, and the catch-up runs once after the first answered poll and closes the gap.
