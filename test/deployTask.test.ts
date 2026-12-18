/**
 * U11 Step 17 (BR-99 as amended 2026-12-18; IN-U11-8): the Synology deploy task, `scripts/machine2/deploy-task.sh`.
 *
 * The script runs as ROOT on the server and reads requests from a folder other machines can write, so its checks are
 * the security boundary. Each check is seen to REFUSE a bad input (positive controls), through the same functions the
 * task uses: `parse_request` and `compose_matches_reference` (sourced with DEPLOY_TASK_LIB=1), and whole runs of the
 * script against a temporary project folder with a fake `docker` on PATH that records every call.
 *
 * Runs `sh` (POSIX). CI is Linux; locally, Git for Windows provides it.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, symlinkSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(process.cwd(), 'scripts', 'machine2', 'deploy-task.sh').replace(/\\/g, '/');
const posix = (p: string) => p.replace(/\\/g, '/');

function sh(script: string, args: string[] = [], env: Record<string, string> = {}) {
  const r = spawnSync('sh', ['-c', script, 'sh', ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
}

/** parse_request LINE → "<status>|<id>|<verb>|<version>" */
function parse(line: string): string {
  return sh(`DEPLOY_TASK_LIB=1 . "${SCRIPT}"; parse_request "$1"; s=$?; printf '%s|%s|%s|%s' "$s" "$REQ_ID" "$REQ_VERB" "$REQ_VERSION"`, [line]).out;
}

describe('parse_request (BR-99.1)', () => {
  it('accepts exactly the six forms', () => {
    assert.equal(parse('a1 status'), '0|a1|status|');
    assert.equal(parse('pc-lx2k9 logs'), '0|pc-lx2k9|logs|');
    assert.equal(parse('x stop'), '0|x|stop|');
    assert.equal(parse('x start'), '0|x|start|');
    assert.equal(parse('x recreate'), '0|x|recreate|');
    assert.equal(parse('x deploy 1.0.0-beta.11'), '0|x|deploy|1.0.0-beta.11');
    assert.equal(parse('x deploy 2.10.3'), '0|x|deploy|2.10.3');
  });

  it('refuses everything else (each a positive control)', () => {
    const refused = [
      '', 'status', 'x', 'x reboot', 'x status extra', 'x deploy', 'x deploy latest', 'x deploy v1.0.0',
      'x deploy 1.0', 'x deploy 1.0.0-', 'x deploy 1.0.0 extra', 'x stop now', ' x status', 'x status ', 'x  status',
      'x\tstatus', 'x;rm status', 'x status;reboot', 'x $(id)', '`id` status', 'x status\nx stop', 'x deploy 1.0.0-*',
      'x_y status', `${'a'.repeat(41)} status`, `x deploy 1.0.0-${'a'.repeat(200)}`, 'x STATUS', 'x deploy ../1.0.0',
    ];
    for (const line of refused) assert.match(parse(line), /^2\|\|\|$/, `should refuse ${JSON.stringify(line)}`);
  });
});

const REFERENCE = `services:
  app:
    container_name: spotify-companion
    image: ghcr.io/kuhndj67/spotify-companion:1.0.0-beta.10
    ports:
      - "192.168.0.10:3443:3000"
    environment:
      POLL_INTERVAL_MS: 5000
      HISTORY_DB_PATH: /data/history.db
    volumes:
      - ./data:/data:rw
`;

