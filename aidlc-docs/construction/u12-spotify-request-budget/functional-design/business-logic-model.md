# U12 — Spotify Request Budget — Business Logic Model

**Inputs**: FR-83…85 (`requirements.md` §3.11) · FD plan Q1–Q12 (all **A**, owner 2026-12-17) · Requirements
Questions 38–40 · NFR-17 (`src/pollBackoff.ts`) · U5 (the skip, P-30, BR-43.5) · U7 (`NowPlayingService.pause()`,
P-49). Rules are in [`business-rules.md`](business-rules.md) (BR-100…BR-111); entities in
[`domain-entities.md`](domain-entities.md); the screen in [`frontend-components.md`](frontend-components.md).

> **One promise in three clauses**: while the connection is not running, **the app sends Spotify nothing**;
> everything else keeps working; and **the history says it was not watching**, never that nothing played.

---

## 1. The gate and its three doors

Today nine features reach Spotify through three network doors (plan §2). U12 puts **one gate** in front of all
three. Every request asks the gate first; the gate answers from the connection state alone.

```
   poll ─────────────► [door 1] connector call (SpotifyMcpClient.#callToolText) ─┐  (the connector refreshes
                                                                                   │   its own token inside it)
   enrichment ────┐                                                                │
   liked set ─────┤                                                                │
   catch-up ──────┤                                                                │
   label ISRCs ───┼──► [door 2] SpotifyWebApiClient.get + getAccessToken ─────────┼──► SpotifyGate.admit(door, purpose)
   context ───────┤                                                                │        │
   Diagnostics ───┤                                                                │        ├─ admit   → the request is sent
   liked refresh ─┘                                                                │        └─ deny    → SpotifyPausedError,
                                                                                   │                     nothing sent
   skip (U5) ────────► [door 3] SpotifyPlayerClient's own fetch ──────────────────┘
```

- A **denied** request never leaves the process and is **not a Spotify answer**: each caller treats it as *not
  attempted* (BR-100.4). No cache records a failure, no label row becomes `error`, the liked set keeps its last
  value, a queued skip is refused with `spotify-paused`.
- **MusicBrainz and the update check are not Spotify** and keep running (Q1 = A). The label sweep skips only its
  Spotify ISRC lookup; those rows stay pending and are retried after resume.
- A structural test (BR-100.3) fails if any module under `src/` other than the three doors names a Spotify host,
  and is **seen to fail** on a planted bypass.

## 2. The connection state

Two independent facts, persisted together in `state/spotify-connection.json` (Q40 = A):

| Fact | Set by | Cleared by |
|---|---|---|
| **Manual pause** (`since`) | the owner: *Pause Spotify* (also *Stay paused after the wait*) | the owner: *Resume Spotify* / *Resume now* |
| **Spotify's wait** (`until`, reason, status, read at) | a refusal (BR-103) | `until` passing **and** the one try succeeding (BR-104), or *Resume now* |

From those and the clock, the gate is in exactly one **mode** (⚙️ `connectionMode(state, now)`, BR-101):

| Mode | When | Doors |
|---|---|---|
| `running` | no manual pause, no wait | all open |
| `paused` | manual pause (with or without a wait) | all closed |
| `waiting` | no manual pause, a wait with `until` in the future | all closed |
| `trial` | no manual pause, a wait whose `until` has passed, its one try not yet answered | **only the poll** |
| `unreadable` | the state file could not be read at startup (Q9 = A) | all closed, until *Resume* rewrites the file |

### Transitions

```
                 Pause                         refusal (BR-103)
   running ───────────────► paused     running ─────────────────► waiting
   paused  ───────────────► running    waiting ──(until passes)──► trial
              Resume                   trial ──(poll answers)────► running   (+ catch-up, BR-109)
                                       trial ──(poll refused)────► waiting   (a new read, a new until)
   waiting ──Pause ("Stay paused after the wait")──► paused (the wait is kept and shown; at expiry still paused)
   waiting ──Resume now──► running     (the wait is cleared; the next refusal starts a new one)
   paused  ──Resume─────► running     (any wait cleared too: Resume always means "talk to Spotify now")
   unreadable ──Resume──► running     (the file is rewritten first)
   restart: the file is read before the first request; a past `until` starts in `trial`
```

