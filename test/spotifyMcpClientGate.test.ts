/**
 * U12 — door 1: the connector tool call asks the gate (`src/mcp/spotifyMcpClient.ts`, LC-102; BR-100, BR-103.3; P-103).
 *
 * A fake connector stands in for the spawned child process, and records every `callTool`.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';

import { McpToolError, SpotifyMcpClient } from '../src/mcp/spotifyMcpClient.js';
import { SpotifyGate, SpotifyPausedError, type ConnectorGate } from '../src/spotify/SpotifyGate.js';
import { RUNNING_STATE } from '../src/spotify/connection.js';

const REFUSAL = 'Error getting current track: The app has exceeded its rate limits.';
const NOTHING = 'Nothing is currently playing on Spotify';

function fakeConnector(answer: () => string) {
  let calls = 0;
  let connects = 0;
  const connect = async () => {
    connects += 1;
    return {
      callTool: async () => {
        calls += 1;
        return { content: [{ type: 'text', text: answer() }] };
      },
      close: async () => {},
    } as unknown as Client;
  };
  return { connect, calls: () => calls, connects: () => connects };
}

function recordingGate(denied: boolean) {
  const textRefusals: number[] = [];
  const gate: ConnectorGate = {
    admit: (door, purpose) => { if (denied) throw new SpotifyPausedError('paused', door, purpose, null); },
    reportRefusal: () => assert.fail('door 1 has no status to report'),
    reportTextRefusal: async () => { textRefusals.push(1); },
  };
  return { gate, textRefusals };
}

describe('door 1: the connector call asks the gate immediately before callTool', () => {
  it('🔴 a denying gate: zero tool calls, SpotifyPausedError, and the connection is kept', async () => {
    const fake = fakeConnector(() => assert.fail('nothing may be sent'));
    const { gate } = recordingGate(true);
    const client = new SpotifyMcpClient({ gate, connect: fake.connect });
    await assert.rejects(client.getNowPlaying(), SpotifyPausedError);
    await assert.rejects(client.getNowPlaying(), SpotifyPausedError);
    assert.equal(fake.calls(), 0);
    assert.equal(fake.connects(), 1, 'a denial sent nothing, so it is not a reason to restart the connector');
  });

  it('an open gate: the call goes, and nothing playing is still null', async () => {
    const fake = fakeConnector(() => NOTHING);
    const client = new SpotifyMcpClient({ gate: recordingGate(false).gate, connect: fake.connect });
    assert.equal(await client.getNowPlaying(), null);
    assert.equal(fake.calls(), 1);
  });

  it('a rate-limit refusal as text is reported to the gate once, and still thrown as McpToolError', async () => {
    const fake = fakeConnector(() => REFUSAL);
    const { gate, textRefusals } = recordingGate(false);
    const client = new SpotifyMcpClient({ gate, connect: fake.connect });
    await assert.rejects(client.getNowPlaying(), McpToolError);
    assert.equal(textRefusals.length, 1);
  });

  it('another error text is not a refusal: nothing reported', async () => {
    const fake = fakeConnector(() => 'Error getting current track: Failed to refresh access token');
    const { gate, textRefusals } = recordingGate(false);
    await assert.rejects(new SpotifyMcpClient({ gate, connect: fake.connect }).getNowPlaying(), McpToolError);
    assert.equal(textRefusals.length, 0);
  });

  it('with the real gate: the refusal makes one read; its 429 starts the wait; the next poll sends nothing', async () => {
    const fake = fakeConnector(() => REFUSAL);
    const gate = new SpotifyGate({ load: () => ({ source: 'missing', state: RUNNING_STATE }), save: () => ({ ok: true }) }, { log: () => {} });
    let reads = 0;
    let readDone!: () => void;
    const read = new Promise<void>((r) => { readDone = r; });
    gate.setReasonReader(async () => {
      reads += 1;
      readDone();
      return { status: 429, retryAfter: '5400', body: '{"error":{"reason":"QUOTA_EXCEEDED"}}' };
    });
    const client = new SpotifyMcpClient({ gate, connect: fake.connect });
    await assert.rejects(client.getNowPlaying(), McpToolError);
    // Bounded: a client that never reported the refusal must FAIL on the count, not hang the file.
    await Promise.race([read, new Promise((r) => setTimeout(r, 500))]);
    await new Promise((r) => setImmediate(r));
    assert.equal(reads, 1);
    assert.equal(gate.mode(), 'waiting');
    await assert.rejects(client.getNowPlaying(), SpotifyPausedError);
    assert.equal(fake.calls(), 1);
  });
});
