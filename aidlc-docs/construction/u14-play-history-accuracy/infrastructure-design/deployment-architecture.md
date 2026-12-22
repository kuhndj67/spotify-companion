# U14 Deployment Architecture — Play History Accuracy

**Unit**: U14 · **Date**: 2026-12-22 · Design: [`infrastructure-design.md`](infrastructure-design.md)

Unchanged from U11/U12: one container on Machine 2, server mode, the sole recorder; mounts `./data`, `./state`,
`./config`, `./secrets/app`. U14 adds nothing outside `data/history.db`.

## Start of `1.0.0-beta.12` on Machine 2, in order

```
lock acquired
  → before-change backup (schema 9 → 11, beta.11 → beta.12)          U10
  → migration 10: play.isrc_lookup                                    #42
  → migration 11: remove 4 plays by identity digest; log "removed 4 of 4"   U14
  → running record: no alive_at yet → tracking_since = now            U14 (first start)
  → sign of life every 60 s                                           U14
  → gap recorder start                                                U12
  → poll, startup catch-up (now judged), label sweep (ISRCs copied, then recovered)
```

Every later start: the running record writes one `not-running` gap from the last sign of life to the start, before
the catch-up.

## What the owner sees

Nothing new on screen. In the log, once: `migrated 11: U14: … (removed 4 of 4 plays recorded in error)`; `[labels] startup sweep: …
ISRC N copied / M recovered / 0 unavailable` on the first sweep; `[backfill] …: N inserted, D already known,
C continuation(s), W watched` on each catch-up.
