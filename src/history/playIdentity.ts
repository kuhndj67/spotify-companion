/**
 * A play's identity digest (U14, LC-114; BR-115). Deterministic: a function of the
 * row alone. Not in `test/purity.test.ts`'s list only because it imports `node:crypto` for the hash.
 *
 * Migration 11 removes four plays recorded in error on the owner's deployment. It runs on EVERY deployment of the
 * public image, where play ids name other people's plays, so a play is matched by its full identity, never by its id
 * (BR-115.1). And the repository is public, so the identities (what was played, and when) are not written in it:
 * only their SHA-256 digests are (BR-115.2).
 *
 * The identity is the stored text exactly: `track_id|started_at|ended_at|provenance`.
 */

import { createHash } from 'node:crypto';

export interface PlayIdentity {
  readonly trackId: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly provenance: string;
}

export function playIdentityDigest(play: PlayIdentity): string {
  return createHash('sha256')
    .update(`${play.trackId}|${play.startedAt}|${play.endedAt}|${play.provenance}`, 'utf8')
    .digest('hex');
}
