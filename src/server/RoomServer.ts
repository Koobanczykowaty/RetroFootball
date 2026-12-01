// ============================================================
// RoomServer — The online game server's logic (P3 stage 4), without
// any networking: rooms with a short code, the lobby, and the match
// itself, run here on the core MatchSimulation. Both players only
// send their input and get snapshots (like a LAN guest), so neither
// has a latency advantage. src/server/main.ts connects it to
// WebSockets; tests drive it with fake connections.
//
// Protocol (JSON objects, field t), client → server:
//   hello {version}                      first message, always
//   create {lobby}  |  join {code}       → welcome {role, code} | refused {reason}
//   lobby {change}        (owner)        pick {pick}      (P2)
//   start {owner, speed}  (owner, P2 ready)
//   input {raw}  pause  resume  formation {id}
//   toLobby               (owner, after the match)        leave
// server → client:
//   welcome {role, code}  refused {reason, version?}  lobby {lobby}
//   start {setup}  snap {s}  closed {reason}
// The owner (P1) leaving, or either player leaving once a match was
// started, closes the room for both ('left'). P2 leaving the lobby
// keeps the room open for another P2.
// ============================================================

import {
  DIFFICULTIES, FORMATION_IDS, GAME_VERSION, STADIUMS, TEAMS,
} from '../core/config/GameplayConfig';
import type { FormationId, GameSpeed } from '../core/config/GameplayConfig';
import type { Telemetry } from '../core/MatchEvents';
import { MatchSimulation } from '../core/MatchSimulation';
import {
  applyGuestPick, GuestPick, LobbyState, matchOptionsFrom, matchSetupFrom, NetMatchSetup, OwnerOptions,
} from '../core/net/Lobby';
import { takeSnapshot } from '../core/net/Snapshot';
import { EMPTY_RAW, RawInput } from '../core/systems/InputTypes';

/** One client connection, as the transport sees it. */
export interface Peer {
  send(msg: unknown): void;
  /** Close the connection (after the last message). */
  close(): void;
}

/** Longest frame the server simulates at once (like the client's clamp). */
const MAX_STEP_MS = 50;
/** Rooms at most (a full server refuses new ones). */
export const MAX_ROOMS = 500;
/** Letters for room codes: no 0/O, 1/I/L lookalikes. */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export interface RoomServerOptions {
  /** Randomness for codes, seeds and stadiums (tests pass a seeded one). */
  random?: () => number;
  /** Telemetry per match (test runs print it). */
  telemetry?: (room: Room) => Telemetry | null;
  /** Test runs: the code of the first room (when free), so the test knows it in advance. */
  fixedCode?: string;
  /** Called when a match reaches full time. */
  onFulltime?: (room: Room) => void;
}

type Msg = { t?: unknown } & Record<string, unknown>;

// ------------------------------------------------------------ validation
// Anything from a client is untrusted: unknown values are dropped.

const SPEEDS: GameSpeed[] = ['slow', 'normal', 'fast'];
const TEAM_IDS = TEAMS.map((t) => t.id);
const STADIUM_CHOICES: string[] = ['random', ...STADIUMS];

const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const bool = (v: unknown) => v === true;
const axis = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

export function sanitizeRaw(v: unknown): RawInput {
  if (!v || typeof v !== 'object') return { ...EMPTY_RAW };
  const r = v as Record<string, unknown>;
  return {
    moveX: axis(r.moveX), moveY: axis(r.moveY), sprint: bool(r.sprint), pass: bool(r.pass),
    shoot: bool(r.shoot), lob: bool(r.lob), switchPlayer: bool(r.switchPlayer),
  };
}

function sanitizeLobbyChange(v: unknown): Partial<LobbyState> {
  if (!v || typeof v !== 'object') return {};
  const c = v as Record<string, unknown>;
  const out: Partial<LobbyState> = {};
  if (oneOf(['versus', 'coop'] as const, c.mode)) out.mode = c.mode;
  if (typeof c.minutes === 'number' && c.minutes >= 0.25 && c.minutes <= 10) out.minutes = c.minutes;
  if (oneOf(DIFFICULTIES, c.difficulty)) out.difficulty = c.difficulty;
  if (oneOf(STADIUM_CHOICES, c.stadium)) out.stadium = c.stadium as LobbyState['stadium'];
  if (Array.isArray(c.teams) && c.teams.length === 2 && c.teams.every((id) => oneOf(TEAM_IDS, id))
    && c.teams[0] !== c.teams[1]) {
    out.teams = [c.teams[0], c.teams[1]];
  }
  if (Array.isArray(c.formations) && c.formations.length === 2 && c.formations.every((f) => oneOf(FORMATION_IDS, f))) {
    out.formations = [c.formations[0], c.formations[1]];
  }
  return out;
}

