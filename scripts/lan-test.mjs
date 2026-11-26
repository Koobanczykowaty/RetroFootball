// LAN test (P3 stage 3). Needs desktop/web (npm run desktop or build:desktop).
// 1. Discovery: desktop/lan.cjs hosts in this process and a second Lan
//    instance must see the host's UDP beacon.
// 2. A whole match between two desktop app instances on this PC (host and
//    guest joining 127.0.0.1), a bot on each side, through the real
//    protocol. Both must reach full time with the same score, the host
//    must have received the guest's input and the guest the snapshots.
//   node scripts/lan-test.mjs [minutes] [--exe <path>]   (--exe: run a built app,
//   e.g. release-desktop/RetroFootball-0.3.0-portable.exe, instead of electron .)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const minutes = Number(process.argv.find((a) => /^[\d.]+$/.test(a)) ?? 0.5);
const failures = [];
const exeIndex = process.argv.indexOf('--exe');
const exe = exeIndex > 0 ? process.argv[exeIndex + 1] : null;

if (!existsSync('desktop/web/index.html')) {
  console.error('missing desktop/web (run npm run desktop or npm run build:desktop)');
  process.exit(1);
}

// ---------------------------------------------------------------- discovery
async function testDiscovery() {
  console.log('[lan] discovery (UDP broadcast)');
  const { Lan } = require('../desktop/lan.cjs');
  const seen = [];
  const host = new Lan(() => {});
  const browser = new Lan((e) => { if (e.type === 'hosts') seen.push(...e.hosts); });
  browser.discover();
  host.host({ name: 'lan-test', version: 'test' });
  await new Promise((r) => setTimeout(r, 2500));
  host.stop();
  browser.stop();
  const found = seen.find((h) => h.name === 'lan-test');
  console.log(found ? `  found host at ${found.address}` : '  host not found');
  if (!found) failures.push('discovery: the host beacon was not received');
}

// ---------------------------------------------------------------- match
function runInstance(role, profile) {
  const query = role === 'host' ? `?lantest=host&minutes=${minutes}` : `?lantest=guest&ip=127.0.0.1&minutes=${minutes}`;
  const resultFile = `${profile}-result.json`;
  const timeoutMs = (minutes * 60 + 90) * 1000;
  return new Promise((resolve) => {
    const child = spawn(exe ?? require('electron'), exe ? [] : ['.'], {
      env: {
        ...process.env, RF_QUERY: query, RF_PROFILE: profile, RF_RESULT_FILE: resultFile, RF_TIMEOUT_MS: String(timeoutMs),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (exe) {
      // A portable exe's launcher exits at once: wait for the result file instead
      const started = Date.now();
      const poll = () => {
        if (existsSync(resultFile)) {
          resolve({ code: 0, result: JSON.parse(readFileSync(resultFile, 'utf8')), timedOut: false });
        } else if (Date.now() - started > timeoutMs + 30000) {
          resolve({ code: null, result: null, timedOut: true });
        } else setTimeout(poll, 1000);
      };
      poll();
      return;
    }
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', () => {});
    child.on('exit', (code) => {
      const line = out.split('\n').find((l) => l.startsWith('RF_RESULT '));
      resolve({ code, result: line ? JSON.parse(line.slice('RF_RESULT '.length)) : null, timedOut: out.includes('RF_TIMEOUT') });
    });
  });
}

async function testMatch() {
  console.log(`[lan] match between two app instances (${minutes} min)${exe ? `: ${exe}` : ''}`);
  const dir = mkdtempSync(join(tmpdir(), 'rf-lan-'));
  try {
    const hostRun = runInstance('host', join(dir, 'host'));
    await new Promise((r) => setTimeout(r, 2500)); // let the host start listening
    const guestRun = runInstance('guest', join(dir, 'guest'));
    const [host, guest] = await Promise.all([hostRun, guestRun]);
    for (const [name, r] of [['host', host], ['guest', guest]]) {
      if (!r.result) {
        failures.push(`${name}: no result (exit ${r.code}${r.timedOut ? ', timed out' : ''})`);
        continue;
      }
      if (r.result.errors.length) failures.push(`${name}: runtime errors: ${r.result.errors.join(' | ')}`);
      const m = r.result.matches[0];
      if (!m) {
        failures.push(`${name}: no match recorded`);
        continue;
      }
      console.log(`  ${name}: ${m.score[0]}-${m.score[1]}, states ${m.states.join(' > ')}, events ${JSON.stringify(m.events)}`);
      if (m.states[m.states.length - 1] !== 'fulltime') failures.push(`${name}: did not reach full time`);
      if (m.events.peerLost) failures.push(`${name}: lost the connection during the match`);
    }
    const hm = host.result?.matches[0];
    const gm = guest.result?.matches[0];
    if (hm && gm) {
      if (hm.score.join('-') !== gm.score.join('-')) failures.push(`score differs: host ${hm.score} vs guest ${gm.score}`);
      if (!hm.events.humanPassP2 && !hm.events.humanShotP2) failures.push('host never saw the guest pass or shoot (input not arriving)');
      if (!hm.events.humanPassP1) failures.push('host bot (P1) never passed');
      if (!(gm.events.snap > 100)) failures.push(`guest received too few snapshots (${gm.events.snap ?? 0})`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

await testDiscovery();
await testMatch();
if (failures.length) {
  console.log('FAIL');
  for (const f of failures) console.log(`- ${f}`);
  process.exit(1);
}
console.log('PASS');
