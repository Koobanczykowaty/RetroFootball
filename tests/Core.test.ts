import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_PROFILES, PITCH, TEAMMATE_PROFILE } from '../src/core/config/GameplayConfig';
import { PITCH_CX, PITCH_CY } from '../src/core/logic/PitchGeometry';
import { MatchOptions, MatchSimulation, TICK_MS } from '../src/core/MatchSimulation';
import { Rng } from '../src/core/Rng';
import { EMPTY_RAW, RawInput } from '../src/core/systems/InputTypes';

/** Every .ts file under a directory. */
function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

describe('core boundary', () => {
  it('src/core uses no Phaser, no browser APIs and nothing from the client', () => {
    const files = tsFiles(join(__dirname, '../src/core'));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const code = readFileSync(f, 'utf-8');
      expect(code, f).not.toMatch(/from ['"]phaser['"]/);
      expect(code, f).not.toMatch(/from ['"][./]*\/game\//);
      expect(code, f).not.toMatch(/\b(window|document|localStorage|navigator)\.\w/);
      expect(code, f).not.toMatch(/Math\.random\(/);
    }
  });
});

describe('Rng', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const xs = Array.from({ length: 1000 }, () => a.next());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b.next()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Rng(43).next()).not.toBe(new Rng(42).next());
  });
});

/** A scripted human: changing directions, sprinting, and every button now and then. */
function scriptedInput(frame: number): RawInput {
  const phase = Math.floor(frame / 40);
  return {
    ...EMPTY_RAW,
    moveX: [1, 1, 0, -1, 1, 0][phase % 6],
    moveY: [0, 1, -1, 0, -1, 1][phase % 6],
    sprint: phase % 3 === 0,
    pass: frame % 90 < 8,
    shoot: frame % 170 > 150,
    lob: frame % 230 < 12,
    switchPlayer: frame % 300 === 0,
  };
}

function options(seed: number): MatchOptions {
  return {
    seed,
    minutes: 0.5,
    mustHaveWinner: true,
    formations: ['2-3', '3-2'],
    profiles: [TEAMMATE_PROFILE, AI_PROFILES.normal],
    humans: [{ team: 0, marker: 'p1', passAssist: 'auto', lobAssist: 'manual' }],
    speedScale: 1,
  };
}

/** A match being played headless with uneven frame times, like a real browser. */
class HeadlessRun {
  readonly sim: MatchSimulation;
  readonly states: string[] = [];
  frames = 0;

  constructor(seed: number) {
    this.sim = new MatchSimulation(options(seed));
  }

  get done(): boolean {
    return this.sim.state === 'fulltime' || this.frames >= 40_000;
  }

  /** One frame (14..18 ms). */
  step(): void {
    this.sim.step(14 + (this.frames % 5), [scriptedInput(this.frames)]);
    for (const e of this.sim.drainEvents()) if (e.type === 'state') this.states.push(e.to);
    this.frames++;
  }

  get fingerprint(): string {
    const w = this.sim.world;
    return JSON.stringify({
      score: this.sim.match.data.score,
      stats: w.stats,
      ball: [w.ball.x, w.ball.y, w.ball.vx, w.ball.vy],
      players: w.players.map((p) => [p.x, p.y, p.vx, p.vy, p.stamina]),
      rng: w.rng.seed,
    });
  }
}

/** Play a whole match headless and fingerprint it. */
function playMatch(seed: number): { fingerprint: string; frames: number; states: string[] } {
  const run = new HeadlessRun(seed);
  while (!run.done) run.step();
  return { fingerprint: run.fingerprint, frames: run.frames, states: run.states };
}

