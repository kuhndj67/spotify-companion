# U12 — Spotify Request Budget — Domain Entities

Names are proposals for Code Generation; the shapes and constraints are the design.

## ConnectionState (persisted: `state/spotify-connection.json`, BR-105)

| Field | Type | Meaning |
|---|---|---|
| `manualPause` | `{ since: ISO-8601 } \| null` | set by *Pause*, cleared only by *Resume* |
| `spotifyWait` | `SpotifyWait \| null` | set by a refusal (BR-103), cleared by a successful try or *Resume* |
| `version` | `1` | the file's shape, for a later change |

Missing file = both `null` (`running`). Unreadable = mode `unreadable` (not a field; derived at load).

## SpotifyWait

| Field | Type | Meaning |
|---|---|---|
| `until` | ISO-8601 UTC | the earliest moment anything is sent again (`receivedAt + Retry-After`) |
| `receivedAt` | ISO-8601 UTC | when the refusal carrying `Retry-After` was received |
| `status` | integer | HTTP status of that response (`429`) |
| `reason` | string \| null | Spotify's reason (e.g. `QUOTA_EXCEEDED`), ≤ 200 characters |
| `source` | `direct` \| `read` | from a door's own `429`, or from BR-103.3's read |

## ConnectionMode (derived, never stored; BR-101)

`running | paused | waiting | trial | unreadable`. A pure function of `ConnectionState`, the clock, whether the
trial's try has been answered, and the load result.

## GateDecision (BR-101.2)

`{ admit: true } | { admit: false; mode: ConnectionMode; sentence: string }`. Inputs: the mode, the **door**
(`connector | web-api | player`) and the **purpose** (`poll | read-reason | enrichment | liked-set | catch-up |
label-isrc | context | diagnostics | liked-refresh | skip | token`). The purpose is for the log and the per-door
counts (BR-111); only `poll` and `read-reason` change a decision.

## SpotifyPausedError

Raised by a door on a denial. Carries the mode and the sentence. Callers catch it **by type** and treat it as *not
attempted* (BR-100.4); it is never a `SpotifyApiError` and never an `McpToolError`, so no existing error handling
mistakes it for Spotify's answer.

## PauseView (on the snapshot)

A fourth `Snapshot` variant, `{ paused: PauseView }`, beside `{ playing: false }`, a track, and `{ error }`:

| Field | Type |
|---|---|
| `mode` | `paused \| waiting \| trial \| unreadable` |
| `since` | ISO-8601 |
| `until` | ISO-8601 \| null |
| `reason` | string \| null |
| `saved` | boolean (false after BR-102.3's failed write) |
| `stayPausedAfterWait` | boolean |

Every consumer that branches on the snapshot must handle it; `'error' in snapshot` checks are reviewed one by one
(the defect BR-107.2 fixes came from treating a non-track snapshot as *nothing playing*).

## ObserverInput (BR-107)

`{ kind: 'sample'; sample } | { kind: 'nothing' } | { kind: 'not-observed'; cause: 'errors' | 'paused' }`.

## CloseReason (extended)

Adds **`observation-paused`** (BR-107.4) and **`observation-lost`** (BR-107.3) to `track-change | pause-idle |
playback-stopped | app-shutdown`. `play.close_reason` is unconstrained `TEXT`, so no migration is needed for the
column; the classifier, export and reporting are checked for exhaustive handling.

## observation_gap (new table, schema version 9; BR-108)

| Column | Type | Constraint |
|---|---|---|
| `id` | INTEGER | primary key |
| `started_at` | TEXT | not null, ISO-8601 UTC |
| `ended_at` | TEXT | null while open |
| `end_inferred` | INTEGER | not null, 0/1 (BR-108.3) |
| `causes` | TEXT | not null; comma-separated, each one of `errors`, `paused`, `spotify-wait`, `unreadable-state` |
| `spotify_reason` | TEXT | null |
| `spotify_until` | TEXT | null |

Additive (BR-37.4): an older image ignores it. At most one open row at a time.

## RefusalReason (extended)

Adds **`spotify-paused`** to the skip's refusal reasons (`src/playback/types.ts`): the skip never left the app.
`skip_attempt.refused_reason` is unconstrained `TEXT`.

## Diagnostics

A new step, *Spotify connection* (`ok` when running, `warn` otherwise); existing Spotify steps report `skip` with
*"not checked: paused"* in a closed mode (the existing `skip` status).