function sanitizePick(v: unknown): GuestPick {
  if (!v || typeof v !== 'object') return {};
  const p = v as Record<string, unknown>;
  const out: GuestPick = { ready: bool(p.ready) };
  if (oneOf(TEAM_IDS, p.team)) out.team = p.team;
  if (oneOf(FORMATION_IDS, p.formation)) out.formation = p.formation;
  if (oneOf(['auto', 'manual'] as const, p.passAssist)) out.passAssist = p.passAssist;
  if (oneOf(['auto', 'manual'] as const, p.lobAssist)) out.lobAssist = p.lobAssist;
  return out;
}

function sanitizeOwner(v: unknown): OwnerOptions {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    passAssist: oneOf(['auto', 'manual'] as const, o.passAssist) ? o.passAssist : 'auto',
    lobAssist: oneOf(['auto', 'manual'] as const, o.lobAssist) ? o.lobAssist : 'manual',
  };
}

const DEFAULT_LOBBY: LobbyState = {
  mode: 'versus', minutes: 4, difficulty: 'normal', stadium: 'random',
  teams: [TEAMS[0].id, TEAMS[1].id], formations: ['2-3', '2-3'], guestConnected: false, guestReady: false,
};

// ------------------------------------------------------------ connections

export class Conn {
  /** Sent a valid hello. */
  greeted = false;
  room: Room | null = null;
  /** 0 = owner (P1), 1 = P2. */
  index = 0;
  input: RawInput = { ...EMPTY_RAW };

  constructor(readonly peer: Peer) {}

  send(msg: unknown): void {
    this.peer.send(msg);
  }
}

export class Room {
  lobby: LobbyState;
  guestPick: GuestPick = {};
  readonly players: [Conn, Conn | null];
  setup: NetMatchSetup | null = null;
  sim: MatchSimulation | null = null;
  /** The final whistle was sent; the match isn't stepped any more. */
  finished = false;

  constructor(readonly code: string, owner: Conn, lobby: LobbyState) {
    this.players = [owner, null];
    this.lobby = { ...lobby, guestConnected: false, guestReady: false };
  }

  broadcast(msg: unknown): void {
    for (const c of this.players) c?.send(msg);
  }

  sendLobby(): void {
    this.broadcast({ t: 'lobby', lobby: this.lobby });
  }
}

export class RoomServer {
  readonly rooms = new Map<string, Room>();
  private readonly random: () => number;

  constructor(private readonly opts: RoomServerOptions = {}) {
    this.random = opts.random ?? Math.random;
  }

  /** A new connection; feed its messages to `message` and its end to `disconnect`. */
  connect(peer: Peer): Conn {
    return new Conn(peer);
  }

  message(c: Conn, data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const m = data as Msg;
    if (!c.greeted) {
      if (m.t !== 'hello') return;
      if (m.version !== GAME_VERSION) {
        c.send({ t: 'refused', reason: 'version', version: GAME_VERSION });
        c.peer.close();
        return;
      }
      c.greeted = true;
      return;
    }
    const room = c.room;
    switch (m.t) {
      case 'create':
        if (!room) this.create(c, m.lobby);
        break;
      case 'join':
        if (!room) this.join(c, m.code);
        break;
      case 'lobby':
        if (room && c.index === 0 && !room.setup) {
          room.lobby = { ...room.lobby, ...sanitizeLobbyChange(m.change) };
          // A mode change makes P2 confirm again
          if (sanitizeLobbyChange(m.change).mode) room.lobby.guestReady = false;
          room.sendLobby();
        }
        break;
      case 'pick':
        if (room && c.index === 1) {
          room.guestPick = sanitizePick(m.pick);
          room.lobby = applyGuestPick(room.lobby, room.guestPick);
          room.sendLobby();
        }
        break;
      case 'start':
        if (room && c.index === 0) this.start(room, sanitizeOwner(m.owner), oneOf(SPEEDS, m.speed) ? m.speed : 'normal');
        break;
      case 'input':
        c.input = sanitizeRaw(m.raw);
        break;
      case 'pause':
        if (room?.sim && !room.finished) room.sim.pause();
        break;
      case 'resume':
        if (room?.sim && !room.finished) room.sim.resume(this.inputs(room));
        break;
      case 'formation':
        if (room?.sim && !room.finished && oneOf(FORMATION_IDS, m.id)) {
          room.sim.changeFormation(room.sim.humans[c.index].team, m.id as FormationId);
        }
        break;
      case 'toLobby':
        if (room && c.index === 0 && room.setup) {
          room.setup = null;
          room.sim = null;
          room.finished = false;
          room.guestPick = { ...room.guestPick, ready: false };
          room.lobby = { ...room.lobby, guestReady: false };
          room.sendLobby();
        }
        break;
      case 'leave':
        this.disconnect(c);
        c.peer.close();
        break;
    }
  }