describe('MatchSimulation (headless)', () => {
  it('plays a whole match without a browser, through half time to full time', () => {
    const r = playMatch(7);
    expect(r.states).toContain('playing');
    expect(r.states).toContain('halftime');
    expect(r.states[r.states.length - 1]).toBe('fulltime');
  });

  it('is deterministic: the same seed and inputs give exactly the same match', () => {
    const a = playMatch(12345);
    const b = playMatch(12345);
    expect(b.frames).toBe(a.frames);
    expect(b.fingerprint).toBe(a.fingerprint);
  });

  it('a different seed gives a different match', () => {
    expect(playMatch(1).fingerprint).not.toBe(playMatch(2).fingerprint);
  });

  it('fixed timestep: the same match at any frame rate (60, 120 or 20 frames per second)', () => {
    const TICKS = 2400; // past half time with 0.5-minute matches
    const play = (frameMs: number): string => {
      const run = new HeadlessRun(5);
      while (run.sim.ticks < TICKS) {
        // Input changes every 6 ticks, so every frame rate feeds each tick the same keys
        run.sim.step(frameMs, [scriptedInput(Math.floor(run.sim.ticks / 6) * 6)]);
        run.sim.drainEvents();
      }
      expect(run.sim.ticks).toBe(TICKS);
      return run.fingerprint;
    };
    const at60 = play(TICK_MS);
    expect(play(TICK_MS / 2)).toBe(at60);
    expect(play(TICK_MS * 3)).toBe(at60);
  });

  it('two matches in one process do not affect each other (change of ends is per match)', () => {
    const alone = [playMatch(21), playMatch(22)];
    // Interleaved: the second match starts late, so it is still in its first
    // half while the first one has already changed ends
    const a = new HeadlessRun(21);
    const b = new HeadlessRun(22);
    let sawDifferentEnds = false;
    while (!a.done || !b.done) {
      if (!a.done) a.step();
      if (!b.done && a.frames > 1500) b.step();
      if (a.sim.world.sides.swapped !== b.sim.world.sides.swapped) sawDifferentEnds = true;
    }
    expect(sawDifferentEnds).toBe(true);
    expect(a.fingerprint).toBe(alone[0].fingerprint);
    expect(b.fingerprint).toBe(alone[1].fingerprint);
  });
});

describe('kickoff: the other team waits until it is played', () => {
  /** A match where the human's team (0) kicks off first. */
  function humanKickoff(): MatchSimulation {
    for (let seed = 1; seed < 200; seed++) {
      const sim = new MatchSimulation(options(seed));
      if (sim.match.data.kickoffTeam === 0) return sim;
    }
    throw new Error('no seed with team 0 kicking off');
  }

  function intruders(sim: MatchSimulation, kicking: number): number {
    return sim.world.players.filter((p) => p.teamIndex !== kicking
      && Math.hypot(p.x - PITCH_CX, p.y - PITCH_CY) < PITCH.centerCircleRadius - 0.5).length;
  }

  /** Step until play starts, then `ms` more with the given input. */
  function play(sim: MatchSimulation, ms: number, input: (i: number) => RawInput): void {
    let guard = 0;
    while (sim.state !== 'playing' && guard++ < 1000) sim.step(TICK_MS, [EMPTY_RAW]);
    for (let i = 0; i * TICK_MS < ms; i++) {
      sim.step(TICK_MS, [input(i)]);
      if (sim.world.kickoffPending !== null) expect(intruders(sim, 0)).toBe(0);
    }
  }

  it('while the taker keeps the ball in the circle, nobody of the other team enters it or wins the ball', () => {
    const sim = humanKickoff();
    play(sim, 4000, () => EMPTY_RAW);
    expect(sim.world.kickoffPending).toBe(0);
    expect(sim.world.ball.ownerTeam).toBe(0);
    expect(sim.world.stats.tackles[1]).toBe(0);
  });

  it('a pass plays the kickoff', () => {
    const sim = humanKickoff();
    play(sim, 600, (i) => ({ ...EMPTY_RAW, pass: i < 6 }));
    expect(sim.world.kickoffPending).toBeNull();
  });

  it('dribbling out of the circle plays the kickoff', () => {
    const sim = humanKickoff();
    const dir = sim.world.sides.attackDir(0);
    play(sim, 2500, () => ({ ...EMPTY_RAW, moveX: dir }));
    expect(sim.world.kickoffPending).toBeNull();
  });
});
