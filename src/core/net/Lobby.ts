// ============================================================
// Lobby — What two networked players agree on before a match, shared
// by the LAN host (game/net/LanSession) and the online server
// (src/server). The lobby owner (P1: the LAN host, or the player who
// created the online room) sets the match; the other player (P2)
// picks his own team and formation (versus) and says READY.
// ============================================================

import {
  AI_PROFILES, FORMATION_IDS, GAME_SPEED_SCALE, STADIUMS, TEAMMATE_PROFILE,
} from '../config/GameplayConfig';
import type { Difficulty, FormationId, GameSpeed, StadiumId } from '../config/GameplayConfig';
import type { HumanOptions } from '../HumanControl';
import type { Telemetry } from '../MatchEvents';
import type { MatchOptions } from '../MatchSimulation';

export type NetMode = 'versus' | 'coop';
export type StadiumChoice = 'random' | StadiumId;

/** What the lobby shows; the owner sets it (through the server online). */
export interface LobbyState {
  mode: NetMode;
  minutes: number;
  difficulty: Difficulty;
  stadium: StadiumChoice;
  /** Team on side 0 (the owner, P1) and side 1 (P2 in versus, the CPU in co-op). */
  teams: [string, string];
  /** Side 0's formation (shared in co-op) and P2's own (versus). */
  formations: [FormationId, FormationId];
  guestConnected: boolean;
  guestReady: boolean;
}

/** What P2 chooses in the lobby. */
export interface GuestPick {
  /** Versus: P2's team (side 1). */
  team?: string;
  formation?: FormationId;
  ready?: boolean;
  /** P2's own aim assists (SETTINGS). */
  passAssist?: HumanOptions['passAssist'];
  lobAssist?: HumanOptions['lobAssist'];
}

/** P1's own options sent with START. */
export type OwnerOptions = Pick<HumanOptions, 'passAssist' | 'lobAssist'>;

/** Everything both sides need to build the same match. */
export interface NetMatchSetup {
  seed: number;
  mode: NetMode;
  minutes: number;
  difficulty: Difficulty;
  stadium: StadiumId;
  teams: [string, string];
  formations: [FormationId, FormationId];
  /** P1 (owner) and P2. */
  humans: [HumanOptions, HumanOptions];
  /** The owner's game speed (SETTINGS). */
  speed: GameSpeed;
}

/** The lobby after P2's pick: his readiness, and in versus his team and formation. */
export function applyGuestPick(lobby: LobbyState, pick: GuestPick): LobbyState {
  const versus = lobby.mode === 'versus';
  return {
    ...lobby,
    guestReady: !!pick.ready,
    teams: versus && pick.team && pick.team !== lobby.teams[0] ? [lobby.teams[0], pick.team] : lobby.teams,
    formations: versus && pick.formation ? [lobby.formations[0], pick.formation] : lobby.formations,
  };
}

/**
 * The match to start from the lobby. P1 is on side 0; P2 on side 1 (versus)
 * or also on side 0 (co-op, against the CPU team on side 1, which gets a
 * random formation like any CPU team).
 * @param random the caller's randomness (seed, stadium, CPU formation); the core has none of its own
 */
export function matchSetupFrom(
  lobby: LobbyState, guest: GuestPick, owner: OwnerOptions, speed: GameSpeed, random: () => number,
): NetMatchSetup {
  const coop = lobby.mode === 'coop';
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  return {
    seed: Math.floor(random() * 0x100000000) >>> 0,
    mode: lobby.mode,
    minutes: lobby.minutes,
    difficulty: lobby.difficulty,
    stadium: lobby.stadium === 'random' ? pick(STADIUMS) : lobby.stadium,
    teams: [...lobby.teams],
    formations: [lobby.formations[0], coop ? pick(FORMATION_IDS) : lobby.formations[1]],
    humans: [
      { team: 0, marker: 'p1', ...owner },
      {
        team: coop ? 0 : 1,
        marker: 'p2',
        passAssist: guest.passAssist ?? 'auto',
        lobAssist: guest.lobAssist ?? 'manual',
      },
    ],
    speed,
  };
}

/** The MatchSimulation options for a setup: the same on the host, the guests and the server. */
export function matchOptionsFrom(setup: NetMatchSetup, telemetry: Telemetry | null = null): MatchOptions {
  const humanTeams = setup.humans.map((h) => h.team);
  const profileFor = (team: number) => (humanTeams.includes(team) ? TEAMMATE_PROFILE : AI_PROFILES[setup.difficulty]);
  return {
    seed: setup.seed,
    minutes: setup.minutes,
    mustHaveWinner: false,
    formations: [...setup.formations],
    profiles: [profileFor(0), profileFor(1)],
    humans: [...setup.humans],
    speedScale: GAME_SPEED_SCALE[setup.speed],
    telemetry,
  };
}