  /** The connection ended (or the player left). */
  disconnect(c: Conn): void {
    const room = c.room;
    if (!room) return;
    c.room = null;
    if (c.index === 1 && !room.setup) {
      // P2 left the lobby: wait for another one
      room.players[1] = null;
      room.guestPick = {};
      room.lobby = { ...room.lobby, guestConnected: false, guestReady: false };
      room.sendLobby();
      return;
    }
    // The owner left, or someone left during / after a match: the game is over
    this.rooms.delete(room.code);
    for (const other of room.players) {
      if (!other || other === c) continue;
      other.room = null;
      other.send({ t: 'closed', reason: 'left' });
      other.peer.close();
    }
  }

  /** Advance every running match by `realMs` and send the snapshots. */
  update(realMs: number): void {
    const ms = Math.min(realMs, MAX_STEP_MS);
    for (const room of this.rooms.values()) {
      const sim = room.sim;
      if (!sim || room.finished) continue;
      sim.step(ms, this.inputs(room));
      const events = sim.drainEvents();
      room.broadcast({ t: 'snap', s: takeSnapshot(sim, events) });
      if (sim.state === 'fulltime') {
        room.finished = true;
        this.opts.onFulltime?.(room);
      }
    }
  }

  // ------------------------------------------------------------ rooms

  private create(c: Conn, lobby: unknown): void {
    if (this.rooms.size >= MAX_ROOMS) {
      c.send({ t: 'refused', reason: 'full' });
      return;
    }
    const fixed = this.opts.fixedCode;
    const code = fixed && !this.rooms.has(fixed) ? fixed : this.newCode();
    const room = new Room(code, c, { ...DEFAULT_LOBBY, ...sanitizeLobbyChange(lobby) });
    this.rooms.set(code, room);
    c.room = room;
    c.index = 0;
    c.send({ t: 'welcome', role: 'host', code });
    room.sendLobby();
  }

  private join(c: Conn, code: unknown): void {
    const room = typeof code === 'string' ? this.rooms.get(code.toUpperCase()) : undefined;
    if (!room) {
      c.send({ t: 'refused', reason: 'noRoom' });
      return;
    }
    if (room.players[1] || room.setup) {
      c.send({ t: 'refused', reason: 'roomFull' });
      return;
    }
    room.players[1] = c;
    c.room = room;
    c.index = 1;
    room.guestPick = {};
    room.lobby = { ...room.lobby, guestConnected: true, guestReady: false };
    c.send({ t: 'welcome', role: 'guest', code: room.code });
    room.sendLobby();
  }

  private start(room: Room, owner: OwnerOptions, speed: GameSpeed): void {
    if (room.setup || !room.players[1] || !room.lobby.guestReady) return;
    const setup = matchSetupFrom(room.lobby, room.guestPick, owner, speed, this.random);
    room.setup = setup;
    room.finished = false;
    room.sim = new MatchSimulation(matchOptionsFrom(setup, this.opts.telemetry?.(room) ?? null));
    for (const p of room.players) if (p) p.input = { ...EMPTY_RAW };
    room.broadcast({ t: 'start', setup });
  }

  private inputs(room: Room): RawInput[] {
    return room.players.map((p) => p?.input ?? { ...EMPTY_RAW });
  }

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(this.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
  }
}
