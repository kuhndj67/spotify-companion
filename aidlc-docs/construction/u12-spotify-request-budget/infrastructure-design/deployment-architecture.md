# U12 Deployment Architecture — Spotify Request Budget

**Unit**: U12 · **Date**: 2026-12-18 · Details: [`infrastructure-design.md`](infrastructure-design.md)

## The installs after U12

```
 Machine 2 (the deployment, server mode, the only recorder)
 └─ compose (owner's)   https://<Machine 2>:3443 ─▶ container spotify-companion
      ./data  ──▶ /data     history.db (+ observation_gap, schema 9) · backups/
      ./state ──▶ /state    automation-state.json · update-check.json · backup-reminder.json · spotify-connection.json (new)

 This PC
 ├─ live container      STOPPED, stays stopped (a second recorder double-counts)
 ├─ verification        compose.verify.yaml   127.0.0.1:3011 ─▶ candidate image, placeholder Spotify credentials
 │                      ./verify-install/state ──▶ /state (spotify-connection.json written there during the rehearsal)
 └─ data/               the fallback copy (never deleted; measured read-only through copies only)
```

Outbound from the app container: Spotify (the connector; the Web API client; the skip), **each through the gate**;
MusicBrainz; `api.github.com` while FR-81's check is on. While paused or waiting: **no Spotify traffic at all**.

## Who talks to Spotify

| Door | Module | While `paused` / `waiting` / `unreadable` | While `trial` |
|---|---|---|---|
| 1 connector (poll, and its own token refresh) | `SpotifyMcpClient` | nothing | one poll |
| 2 Web API (enrichment, liked set, catch-up, label ISRCs, context, Diagnostics, token, the reason read) | `SpotifyWebApiClient` | only BR-103.3's one read | only that read |
| 3 skip | `SpotifyPlayerClient` | nothing (`refused / spotify-paused`) | nothing |

## First U12 deploy, in order (IN-U12-4, IN-U12-6)

```
owner: Create backup on Machine 2 ─▶ archive to this PC (untracked)
   ─▶ copy to scratchpad ─▶ Q4 count, read-only ─▶ to the owner
   ─▶ verify:up --candidate --poll-ms 5000 (:3011, placeholder credentials) ─▶ restore archive into :3011
   ─▶ observe: before-change backup · schema 9 · counts · hand checks IN-U12-5 · light and dark
   ─▶ verify:down (live unchanged)
   ─▶ release --apply --no-deploy ─▶ tag v1.0.0-beta.11
owner: push tag ─▶ CI publishes ─▶ Machine 2 image line ─▶ restart
   ─▶ lock ─▶ before-change backup (8 → 9) ─▶ migrate ─▶ no state file ─▶ running
later: the next real lockout ─▶ FR-84's live acceptance
```

## Rollback

Machine 2's `image:` line back to `1.0.0-beta.10` → it starts and records (measured on a copy), ignoring the pause file
and the gap table; a `beta.11` backup cannot be restored into it.
