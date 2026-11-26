// ============================================================
// Snapshot — The state a network guest needs to draw the match,
// taken from the host's MatchSimulation every frame and applied to
// the guest's copy (a MatchSimulation built with the same setup that
// is never stepped). Only what the views and hints read is sent.
// Numbers are rounded to keep messages small (a LAN frame ≈ 1.5 kB).
// ============================================================

import type { Pose } from '../entities/Player';
import type { ChargeKind } from '../HumanControl';
import type { MatchEvent } from '../MatchEvents';
import type { MatchSimulation } from '../MatchSimulation';
import type { MatchStats } from '../logic/MatchWorld';
import type { FormationId, PlayerRole } from '../config/GameplayConfig';
import type { MatchData } from '../systems/MatchSystem';
import { areSidesSwapped, setSidesSwapped } from '../logic/PitchGeometry';

type PlayerSnap = [
  x: number, y: number, vx: number, vy: number, facingX: number, facingY: number,
  pose: Pose, poseTimer: number, diveDir: number, stamina: number, hasBall: 0 | 1, possessionTime: number,
  role: PlayerRole,
];

export interface HumanSnap {
  controlledId: number | null;
  chargeKind: ChargeKind | null;
  chargeMs: number;
  heldDir: [number, number];
  pendingAerial: boolean;
}

export interface Snapshot {
  players: PlayerSnap[];
  ball: [x: number, y: number, z: number, vx: number, vy: number, vz: number,
    ownerId: number | null, ownerTeam: number | null, lastTouchTeam: number | null,
    passTargetId: number | null, kickId: number, isPowerShot: 0 | 1, isShot: 0 | 1];
  match: MatchData;
  stats: MatchStats;
  formations: [FormationId, FormationId];
  humans: HumanSnap[];
  /** Change of ends has happened (second half). */
  sidesSwapped: boolean;
  /** Game time of the host's frame (seconds), for animations. */
  dt: number;
  /** Events of this frame (sounds, state changes, goals...). */
  events: MatchEvent[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The host's state after a step, with that step's events. */
export function takeSnapshot(sim: MatchSimulation, events: MatchEvent[]): Snapshot {
  const w = sim.world;
  const b = w.ball;
  return {
    players: w.players.map((p) => [
      r1(p.x), r1(p.y), r1(p.vx), r1(p.vy), r3(p.facingX), r3(p.facingY),
      p.pose, Math.round(p.poseTimer), p.diveDir, r3(p.stamina), p.hasBall ? 1 : 0, Math.round(p.possessionTime),
      p.role,
    ]),
    ball: [
      r1(b.x), r1(b.y), r1(b.z), r1(b.vx), r1(b.vy), r1(b.vz),
      b.ownerId, b.ownerTeam, b.lastTouchTeam, b.passTargetId, b.kickId, b.isPowerShot ? 1 : 0, b.isShot ? 1 : 0,
    ],
    match: { ...sim.match.data, score: [...sim.match.data.score] },
    stats: JSON.parse(JSON.stringify(w.stats)) as MatchStats,
    formations: [...sim.formations],
    humans: sim.humans.map((h) => ({
      controlledId: h.controlled?.id ?? null,
      chargeKind: h.chargeKind,
      chargeMs: Math.round(h.chargeMs),
      heldDir: [h.heldDir.x, h.heldDir.y],
      pendingAerial: h.pendingAerial !== null,
    })),
    sidesSwapped: areSidesSwapped(),
    dt: r3(sim.lastDt),
    events,
  };
}

/** Make the guest's (never stepped) simulation look like the host's. */
export function applySnapshot(sim: MatchSimulation, s: Snapshot): void {
  const w = sim.world;
  s.players.forEach((ps, i) => {
    const p = w.players[i];
    if (!p) return;
    [p.x, p.y, p.vx, p.vy, p.facingX, p.facingY] = ps;
    p.pose = ps[6];
    p.poseTimer = ps[7];
    p.diveDir = ps[8];
    p.stamina = ps[9];
    p.hasBall = ps[10] === 1;
    p.possessionTime = ps[11];
    p.role = ps[12];
  });
  const b = w.ball;
  const bs = s.ball;
  [b.x, b.y, b.z, b.vx, b.vy, b.vz] = bs;
  b.ownerId = bs[6];
  b.ownerTeam = bs[7];
  b.lastTouchTeam = bs[8];
  b.passTargetId = bs[9];
  b.kickId = bs[10];
  b.isPowerShot = bs[11] === 1;
  b.isShot = bs[12] === 1;
  Object.assign(sim.match.data, s.match);
  w.stats = s.stats;
  sim.formations[0] = s.formations[0];
  sim.formations[1] = s.formations[1];
  s.humans.forEach((hs, i) => sim.humans[i]?.applyRemote(hs, w.players));
  sim.lastDt = s.dt;
  setSidesSwapped(s.sidesSwapped);
}
