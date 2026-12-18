/**
 * U12 (LC-109; BR-100.3, P-103) — structural guards for the Spotify gate, in the idiom of `accessStructure.test.ts`.
 *
 *   1. Spotify's two API hosts (`api.spotify.com`, `accounts.spotify.com`) appear in code only in the two door modules
 *      that send to them. Any other module naming one could send a request the gate never sees.
 *   2. In the three door modules, every network call (`fetch(`, `callTool(`) has the gate's `admit(` right before
 *      it: asked at the last moment, inside the door (P-103), not somewhere earlier where the mode can change between.
 *
 * ⚠️ What it does NOT catch: a host assembled from pieces (`'api.' + 'spotify.com'`), or a request sent through a
 * library that hides its URL. Review is the defence there; this catches the plain bypass, which is the likely one.
 * ⚠️ Positive controls: each scanner is seen to find a planted violation.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(process.cwd(), 'src');

function sources(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? sources(full) : name.endsWith('.ts') ? [full] : [];
  });
}
const rel = (full: string) => relative(SRC, full).replace(/\\/g, '/');
/** Code only: comments may name the hosts while explaining them. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const FILES = sources().map((f) => ({ path: rel(f), text: code(readFileSync(f, 'utf8')) }));

const SPOTIFY_API_HOST = /\b(?:api|accounts)\.spotify\.com\b/;
const HOST_DOORS = new Set(['spotify/webApiClient.ts', 'playback/spotifyPlayerClient.ts']);
const ALL_DOORS = ['spotify/webApiClient.ts', 'playback/spotifyPlayerClient.ts', 'mcp/spotifyMcpClient.ts'];

function hostOutsideDoors(files: { path: string; text: string }[]): string[] {
  return files.filter((f) => !HOST_DOORS.has(f.path) && SPOTIFY_API_HOST.test(f.text)).map((f) => f.path);
}

/** Network calls in a door module with no `admit(` on one of the two code lines before them. */
function sendsWithoutAsking(path: string, text: string): string[] {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l !== '');
  const unguarded: string[] = [];
  lines.forEach((line, i) => {
    if (!/\bfetch\(|\.callTool\(/.test(line) || /^(?:readonly|import|export type)\b/.test(line)) return;
    const before = lines.slice(Math.max(0, i - 2), i).join('\n');
    if (!/\.admit\(/.test(before)) unguarded.push(`${path}: ${line}`);
  });
  return unguarded;
}

describe('the Spotify gate, structurally', () => {
  it('1. Spotify\'s API hosts appear in code only in the two door modules', () => {
    assert.deepEqual(hostOutsideDoors(FILES), [], 'a module naming a Spotify host can send past the gate (BR-100.3)');
    for (const door of HOST_DOORS) {
      assert.ok(SPOTIFY_API_HOST.test(FILES.find((f) => f.path === door)!.text), `${door} must still name its host (the scan sees it)`);
    }
  });

  it('1. ⭐ positive control: a planted host in another module is found', () => {
    const planted = [...FILES, { path: 'history/RecentlyPlayedBackfill.ts', text: "await fetch('https://api.spotify.com/v1/me/player/recently-played')" }];
    assert.deepEqual(hostOutsideDoors(planted), ['history/RecentlyPlayedBackfill.ts']);
    assert.deepEqual(hostOutsideDoors([{ path: 'x.ts', text: 'const u = `https://accounts.spotify.com/api/token`;' }]), ['x.ts']);
    assert.deepEqual(hostOutsideDoors([{ path: 'ui/credentialsPanel.ts', text: "'create one at developer.spotify.com'" }]), [], 'the developer site is not an API host');
  });

  it('2. every network call in a door has the gate asked right before it', () => {
    for (const door of ALL_DOORS) {
      const file = FILES.find((f) => f.path === door);
      assert.ok(file, `${door} exists`);
      assert.ok(/\bfetch\(|\.callTool\(/.test(file.text), `${door} still sends (the scan sees it)`);
      assert.deepEqual(sendsWithoutAsking(door, file.text), [], 'ask immediately before sending (P-103)');
    }
  });

  it('2. ⭐ positive control: a fetch without the gate is found', () => {
    const guarded = "this.#gate.admit('web-api', purpose);\nreturn fetch(url, {});";
    const bare = "const token = await this.getAccessToken();\nconst x = 1;\nconst response = await fetch(url, {});";
    assert.deepEqual(sendsWithoutAsking('door.ts', guarded), []);
    assert.equal(sendsWithoutAsking('door.ts', bare).length, 1);
    assert.equal(sendsWithoutAsking('door.ts', "this.#gate.admit('connector', 'poll');\nconst a = 1;\nconst b = 2;\nresult = await client.callTool({});").length, 1, 'too far away is not immediately before');
  });
});
