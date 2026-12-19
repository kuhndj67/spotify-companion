/**
 * MCP client wrapper around marcelmarais/spotify-mcp-server.
 *
 * The server speaks stdio only, so we spawn it as a child process and hold the connection
 * open for the lifetime of the app. If it dies (bad token, crash) the next call reconnects
 * rather than leaving the app permanently broken.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import {
  getDefaultEnvironment,
  StdioClientTransport,
  type StdioServerParameters,
} from '@modelcontextprotocol/sdk/client/stdio.js';
import { config } from '../config.js';
import { isMcpErrorText } from '../configuration/mcpErrorText.js';
import { parseNowPlaying, type NowPlaying } from './parseNowPlaying.js';
import { waitForProcessExit } from './processExit.js';
import { readAppVersion } from '../version.js';
import { isRateLimited } from '../pollBackoff.js';
import type { Purpose } from '../spotify/connection.js';
import { SpotifyPausedError, type ConnectorGate } from '../spotify/SpotifyGate.js';

/**
 * A tool that answered with an error **as text** (FR-71, BR-58.1).
 *
 * ⚠️ The server's process is fine — it reached Spotify and was refused — so this does NOT drop the connection,
 * unlike a transport failure. What it must never become is data: read as a now-playing block, a failed refresh
 * was a snapshot with every field null, shown as PAUSED and *"Spotify: ok"* (F5, confirmed live by P-U7-3).
 */
export class McpToolError extends Error {
  readonly tool: string;
  readonly toolText: string;

  constructor(tool: string, toolText: string) {
    super(`MCP tool "${tool}" reported an error: ${toolText}`);
    this.name = 'McpToolError';
    this.tool = tool;
    this.toolText = toolText;
  }
}

/**
 * The credentials directory cannot take the connector's rename-based write (U9, LC-61, P-68). Thrown INSTEAD of
 * spawning the connector, so no refresh is attempted into a path that would fail with EBUSY. The message is the
 * one the Spotify indicator shows.
 */
export class CredentialsDirectoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialsDirectoryError';
  }
}

/**
 * How the connector is spawned (U9, LC-60, BR-69.5).
 *
 * ⚠️ `SPOTIFY_CONFIG_PATH` must be passed EXPLICITLY: the SDK's stdio transport gives the child only
 * `getDefaultEnvironment()` (HOME, PATH, ...) plus this `env` -- it does not inherit (checked in the installed SDK,
 * 2026-10-18). Without it the patched connector falls back to its own directory, where in the container the write
 * either fails or lands somewhere the host never sees. On the host the checkout is patched too (`npm run mcp:setup`,
 * since 2026-10-23), so a host run reads exactly the path it is given; an unpatched one is refused (`hostConnector.ts`).
 */
export function connectorSpawnParams(cfg: {
  readonly mcpServerEntrypoint: string;
  readonly mcpServerCwd: string;
  readonly spotifyConfigPath: string;
}): StdioServerParameters {
  return {
    command: process.execPath,
    args: [cfg.mcpServerEntrypoint],
    cwd: cfg.mcpServerCwd,
    env: { ...getDefaultEnvironment(), SPOTIFY_CONFIG_PATH: cfg.spotifyConfigPath },
    // The MCP server writes diagnostics to stderr; surface them in our logs.
    stderr: 'inherit',
  };
}

export class SpotifyMcpClient {
  #client: Client | null = null;
  /** The live client's transport — its `pid` is how `close()` knows the child is really gone (P-49). */
  #transport: StdioClientTransport | null = null;
  /** In-flight connection, so concurrent callers share one handshake instead of racing. */
  #connecting: Promise<Client> | null = null;
  /** U9 (LC-61): a reason not to spawn the connector at all, or `null`. Read before every spawn. */
  readonly #blockedBecause: () => string | null;
  /** U12, door 1 (LC-102): asked immediately before every tool call. */
  readonly #gate: ConnectorGate;
  /** Tests only: a fake connector instead of the spawned child process. */
  readonly #connectFake: (() => Promise<Client>) | null;

