# U12 — Spotify Request Budget — Frontend Components

The primary screen stays clean: state is a compact indicator, controls live in its detail (owner's standing
preference). Every meaning is decided in `src/ui/statusBar.ts` (tested) and arrives pre-derived on the snapshot;
`public/app.js` only paints it. **Check both colour schemes** (the dev browser is dark; issue #14 hid in light).

## 1. The Spotify indicator

| Mode | Level | Glyph | Label | Detail sentence |
|---|---|---|---|---|
| `running` | `ok` (as today) | as today | Spotify | *The last poll succeeded.* |
| `paused` | `warn` | ⏸ (distinct from ok and fail) | Spotify paused | *Paused by you since 14:02. Nothing is being recorded.* |
| `paused` + wait | `warn` | ⏸ | Spotify paused | *Paused by you. Spotify's own wait ends at 15:34 (quota exceeded); the app stays paused after it.* |
| `waiting` | `warn` | ⏸ | Spotify waiting | *Spotify quota exceeded; waiting until 15:34 (1 h 32 min). Nothing is being recorded.* |
| `trial` | `warn` | ⏸ | Spotify | *Spotify's wait has ended; trying once.* |
| `unreadable` | `warn` | ⏸ | Spotify paused | *Paused: the pause file could not be read. Resume rewrites it.* |
| any, unsaved | `warn` | ⏸ | Spotify paused | the sentence + *Not saved: a restart would resume.* |

Times are shown in the browser's local time with the remaining duration; the `title`/`aria-label` carries the full
sentence (`"Spotify paused: warn. Paused by you since …"`), as the existing indicators do.

## 2. The buttons (in the indicator's detail; Q11 = A)

The detail line gains a button row, shown only while the detail is open. **The label says what will happen**:

| Mode | Buttons |
|---|---|
| `running` | **Pause Spotify** |
| `paused`, `unreadable` | **Resume Spotify** |
| `waiting`, `trial` | **Resume now** (with one line: *"Another refusal starts a new wait."*) · **Stay paused after the wait** |
| `paused` + wait | **Resume now** |

- No confirmation dialog (reversible). The button is disabled while its request is in flight; the result arrives
  as the next snapshot (the indicator repaints), and a failure shows the route's sentence in the detail.
- Calls `POST /api/spotify-connection` with `{"action":"pause"}` or `{"action":"resume"}`. *Stay paused after the
  wait* is `pause`.
- Keyboard: reachable by Tab from the open detail; Enter/Space activate; focus stays on the indicator after a
  repaint. The detail region is `aria-live="polite"` so the new sentence is announced.

## 3. The Status light

At `warn` in any closed mode, with the indicator's sentence among its causes (the existing
`statusIndicator(sources)` join). No change to how `fail` outranks `warn`.

## 4. Diagnostics

- A **Spotify connection** step first: mode, since, until, reason, and the same buttons.
- Every step that would reach Spotify (token refresh, `GET /me`, the connector call, the track lookup) shows
  `skip`, *"not checked: paused"* (or *waiting*), and sends nothing.

## 5. API used

| Route | Purpose |
|---|---|
| `GET /api/spotify-connection` | the mode, the state and the sentence (Diagnostics opens with it) |
| `POST /api/spotify-connection` | `pause` / `resume` (BR-102.4); `200` with the new state, `503` with the state read back when *Resume* could not be saved |
| WebSocket snapshot | the `paused` variant and the pre-derived indicator, every tick (no polling from the page) |
