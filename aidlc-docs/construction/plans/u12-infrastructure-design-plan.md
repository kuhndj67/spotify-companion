# Infrastructure Design Plan — U12: Spotify Request Budget

**Date**: 2026-12-17 · **Stage**: CONSTRUCTION — Infrastructure Design, Unit U12
**Status**: Q1 = **A** (owner, 2026-12-18). Deliverables written: `infrastructure-design/infrastructure-design.md` (**IN-U12-1…6**) and `deployment-architecture.md`; ✅ **Infrastructure Design APPROVED** (owner, 2026-12-18).
**Workspace root**: `D:/Software/Spotify` · **Project type**: Brownfield
**Inputs**: U12 FD (approved 2026-12-17) BR-100…111 · U12 NFR Design (approved 2026-12-17) P-102…111, LC-97…109,
PBT-101…110 · U10 infrastructure (FR-76 before-change backup, the `:3011` verification install) · U11 (Machine 2 is
the deployment and the only recorder)

---

## 1. What maps where

| Logical component | Infrastructure | Settled by |
|---|---|---|
| LC-99 connection state | `state/spotify-connection.json` · `/state/spotify-connection.json`, in the existing `./state` **directory** mount; its path is **derived** from the automation state file's folder, as U10's `backup-reminder.json` and `update-check.json` are (`src/server.ts:712–718`). **No new environment variable** | precedent; §2 |
| LC-105/106 gap table, migration 9 | The history database in `./data`; FR-76 takes a before-change backup before migration 9 runs | NFR Q2 = A |
| LC-97/98/100–104/107 | The app process; no new process | NFR |
| LC-108 routes, indicator | `public/` served by the app | FD frontend |
| LC-109 structural guard | the test suite (CI's *Typecheck, test, smoke, knip, build*) | NFR Q1 = A |

**Categories with nothing to decide** (rule Step 3 asks each to be justified):
- **Compute and scaling**: unchanged; one container, one user. The gate adds no work; while paused the app does less.
- **Storage**: one small JSON file in `state/`; one table in the existing database (one row per interruption).
- **Messaging**: none.
- **Networking**: no new listener, port or destination. BR-103.3's read goes to `api.spotify.com`, already used.
  The net effect is **fewer** outbound requests.
- **Monitoring**: the Spotify indicator, the Status light, Diagnostics, and BR-111's log lines (`docker logs` as
  today). No external monitoring (single user).
- **Shared infrastructure**: none. No `shared-infrastructure.md`.

## 2. Facts measured for this plan — 2026-12-17

| | |
|---|---|
| **Every compose file mounts `./state` as a directory** | `compose.yaml`, `compose.app.yaml`, `compose.server.yaml`: `./state:/state:rw`; `compose.verify.yaml`: `./verify-install/state:/state:rw`. A new file there can be written by rename (U9 measured `EBUSY` only on a single-file mount) |
| ⚠️ **Existing installs keep their compose file** | The *App only* `update` rewrites only the `image:` line (FR-79), and Machine 2's compose file is the owner's. A new variable would never reach them; deriving the path from `AUTOMATION_STATE_PATH`'s folder needs none |
| **An older app opens a version-9 database** | **Measured** on a copy of the local fallback database (scratchpad; `data/` only read): with migration 9's table and `schema_version` row planted, today's code (version 8) ran `migrate()` → `{"from":9,"to":9,"applied":[]}` and read all 1,639 plays. So a rollback to `1.0.0-beta.10` starts and records. ⚠️ It **ignores** the gap table and `spotify-connection.json`: a rolled-back app polls even if the owner had paused it, and records no gaps |
| **A newer backup is refused by an older app** | The backup verifier's *schema not newer than this app* check (`src/backup/verifier.ts`): a `1.0.0-beta.11` backup cannot be restored into `1.0.0-beta.10`. Existing behaviour, unchanged |
| **The verifier learns tables from the migrations** | `knownSchemaNames()` runs every migration in memory, so `observation_gap` is accepted with no verifier change |

## 3. Question

### Q1 — Deployment — The first U12 start on Machine 2

The first start migrates the owner's database (8 → 9) and reads a state file that does not yet exist (→ `running`).
FR-76 takes a before-change backup first. Machine 2's history since 2026-10-28 has also never been measured for the
error-tick defect (FD, Q4).

| | Option |
|---|---|
| **A** | ⭐ **Rehearse on `:3011` first, with Machine 2's data.** The owner takes **Settings → Create backup** on Machine 2 and copies the archive here. (1) The Q4 measurement runs read-only on a copy of it (the count goes to the owner before anything is changed). (2) `verify:up --candidate` runs the working tree; the archive is restored into `:3011` through its own *Restore backup*; observed: the before-change backup appears and itself restores, the schema is 9, play counts equal the archive's, and the NFR Q3 hand checks run there (pause → zero requests → restart → still paused → resume → one catch-up). (3) Then the release, and the owner moves Machine 2's `image:` line |
| **B** | **Release directly**: U12's before-change backup protects the first start; the Q4 measurement on Machine 2 is skipped or done later |

[Answer]: **A** (owner, 2026-12-18: *"rehearse on :3011 with a Machine 2 backup, write the infrastructure design"*). The rehearsal runs on **placeholder** credentials with `--poll-ms 5000` (IN-U12-4): real credentials would spend Machine 2's quota.

## 4. Decisions stated here, not asked

- **No compose change**, in any of the four files. No new variable, mount, port or service.
- **Documents** updated at Code Generation: what `state/` holds (INSTALL-APP, INSTALL-SERVER, INSTALL-DEV and the
  compose comments that list it), CONTRIBUTING's lockout section (pause instead of stopping the container), and the
  release notes, which say: **rolling back to `1.0.0-beta.10` ignores a pause** (it polls) and records no gaps
  (measured, §2), and a `beta.11` backup cannot be restored into `beta.10`.
- **Version**: the next pre-release, `1.0.0-beta.11`, through `npm run release -- --apply --no-deploy` here; the tag
  push and Machine 2's `image:` line are the owner's.

## 5. Plan: after the answer

- [x] Collect Q1
- [x] `construction/u12-spotify-request-budget/infrastructure-design/infrastructure-design.md` (**IN-U12-1…**) and `deployment-architecture.md`
- [ ] `HANDOFF.md`, `aidlc-state.md`, `audit.md` updated; completion message; owner approval
