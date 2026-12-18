#!/usr/bin/env node
/**
 * Send one request to the Synology deploy task and print its result (U11 Step 17; BR-99, IN-U11-8). 🔌 IMPURE.
 *
 *   npm run deploy:remote -- status
 *   npm run deploy:remote -- logs
 *   npm run deploy:remote -- stop | start | recreate
 *   npm run deploy:remote -- deploy 1.0.0-beta.11
 *   npm run deploy:remote -- status --plan      print the request line; write nothing (smoke's safe mode)
 *
 * `DEPLOY_DROP_DIR` names the server's drop folder as this machine sees it (e.g. the share's drive letter and
 * `companion-server/deploy`). It is set locally and NEVER committed: the server's name stays out of the repository.
 *
 * ⚠️ `stop`, `start`, `recreate` and `deploy` change the live deployment. They are sent only when the owner has asked
 * for that change (BR-99.7). `status` and `logs` only read.
 *
 * How it works: writes `request.tmp` then renames it to `request`, so the task (every minute, as root) never reads a
 * half-written line; then waits for `result.<id>`, prints it and deletes it. The task itself checks everything
 * again: this script's own check only saves a round trip.
 */

import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VERBS = new Set(['status', 'logs', 'stop', 'start', 'recreate', 'deploy']);
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$/;
const USAGE = 'usage: npm run deploy:remote -- status|logs|stop|start|recreate|deploy <version> [--plan] [--timeout <s>]';

const argv = process.argv.slice(2);
const plan = argv.includes('--plan');
const timeoutAt = argv.indexOf('--timeout');
const words = argv.filter((a, i) => !a.startsWith('--') && !(timeoutAt >= 0 && i === timeoutAt + 1));
const [verb, version] = words;

function fail(message, code = 2) {
  console.error(message);
  process.exit(code);
}

if (!verb || !VERBS.has(verb)) fail(USAGE);
if (verb === 'deploy' ? !(words.length === 2 && VERSION.test(version)) : words.length !== 1) fail(USAGE);

const id = `pc-${Date.now().toString(36)}`;
const line = verb === 'deploy' ? `${id} deploy ${version}` : `${id} ${verb}`;
const timeoutS = timeoutAt >= 0 ? Number(argv[timeoutAt + 1]) : verb === 'deploy' ? 600 : 300;
if (!Number.isInteger(timeoutS) || timeoutS < 60) fail('--timeout must be a whole number of seconds, at least 60');

if (plan) {
  console.log(`would write: ${line}`);
  console.log(`to: ${process.env.DEPLOY_DROP_DIR ?? '(DEPLOY_DROP_DIR is not set)'}/request; then wait up to ${timeoutS} s`);
  process.exit(0);
}

const drop = process.env.DEPLOY_DROP_DIR;
if (!drop) fail('Set DEPLOY_DROP_DIR to the server\'s drop folder (e.g. U:/companion-server/deploy). Not committed.', 1);
if (!existsSync(drop)) fail(`No drop folder at ${drop}. Is the share connected?`, 1);
for (const pending of ['request', 'processing']) {
  if (existsSync(join(drop, pending))) fail(`A request is already ${pending === 'request' ? 'waiting' : 'running'}; try again in a minute.`, 1);
}

writeFileSync(join(drop, 'request.tmp'), `${line}\n`);
renameSync(join(drop, 'request.tmp'), join(drop, 'request'));
const sentAt = Date.now();
console.log(`sent: ${line}  (the task runs every minute)`);

const deadline = Date.now() + timeoutS * 1000;
// Each answer has its own file, result.<id>. Measured 2026-12-18: while this PC polled one file, `result`, that the
// NAS replaced, every process here kept reading the old answer for minutes; a name never opened before reads fresh.
const resultPath = join(drop, `result.${id}`);
const refusedPath = join(drop, 'result');
for (;;) {
  if (existsSync(resultPath)) {
    const text = readFileSync(resultPath, 'utf8');
    if (text.startsWith(`id=${id}\n`)) {
      console.log(text.trimEnd());
      rmSync(resultPath, { force: true });
      const exit = /^exit=(\d+)$/m.exec(text);
      process.exit(exit ? Number(exit[1]) : 1);
    }
  }
  if (!existsSync(join(drop, 'request')) && !existsSync(join(drop, 'processing')) && existsSync(refusedPath)
      && statSync(refusedPath).mtimeMs >= sentAt - 2000 && /^id=\n/.test(readFileSync(refusedPath, 'utf8'))) {
    console.log(readFileSync(refusedPath, 'utf8').trimEnd());
    fail('The task refused the request (it could not read an id).', 2);
  }
  if (Date.now() > deadline) fail(`No result after ${timeoutS} s. Is the task enabled? The request may still run.`, 1);
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