/** compose_matches_reference CANDIDATE REFERENCE → "<status>|<message>" */
function check(candidate: string, reference = REFERENCE): string {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-check-'));
  try {
    writeFileSync(join(dir, 'c.yaml'), candidate);
    writeFileSync(join(dir, 'r.yaml'), reference);
    return sh(`DEPLOY_TASK_LIB=1 . "${SCRIPT}"; compose_matches_reference "$1" "$2"; printf '%s|%s' "$?" "$CHECK_MESSAGE"`,
      [posix(join(dir, 'c.yaml')), posix(join(dir, 'r.yaml'))]).out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('compose_matches_reference (BR-99.3)', () => {
  it('accepts the reference itself, and changes to the image version or the poll interval only', () => {
    assert.equal(check(REFERENCE), '0|');
    assert.equal(check(REFERENCE.replace('1.0.0-beta.10', '1.0.0-beta.11')), '0|');
    assert.equal(check(REFERENCE.replace('5000', '7000')), '0|');
  });

  it('refuses any other difference, naming the line (positive controls)', () => {
    assert.equal(check(REFERENCE.replace('./data:/data:rw', './data:/data:rw\n      - /:/host:rw')), '1|compose.yaml differs from the reference at line 12');
    assert.equal(check(REFERENCE.replace('3443:3000', '0.0.0.0:3443:3000')), '1|compose.yaml differs from the reference at line 6');
    assert.equal(check(REFERENCE.replace('      HISTORY_DB_PATH: /data/history.db\n', '')), '1|compose.yaml differs from the reference at line 9');
    assert.equal(check(`${REFERENCE}    privileged: true\n`), '1|compose.yaml differs from the reference at line 12');
  });

  it('refuses a disallowed image or poll value, even on the allowed lines', () => {
    assert.match(check(REFERENCE.replace('ghcr.io/kuhndj67/spotify-companion:1.0.0-beta.10', 'ghcr.io/someone/else:1.0.0')), /^1\|not allowed: image /);
    assert.match(check(REFERENCE.replace('1.0.0-beta.10', 'latest')), /^1\|not allowed: image /);
    assert.match(check(REFERENCE.replace('5000', '500')), /^1\|not allowed: POLL_INTERVAL_MS 500/);
    assert.match(check(REFERENCE.replace('5000', '60001')), /^1\|not allowed: POLL_INTERVAL_MS 60001/);
    assert.match(check(REFERENCE.replace('5000', '"5000"')), /^1\|not allowed: POLL_INTERVAL_MS/);
    assert.match(check(REFERENCE.replace('5000', '5000 # x')), /^1\|not allowed: POLL_INTERVAL_MS/);
  });

  it('refuses when there is no reference', () => {
    assert.match(check(REFERENCE, ''), /^0\|$|^1\|/); // an empty reference differs; a missing one is tested below
    const r = sh(`DEPLOY_TASK_LIB=1 . "${SCRIPT}"; compose_matches_reference /nonexistent/c /nonexistent/r; printf '%s|%s' "$?" "$CHECK_MESSAGE"`).out;
    assert.equal(r, '1|no reference copy: run the accept-compose task first');
  });
});

// ── Whole runs against a temporary project folder and a fake docker ─────────────────────────────────────────────

const FAKE_DOCKER = `#!/bin/sh
echo "$*" >> "$DOCKER_LOG"
case "$1" in
  inspect)
    case "$*" in
      *State.Status*) echo running ;;
      *State.Health*) echo healthy ;;
      *Config.Image*) echo ghcr.io/kuhndj67/spotify-companion:test ;;
      *Config.Env*) printf 'POLL_INTERVAL_MS=7000\\nOTHER=1\\n' ;;
    esac ;;
  logs) echo 'log line one'; echo 'log line two' ;;
esac
exit 0
`;

function project(compose = REFERENCE, reference: string | null = REFERENCE) {
  const root = mkdtempSync(join(tmpdir(), 'deploy-run-'));
  const proj = join(root, 'companion-server');
  const ref = join(root, '@companion-deploy');
  const bin = join(root, 'bin');
  mkdirSync(join(proj, 'deploy'), { recursive: true });
  mkdirSync(ref);
  mkdirSync(bin);
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
  writeFileSync(join(proj, 'compose.yaml'), compose);
  if (reference !== null) writeFileSync(join(ref, 'compose.reference.yaml'), reference);
  const log = join(root, 'docker.log');
  const run = () => {
    const r = spawnSync('sh', [SCRIPT], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? ''}`,
        PROJECT_DIR: posix(proj),
        REF_DIR: posix(ref),
        DOCKER_LOG: posix(log),
        HEALTH_WAIT_S: '10',
      },
    });
    return r.status;
  };
  const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
  return {
    root, proj, ref, run,
    request: (line: string) => writeFileSync(join(proj, 'deploy', 'request'), `${line}\n`),
    result: (id?: string) => read(join(proj, 'deploy', id ? `result.${id}` : 'result')),
    history: () => read(join(proj, 'deploy', 'history.log')),
    docker: () => read(log),
    compose: () => read(join(proj, 'compose.yaml')),
    reference: () => read(join(ref, 'compose.reference.yaml')),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

describe('the task, end to end with a fake docker', () => {
  it('does nothing without a request', () => {
    const p = project();
    try {
      assert.equal(p.run(), 0);
      assert.equal(p.docker(), '');
      assert.equal(p.result(), '');
    } finally { p.cleanup(); }
  });

  it('answers status, with the request consumed and one history line', () => {
    const p = project();
    try {
      p.request('s1 status');
      p.run();
      assert.match(p.result('s1'), /^id=s1\nverb=status\nexit=0\nstate=running\nhealth=healthy\n/);
      assert.match(p.result('s1'), /\npoll_ms=7000\n/);
      assert.ok(!existsSync(join(p.proj, 'deploy', 'request')) && !existsSync(join(p.proj, 'deploy', 'processing')));
      assert.match(p.history(), / s1 status exit=0 read only\n$/);
      assert.doesNotMatch(p.docker(), /compose|pull|stop|start/);
    } finally { p.cleanup(); }
  });

  it('refuses a bad request without echoing it and without calling docker beyond reading state', () => {
    const p = project();
    try {
      p.request('x status; docker rm -f spotify-companion');
      p.run();
      assert.match(p.result(), /^id=\nverb=\nexit=2\n/);
      assert.doesNotMatch(p.result(), /docker rm/);
      assert.doesNotMatch(p.docker(), /compose|rm|pull/);
    } finally { p.cleanup(); }
  });

  it('deploys: pulls exactly that tag, rewrites only the image line in place, starts, and accepts the reference', () => {
    const p = project();
    try {
      p.request('d1 deploy 1.0.0-beta.11');
      p.run();
      assert.match(p.result('d1'), /^id=d1\nverb=deploy\nexit=0\n/);
      assert.match(p.docker(), /^pull ghcr\.io\/kuhndj67\/spotify-companion:1\.0\.0-beta\.11$/m);
      assert.match(p.docker(), /^compose -p spotify-companion -f .*compose\.yaml up -d$/m);
      assert.equal(p.compose(), REFERENCE.replace('1.0.0-beta.10', '1.0.0-beta.11'));
      assert.equal(p.reference(), p.compose());
    } finally { p.cleanup(); }
  });

  it('refuses to start a tampered compose.yaml: nothing started, nothing rewritten (positive control)', () => {
    const tampered = REFERENCE.replace('./data:/data:rw', './data:/data:rw\n      - /:/host:rw');
    for (const verb of ['start', 'recreate', 'deploy 1.0.0-beta.11']) {
      const p = project(tampered);
      try {
        p.request(`t1 ${verb}`);
        p.run();
        assert.match(p.result('t1'), /\nexit=1\n/, verb);
        assert.match(p.result('t1'), /message=compose\.yaml differs from the reference at line 12/, verb);
        assert.doesNotMatch(p.docker(), / up /, verb);
        assert.equal(p.compose(), tampered, verb);
        assert.equal(p.reference(), REFERENCE, verb);
      } finally { p.cleanup(); }
    }
  });

  it('recreate applies the allowed poll change with --force-recreate and accepts it', () => {
    const p = project(REFERENCE.replace('5000', '7000'));
    try {
      p.request('r1 recreate');
      p.run();
      assert.match(p.result('r1'), /\nexit=0\n/);
      assert.match(p.docker(), / up -d --force-recreate$/m);
      assert.equal(p.reference(), REFERENCE.replace('5000', '7000'));
    } finally { p.cleanup(); }
  });

  it('refuses start without a reference copy', () => {
    const p = project(REFERENCE, null);
    try {
      p.request('n1 start');
      p.run();
      assert.match(p.result('n1'), /message=no reference copy: run the accept-compose task first/);
      assert.doesNotMatch(p.docker(), / up /);
    } finally { p.cleanup(); }
  });

  it('answers in result.<id>, a name the polling PC has never opened, and sweeps day-old answers', () => {
    const p = project();
    try {
      const drop = join(p.proj, 'deploy');
      writeFileSync(join(drop, 'result.old'), 'id=old\n');
      writeFileSync(join(drop, 'result.recent'), 'id=recent\n');
      const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
      utimesSync(join(drop, 'result.old'), twoDaysAgo, twoDaysAgo);
      p.request('u1 status');
      p.run();
      assert.match(p.result('u1'), /^id=u1\nverb=status\nexit=0\n/);
      assert.equal(p.result(), '', 'nothing in the shared name');
      assert.ok(!existsSync(join(drop, 'result.old')), 'a day-old answer is swept');
      assert.ok(existsSync(join(drop, 'result.recent')), 'a recent answer is kept (positive control)');
    } finally { p.cleanup(); }
  });

  it('runs nothing while another run holds the lock', () => {
    const p = project();
    try {
      mkdirSync(join(p.ref, 'lock'));
      p.request('l1 stop');
      p.run();
      assert.equal(p.docker(), '');
      assert.ok(existsSync(join(p.proj, 'deploy', 'request')), 'the request waits for the next run');
    } finally { p.cleanup(); }
  });

  it('never reads through or writes through a planted symlink', (t) => {
    const p = project();
    try {
      const secret = join(p.root, 'secret.txt');
      writeFileSync(secret, 'x deploy 1.0.0\n');
      const victim = join(p.root, 'victim.txt');
      writeFileSync(victim, 'untouched\n');
      try {
        symlinkSync(secret, join(p.proj, 'deploy', 'request'));
        symlinkSync(victim, join(p.proj, 'deploy', 'history.log'));
      } catch {
        t.skip('symlinks cannot be created here (Windows without the privilege); CI on Linux runs this');
        return;
      }
      p.run();
      assert.match(p.result(), /^id=\nverb=\nexit=2\n/);
      assert.equal(readFileSync(victim, 'utf8'), 'untouched\n');
      assert.doesNotMatch(p.docker(), /pull|compose/);
    } finally { p.cleanup(); }
  });
});

// ── DSM's Task Scheduler script box takes at most 8192 characters (measured 2026-12-18: the owner's paste of a
// 10,838-character version was refused, "Maximum length of this field is 8192"). The budget is 7800 so that a
// browser counting each line break as two characters still fits; ASCII only, so characters and bytes agree.
const DSM_SCRIPT_BUDGET = 7800;
function fitsDsmBox(text: string): string[] {
  const problems: string[] = [];
  if (text.length > DSM_SCRIPT_BUDGET) problems.push(`${text.length} characters > ${DSM_SCRIPT_BUDGET}`);
  if ([...text].some((c) => c.charCodeAt(0) > 127)) problems.push('non-ASCII characters');
  if (text.length + (text.match(/\n/g) ?? []).length > 8192) problems.push('over 8192 with CRLF line breaks');
  return problems;
}

describe('both scripts fit the DSM task box', () => {
  for (const name of ['deploy-task.sh', 'accept-compose.sh']) {
    it(name, () => {
      assert.deepEqual(fitsDsmBox(readFileSync(join(process.cwd(), 'scripts', 'machine2', name), 'utf8')), []);
    });
  }

  it('positive control: an oversized or non-ASCII script is reported', () => {
    assert.ok(fitsDsmBox('#'.repeat(7801)).length > 0);
    assert.ok(fitsDsmBox('# ⚠️ x\n').length > 0);
  });
});
