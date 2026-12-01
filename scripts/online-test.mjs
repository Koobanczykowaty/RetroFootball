// Online test (P3 stage 4). Run with npm run test:online (it builds
// desktop/web and dist-server first).
// Starts the online server on this PC (test mode: the first room's code
// is TEST, every finished match is printed), then two desktop app
// instances: one creates the room, the other joins it with the code. A
// bot plays each side through the real protocol. Both must reach full
// time with the server's score, the server must have seen both players
// pass or shoot, and both must have drawn the server's snapshots.
//   node scripts/online-test.mjs [minutes]
// Every run is silent (the app mutes itself when RF_QUERY is set).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const minutes = Number(process.argv.find((a) => /^[\d.]+$/.test(a)) ?? 0.5);
const port = 47790;
const code = 'TEST';
const failures = [];

for (const f of ['desktop/web/index.html', 'dist-server/main.js']) {
  if (!existsSync(f)) {
    console.error(`missing ${f} (run npm run test:online, which builds it)`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------- server
function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['dist-server/main.js'], {
      env: { ...process.env, PORT: String(port), RF_TEST: '1', RF_TEST_CODE: code },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const server = { child, fulltime: [] };
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line.startsWith('RetroFootball server')) resolve(server);
        if (line.startsWith('RF_FULLTIME ')) server.fulltime.push(JSON.parse(line.slice('RF_FULLTIME '.length)));
      }
    });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('error', reject);
    child.on('exit', (c) => reject(new Error(`server exited (${c})`)));
  });
}

// ---------------------------------------------------------------- app instances
function runInstance(query, profile) {
  const timeoutMs = (minutes * 60 + 90) * 1000;
  return new Promise((resolve) => {
    const child = spawn(require('electron'), ['.'], {
      env: { ...process.env, RF_QUERY: query, RF_PROFILE: profile, RF_TIMEOUT_MS: String(timeoutMs) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', () => {});
    child.on('exit', (exitCode) => {
      const line = out.split('\n').find((l) => l.startsWith('RF_RESULT '));
      resolve({
        code: exitCode, result: line ? JSON.parse(line.slice('RF_RESULT '.length)) : null, timedOut: out.includes('RF_TIMEOUT'),
      });
    });
  });
}

console.log(`[online] match through a local server (${minutes} min)`);
const server = await startServer();
const dir = mkdtempSync(join(tmpdir(), 'rf-online-'));
try {
  const address = `localhost:${port}`;
  const creatorRun = runInstance(`?onlinetest=create&server=${address}&minutes=${minutes}`, join(dir, 'p1'));
  await new Promise((r) => setTimeout(r, 2000));
  const joinerRun = runInstance(`?onlinetest=join&server=${address}&code=${code}&minutes=${minutes}`, join(dir, 'p2'));
  const runs = await Promise.all([creatorRun, joinerRun]);
  await new Promise((r) => setTimeout(r, 500));

  const srv = server.fulltime[0];
  if (!srv) failures.push('server: no finished match');
  else console.log(`  server: ${srv.score[0]}-${srv.score[1]}, events ${JSON.stringify(srv.events)}`);
  runs.forEach((r, i) => {
    const name = i === 0 ? 'P1 (created the room)' : 'P2 (joined with the code)';
    if (!r.result) {
      failures.push(`${name}: no result (exit ${r.code}${r.timedOut ? ', timed out' : ''})`);
      return;
    }
    if (r.result.errors.length) failures.push(`${name}: runtime errors: ${r.result.errors.join(' | ')}`);
    const m = r.result.matches[0];
    if (!m) {
      failures.push(`${name}: no match recorded`);
      return;
    }
    console.log(`  ${name}: ${m.score[0]}-${m.score[1]}, states ${m.states.join(' > ')}, snapshots ${m.events.snap ?? 0}`);
    if (m.states[m.states.length - 1] !== 'fulltime') failures.push(`${name}: did not reach full time`);
    if (m.events.peerLost) failures.push(`${name}: lost the connection during the match`);
    if (!(m.events.snap > 100)) failures.push(`${name}: too few snapshots (${m.events.snap ?? 0})`);
    if (srv && m.score.join('-') !== srv.score.join('-')) failures.push(`${name}: score ${m.score} differs from the server's ${srv.score}`);
  });
  if (srv) {
    const e = srv.events;
    if (!e.humanPassP1 && !e.humanShotP1) failures.push('server never saw P1 pass or shoot (input not arriving)');
    if (!e.humanPassP2 && !e.humanShotP2) failures.push('server never saw P2 pass or shoot (input not arriving)');
  }
} finally {
  server.child.kill();
  rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
  console.log('FAIL');
  for (const f of failures) console.log(`- ${f}`);
  process.exit(1);
}
console.log('PASS');