- **Resume** clears both facts, so *Resume now* during a wait and *Resume* after a manual pause are one action
  (Q39 = X: the button overrides Spotify's timer).
- **Pause** during a wait adds the manual fact and keeps the wait: the indicator shows both, and when the wait ends
  the app stays paused (the other direction of the override).

## 3. Spotify's wait (FR-84)

```
 a refusal at any door (Q7 = A)
   │
   ├─ a direct 429 (door 2 or 3) carrying Retry-After ─────────► wait until (now + Retry-After), reason from the body
   │                                                              if it parses (no extra request)
   │
   └─ the connector's text refusal (door 1; no status, no Retry-After)
         │   one read, through the gate's single "read the reason" admission (BR-103.3):
         │   GET /me/player/currently-playing (Q8 = A)
         ├─ 429 + Retry-After ─────► wait until (read at + Retry-After), with its reason
         ├─ 200 / 204 ─────────────► no wait: Spotify is answering; the poll returns to its interval
         └─ anything else ─────────► no wait: NFR-17's schedule (30 s … 10 min) applies to the poll, as today
```

- **At most one extra request per refusal**, and none while a read is in flight or a wait is in force.
- A `429` **without** `Retry-After`, from any door, changes nothing beyond today: the poll follows NFR-17; the other
  doors fail as they do now.
- The wait is **never shorter** than `Retry-After`, and is honoured however long it is (the owner can override).

## 4. The poll while the gate is closed

`NowPlayingService`'s loop keeps its cadence (the base interval) but, while the mode is not `running` or `trial`,
**makes no call**: each tick publishes a **paused snapshot** (`{ paused: PauseView }`), so the WebSocket, the status
bar and the tick consumers keep a heartbeat. U7's `pause()`/`resume()` (a quiesce around a credentials write) is
unchanged and composes with it: after U7's `resume()`, the first poll still asks the gate.

## 5. What the history sees (FR-85, Q3–Q5)

Each tick becomes one of three **observer inputs** (⚙️ `observerInput(snapshot)`, BR-107):

| Snapshot | Observer input | Effect on the play in progress |
|---|---|---|
| a track | `sample` | appended to the trail (as today) |
| nothing playing (Spotify **answered** with nothing) | `nothing` | closed `playback-stopped` / `pause-idle` (as today) |
| an **error** | `not-observed (errors)` | **kept open**; the trail simply has a gap. If no sample arrives for **15 s** (approved 2026-12-17), closed `observation-lost` at its last sample |
| **paused** (any closed mode) | `not-observed (paused)` | closed `observation-paused` at its last sample, on the first paused tick |

This **fixes the defect** found for the plan (an error was read as *nothing playing*). Measured on the local
fallback copy (2026-08-26 … 2026-10-24, 1,495 live plays): no play ended inside the known lockout windows; **3 plays**
(ids 663, 1102, 1317) show the signature of one missed poll (closed `playback-stopped` while playing, the same track
continuing 6 s later); all 3 are `unknown`. Their cause cannot be told from the database. Machine 2's history since
2026-10-28 is not measured. No row is changed by U12 (Q4 = A).

**The gap record.** One `observation_gap` row per continuous interval in which the app was not observing (BR-108):
from the last observation before it to the first after it, with the causes seen during it (`errors`, `paused`,
`spotify-wait`, `unreadable-state`) and Spotify's reason if any. *Nothing playing* is an observation and ends a gap.
The export's `coverage` block lists the gaps; backups carry them (they are in the database).

**After resume** (Q6 = A): when the gate moves to `running` from a closed mode and the first poll has answered, the
recently-played catch-up runs **once** (one request); plays from the gap are recovered as `not-observed`, as at
startup.

## 6. What the owner sees

- **Spotify indicator** (`warn`, its own glyph): *"Paused by you since 14:02. Nothing is being recorded."* /
  *"Spotify quota exceeded; waiting until 15:34 (1 h 32 min). Nothing is being recorded."* Its detail carries the
  buttons (Q11 = A).
- **Status light**: `warn` with the same sentence (Q10 = A).
- **Diagnostics**: each Spotify step `skip`, *"not checked: paused"*; a *Spotify connection* step states the mode,
  since when, until when, and why (Q2 = A); the same buttons.

## 7. Out of U12

Idle and client-aware polling (#35) · recording container downtime as a gap (Q5's option B) · re-classifying the 3
measured rows (Q4) · shading gaps in the reporting views (the reporting build may copy the table; no chart changes).