  constructor(options: {
    readonly gate: ConnectorGate;
    readonly blockedBecause?: () => string | null;
    readonly connect?: () => Promise<Client>;
  }) {
    this.#gate = options.gate;
    this.#blockedBecause = options.blockedBecause ?? (() => null);
    this.#connectFake = options.connect ?? null;
  }

  async #connect(): Promise<Client> {
    const blocked = this.#blockedBecause();
    if (blocked !== null) throw new CredentialsDirectoryError(blocked);
    if (this.#connectFake !== null) {
      this.#client = await this.#connectFake();
      return this.#client;
    }
    const transport = new StdioClientTransport(connectorSpawnParams(config));

    const client = new Client(
      { name: 'spotify-companion', version: readAppVersion() },
      { capabilities: {} },
    );

    await client.connect(transport);

    // A dead transport must invalidate the cached client, or every later call hangs.
    transport.onclose = () => {
      if (this.#client === client) this.#client = null;
    };

    this.#client = client;
    this.#transport = transport;
    return client;
  }

  async #getClient(): Promise<Client> {
    if (this.#client) return this.#client;
    this.#connecting ??= this.#connect().finally(() => {
      this.#connecting = null;
    });
    return this.#connecting;
  }

  /**
   * Calls a tool and returns the concatenated text content blocks.
   *
   * U12 (P-103): the gate is asked AFTER the connection is ready and IMMEDIATELY before `callTool`, so a pause pressed
   * while the connector was starting still stops the call. A rate-limit refusal (as text) is reported to the gate,
   * which makes its one read of Spotify's wait (BR-103.3); the error is thrown as before.
   */
  async #callToolText(name: string, purpose: Purpose, args: Record<string, unknown> = {}): Promise<string> {
    const client = await this.#getClient();

    let result;
    try {
      this.#gate.admit('connector', purpose);
      result = await client.callTool({ name, arguments: args });
    } catch (error) {
      // Drop the connection so the next attempt gets a fresh process. A denial sent nothing: keep the connection.
      if (!(error instanceof SpotifyPausedError)) this.#client = null;
      throw error;
    }

    if (result.isError) {
      throw new Error(`MCP tool "${name}" returned an error: ${JSON.stringify(result.content)}`);
    }

    const content = Array.isArray(result.content) ? result.content : [];
    const text = content
      .filter((block): block is { type: 'text'; text: string } => block?.type === 'text')
      .map((block) => block.text)
      .join('\n');

    // FR-71: the server reports failures as ordinary text, without `isError`. Treat it exactly like `isError`.
    if (isMcpErrorText(text)) {
      if (isRateLimited(text)) void this.#gate.reportTextRefusal().catch(() => undefined);
      throw new McpToolError(name, text);
    }
    return text;
  }

  /** Returns the current track, or null when nothing is playing. */
  /**
   * `purpose`: the poll loop's call is `poll`, the one call `trial` admits (BR-104.1). Diagnostics passes its own, so a
   * sweep during a trial is denied rather than spending the trial's try.
   */
  async getNowPlaying(purpose: 'poll' | 'diagnostics' = 'poll'): Promise<NowPlaying | null> {
    const text = await this.#callToolText('getNowPlaying', purpose);
    return parseNowPlaying(text);
  }

  /** Lists the tools the server exposes. Used by /api/health to prove the link works. */
  async listToolNames(): Promise<string[]> {
    const client = await this.#getClient();
    const { tools } = await client.listTools();
    return tools.map((tool) => tool.name);
  }

  /**
   * Close the connection and resolve only when the child process has EXITED (P-49, probe P-U7-2: ~2 s after the
   * SDK's close returns). Rejects if it is still running after the bound — the caller must then NOT write the
   * credentials file, because the old server could still be inside a refresh that would overwrite it.
   */
  async close(): Promise<void> {
    if (this.#connecting) await this.#connecting.catch(() => undefined);
    const client = this.#client;
    const pid = this.#transport?.pid ?? null;
    this.#client = null;
    this.#transport = null;
    await client?.close();
    if (pid !== null) await waitForProcessExit(pid);
  }
}
