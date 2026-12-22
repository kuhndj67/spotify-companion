# U12 Infrastructure Design — Spotify Request Budget

**Unit**: U12 · **Date**: 2026-12-18 · **Plan**: [`u12-infrastructure-design-plan.md`](../../plans/u12-infrastructure-design-plan.md) — Q1 A
**Allocates**: **IN-U12-1…IN-U12-6**

No new container, port, listener, service, destination or environment variable. One file inside a mount every install
already has, one table inside the database every install already has, and fewer outbound requests.

---

## IN-U12-1 — Files inside the existing mounts

| Path (host · container) | Written by | Mount kind | Notes |
|---|---|---|---|
| `state/spotify-connection.json` · `/state/spotify-connection.json` | LC-99 | directory (`./state`) | temp-then-rename; absent on a fresh install (= `running`) |
| `data/history.db`, table `observation_gap` | LC-105, migration 9 (LC-106) | directory (`./data`) | additive; FR-76's before-change backup precedes the migration |

The path of `spotify-connection.json` is `join(dirname(AUTOMATION_STATE_PATH), 'spotify-connection.json')`, as U10's
`backup-reminder.json` and `update-check.json` are. **No new variable**: existing *App only* folders and Machine 2's
compose file are never edited by an update (FR-79), so a variable would not reach them. Measured: all four compose
files mount `./state` as a directory (`compose.verify.yaml`: `./verify-install/state`).

## IN-U12-2 — No compose change

`compose.yaml`, `compose.app.yaml`, `compose.server.yaml`, `compose.verify.yaml` are unchanged except their image
tags at the release (the version's checked copies, NFR-34). The comments that list what `./state` holds gain
`spotify-connection.json` (a comment, not configuration).

## IN-U12-3 — Rollback (measured)

On a copy of the local fallback database with migration 9 planted, today's schema-8 code ran `migrate()` →
`{"from":9,"to":9,"applied":[]}` and read all 1,639 plays. So moving Machine 2's `image:` line back to
`1.0.0-beta.10` **starts and records**. What it loses, and the release notes say so:

- it **ignores `spotify-connection.json`**: a paused or waiting app resumes polling;
- it **records no gaps**; a gap row left open is closed by the next U12 start with `end_inferred = 1` (BR-108.3);
- a `beta.11` backup **cannot be restored** into `beta.10` (the verifier's *schema not newer than this app*).

## IN-U12-4 — The rehearsal on `:3011` with Machine 2's data (Q1 = A)

1. **The owner** takes **Settings → Create backup** on Machine 2 and copies the archive to this PC, outside the
   repository's tracked tree (it holds the listening history; never committed).
2. **Q4 measured on Machine 2's history**: the archive's database is copied into the session scratchpad and read
   **read-only** with the same query as the local measurement (FD §5). The count goes to the owner before anything
   changes; U12 changes no row.
3. `npm run verify:up -- --candidate --poll-ms 5000`: the working tree as `spotify-companion:candidate` on
   `:3011`, with the **placeholder** Spotify credentials `verify:up` always writes. ⚠️ Not `--probe-credentials`: real
   credentials would poll on the **same Spotify app registration** as Machine 2 and spend the quota this unit
   protects. A placeholder's requests are refused at the token endpoint and are not this app's. *Corrected
   2026-12-22 (B&T summary §5, finding 1):* in a closed mode the poll does **not** reach a door (a paused tick is no
   request, by design), so it adds nothing to the denial counts. *"Nothing sent while paused"* is observed in two
   parts: the 5 s poll's log lines stop, and BR-111's per-door denial counts rise only from the other callers
   (Diagnostics, the liked set, the label sweep, the catch-up). *The approved text said the 5 s poll makes the
   denial counts show attempts denied, not merely absent.*
4. The archive is restored into `:3011` through its own **Restore backup**. Observed and recorded in the unit's code
   records: the before-change backup appears in `verify-install/data/backups/before-change/` and itself verifies;
   the schema is 9; play and decision counts equal the archive's.
5. The NFR Q3 hand checks (IN-U12-5).
6. `npm run verify:down`, which proves the live setup unchanged and removes the candidate image and the copy.

## IN-U12-5 — Hand checks on `:3011`

| Check | Seen as |
|---|---|
| Pause from the indicator | the indicator and Status light read *Paused by you…* in **light and dark**; `state/spotify-connection.json` written |
| Nothing sent while paused | for ≥ 5 minutes, **no** connector call, token refresh or Web API request is logged as sent; the denial counts rise per door when another caller (e.g. Diagnostics) knocks (the poll does not; step 3) |
| A pause survives a restart | `docker restart` of the verification container → still paused, zero requests before the first tick |
| A damaged file starts closed | the file truncated by hand → mode `unreadable`, the sentence shown; *Resume* rewrites it |
| Resume | the poll is attempted at once; the catch-up runs **once** (one attempt in the log); a gap row is closed |
| Diagnostics while paused | Spotify steps `skip` *"not checked: paused"*; the *Spotify connection* step shows the mode |

Spotify's wait (FR-84) is **not** exercised here: a refusal cannot be made to order, and NFR Q3 = A rejected a
fault-injection setting. It is verified in the suite against fakes, and live at the next real lockout.

## IN-U12-6 — Release and the move on Machine 2

`npm run release -- --apply --no-deploy` here (verify, build, health on `:3011`, tag `v1.0.0-beta.11`; nothing started
from `compose.yaml` on this PC). **The owner** pushes the tag (CI publishes the image), moves Machine 2's `image:` line
and restarts. Its first start: lock → before-change backup (version change and migration 8 → 9) → migrate → state
file absent → `running`. Then the live acceptance waits for the next real lockout (FD plan §5).
