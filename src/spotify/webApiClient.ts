/**
 * Direct Spotify Web API client (hybrid architecture, CQ1 option A).
 *
 * The MCP server exposes no get-track / get-artist / check-following tools, so enrichment
 * has to come from the Web API directly. Both consumers share one credential file.
 *
 * Token handling deliberately **never writes back** to spotify-config.json. The MCP server
 * refreshes and rewrites that file on its own schedule; if this process also wrote to it,
 * the two would race and could clobber each other's refresh token. Spotify's refresh tokens
 * are long-lived and reusable, so holding the access token in memory is sufficient and safe.
 *
 * ## U12: door 2 (LC-100; BR-100.2, BR-103.2; P-103)
 *
 * Both network calls here, the token refresh and `get`, ask the gate **immediately before** `fetch`; a denial throws
 * `SpotifyPausedError` and nothing is sent. A `429` is reported to the gate (with `Retry-After` and the body) before
 * this client throws, so Spotify's wait starts at once with no extra request. The refresh asks with the purpose of
 * the request that needs the token: BR-103.3's one reason read (`read-reason`) is admitted in `trial`, and a token
 * that expired during a long wait must not deny it.
 */

import { readFile } from 'node:fs/promises';
import { config } from '../config.js';
import type { Purpose } from './connection.js';
import type { DoorGate, ReasonReadResult } from './SpotifyGate.js';

interface StoredCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export class SpotifyApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
  }
}

export class SpotifyWebApiClient {
  readonly #gate: DoorGate;
  #credentials: StoredCredentials | null = null;
  #accessToken: string | null = null;
  #expiresAt = 0;
  #refreshing: Promise<string> | null = null;

  constructor(gate: DoorGate) {
    this.#gate = gate;
  }

  async #loadCredentials(): Promise<StoredCredentials> {
    if (this.#credentials) return this.#credentials;

    let raw: string;
    try {
      raw = await readFile(config.spotifyConfigPath, 'utf8');
    } catch {
      throw new Error(
        `No credentials at ${config.spotifyConfigPath}. Run \`npm run auth\` first.`,
      );
    }

    const parsed = JSON.parse(raw);
    if (!parsed.clientId || !parsed.clientSecret || !parsed.refreshToken) {
      throw new Error(
        `${config.spotifyConfigPath} is missing clientId, clientSecret or refreshToken. ` +
          'Run `npm run auth` to regenerate it.',
      );
    }

    this.#credentials = parsed;
    return parsed;
  }

  async #refreshAccessToken(purpose: Purpose): Promise<string> {
    const { clientId, clientSecret, refreshToken } = await this.#loadCredentials();
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

    this.#gate.admit('web-api', purpose);
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    });

    if (response.status === 429) await this.#report(response);
    const body = (await response.json()) as Record<string, string | number>;

    if (!response.ok) {
      // invalid_grant means the refresh token is genuinely dead — re-auth is the only fix.
      const hint =
        body.error === 'invalid_grant' ? ' Run `npm run auth` to re-authenticate.' : '';
      throw new SpotifyApiError(
        response.status,
        `Token refresh failed: ${body.error_description ?? body.error}.${hint}`,
      );
    }

    this.#accessToken = body.access_token as string;
    // Refresh a minute early so a request never races the expiry boundary.
    this.#expiresAt = Date.now() + (body.expires_in as number) * 1000 - 60_000;
    return this.#accessToken;
  }

  /**
   * Returns a valid access token, refreshing if needed. Concurrent callers share one refresh. `purpose` is the request
   * the token is for (the gate admits the refresh as that request).
   */
  async getAccessToken(purpose: Purpose = 'token'): Promise<string> {
    if (this.#accessToken && Date.now() < this.#expiresAt) return this.#accessToken;

    this.#refreshing ??= this.#refreshAccessToken(purpose).finally(() => {
      this.#refreshing = null;
    });
    return this.#refreshing;
  }

  /**
   * GETs a Web API path. `path` is relative to /v1, e.g. "/tracks/{id}".
   * Returns null for 204/404 so "no content" is not an error condition.
   */
  /**
   * Drop the cached access token, so the next `getAccessToken()` refreshes.
   *
   * ⚠️ **U5. Added for the ONE 401 retry the player client is allowed** (P-30). `get()` does this
   * internally via its private field, but `spotifyPlayerClient` deliberately does not hold this class —
   * it takes a token provider instead, so that the one module able to act on the player does not also
   * gain a general read-and-write surface onto Spotify.
   *
   * ⚠️ Re-issuing after a 401 is **not** a retry of the skip: the request was rejected at the edge and
   * provably never reached the device, so re-issuing *completes* the first attempt rather than making a
   * second one. BR-43.5 forbids the second.
   */
  invalidateAccessToken(): void {
    this.#accessToken = null;
  }

  /**
   * U7 (BR-56.5): forget the credentials themselves, so the next request re-reads the file.
   *
   * ⚠️ **`invalidateAccessToken` is NOT enough after new credentials are saved.** `#loadCredentials` caches the
   * whole file for the process lifetime, so dropping only the token would refresh again with the OLD client id,
   * secret and refresh token — the app-side twin of the MCP server's in-memory cache (FD F1). Found while
   * building `CredentialsWriter`, 2026-10-08.
   */
  forgetCredentials(): void {
    this.#credentials = null;
    this.#accessToken = null;
    this.#expiresAt = 0;
  }

  /** `purpose` says what the request is for: the gate's log and counts (BR-111), and `read-reason` in `trial`. */
  async get<T>(path: string, purpose: Purpose, params?: Record<string, string>): Promise<T | null> {
    const url = new URL(`https://api.spotify.com/v1${path}`);
    for (const [key, value] of Object.entries(params ?? {})) {
      url.searchParams.set(key, value);
    }

    const attempt = async (token: string) => {
      this.#gate.admit('web-api', purpose);
      return fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    };

    let response = await attempt(await this.getAccessToken(purpose));

    // A 401 means the token died early (revoked, scope change). One forced refresh, one retry.
    if (response.status === 401) {
      this.#accessToken = null;
      response = await attempt(await this.getAccessToken(purpose));
    }

    if (response.status === 204 || response.status === 404) return null;

    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after') ?? 'unknown';
      await this.#report(response);
      throw new SpotifyApiError(429, `Rate limited by Spotify. Retry after ${retryAfter}s.`);
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      const hint =
        response.status === 403
          ? ' This usually means a missing OAuth scope — re-run `npm run auth`.'
          : '';
      throw new SpotifyApiError(
        response.status,
        `GET ${path} failed (${response.status}).${hint} ${detail.slice(0, 300)}`,
      );
    }

    return (await response.json()) as T;
  }

  /**
   * BR-103.3's one read, for the gate after the connector's text refusal: `GET /me/player/currently-playing` as purpose
   * `read-reason`, answered as the status, `Retry-After` and body. Never throws on a refusal and never reports to the
   * gate itself: the gate decides what the answer means.
   */
  async readRefusal(): Promise<ReasonReadResult> {
    try {
      const token = await this.getAccessToken('read-reason');
      this.#gate.admit('web-api', 'read-reason');
      const response = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: { Authorization: `Bearer ${token}` },
      });
      return {
        status: response.status,
        retryAfter: response.headers.get('retry-after'),
        body: await response.text().catch(() => ''),
      };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /** Tell the gate about a `429`, with the body read from a clone so the caller can still read the response. */
  async #report(response: Response): Promise<void> {
    const body = await response.clone().text().catch(() => null);
    this.#gate.reportRefusal({ status: response.status, retryAfter: response.headers.get('retry-after'), body });
  }
}
