// ============================================================
// LanSession — One LAN game between a host and a guest (P3 stage 3).
// Lives across scenes (menu → lobby → match → lobby) as a module
// singleton. Holds the lobby state and speaks the protocol; scenes
// subscribe to what they need.
//
// Protocol (JSON objects, field t):
//   guest → host  hello {version}            host → guest  welcome | refused {reason}
//   host → guest  lobby {LobbyState}         guest → host  pick {GuestPick}
//   host → guest  start {NetMatchSetup}
//   guest → host  input {raw}                host → guest  snap {Snapshot}
//   either        pause | resume | formation {id} | leave
// The host runs the match (core MatchSimulation); the guest only
// sends its input and draws the snapshots. A disconnect ends the match.
// ============================================================

import { FORMATION_IDS, GAME_VERSION, STADIUMS } from '../../core/config/GameplayConfig';
import type { Difficulty, FormationId, GameSpeed, StadiumId } from '../../core/config/GameplayConfig';
import type { HumanOptions } from '../../core/HumanControl';
import type { Snapshot } from '../../core/net/Snapshot';
import type { RawInput } from '../../core/systems/InputTypes';
import { desktopApp, LanBridge, LanEvent, LanHost } from '../platform/Desktop';

export type LanRole = 'host' | 'guest';
export type LanMode = 'versus' | 'coop';
export type StadiumChoice = 'random' | StadiumId;

/** What the lobby shows; the host owns it and sends it to the guest. */
export interface LobbyState {
  mode: LanMode;
  minutes: number;
  difficulty: Difficulty;
  stadium: StadiumChoice;
  /** Team on side 0 (the host, P1) and side 1 (the guest in versus, the CPU in co-op). */
  teams: [string, string];
  /** Side 0's formation (shared in co-op) and the guest's own (versus). */
  formations: [FormationId, FormationId];
  guestConnected: boolean;
  guestReady: boolean;
}

/** What the guest chooses in the lobby. */
export interface GuestPick {
  /** Versus: the guest's team (side 1). */
  team?: string;
  formation?: FormationId;
  ready?: boolean;
  /** The guest's own aim assists (SETTINGS). */
  passAssist?: HumanOptions['passAssist'];
  lobAssist?: HumanOptions['lobAssist'];
}

/** Everything both sides need to build the same match. */
export interface NetMatchSetup {
  seed: number;
  mode: LanMode;
  minutes: number;
  difficulty: Difficulty;
  stadium: StadiumId;
  teams: [string, string];
  formations: [FormationId, FormationId];
  /** P1 (host) and P2 (guest). */
  humans: [HumanOptions, HumanOptions];
  /** The host's game speed (SETTINGS). */
  speed: GameSpeed;
}

/**
 * Host: the match to start from the lobby. The host is P1 on side 0; the
 * guest is P2 on side 1 (versus) or also on side 0 (co-op, against the CPU
 * team on side 1, which gets a random formation like any CPU team).
 */
export function matchSetupFrom(
  lobby: LobbyState, guest: GuestPick, host: Pick<HumanOptions, 'passAssist' | 'lobAssist'>, speed: GameSpeed,
): NetMatchSetup {
  const coop = lobby.mode === 'coop';
  const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
  return {
    seed: Math.floor(Math.random() * 0x100000000) >>> 0,
    mode: lobby.mode,
    minutes: lobby.minutes,
    difficulty: lobby.difficulty,
    stadium: lobby.stadium === 'random' ? pick(STADIUMS) : lobby.stadium,
    teams: [...lobby.teams],
    formations: [lobby.formations[0], coop ? pick(FORMATION_IDS) : lobby.formations[1]],
    humans: [
      { team: 0, marker: 'p1', ...host },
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

export type LanStatus = 'idle' | 'hosting' | 'joining' | 'connected' | 'closed';

type Listener<T> = (v: T) => void;

class Emitter<T> {
  private fns = new Set<Listener<T>>();
  on(fn: Listener<T>): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  emit(v: T): void {
    for (const fn of [...this.fns]) fn(v);
  }
}

export class LanSession {
  role: LanRole = 'host';
  status: LanStatus = 'idle';
  /** Why the connection ended (shown to the player). */
  closeReason = '';
  /** This machine's addresses while hosting (for "join with IP"). */
  addresses: string[] = [];
  hosts: LanHost[] = [];
  lobby: LobbyState | null = null;
  /** Latest pick from the guest (host side) / our own (guest side). */
  guestPick: GuestPick = {};
  /** Setup of the match being played. */
  setup: NetMatchSetup | null = null;

  readonly onLobby = new Emitter<LobbyState>();
  readonly onHosts = new Emitter<LanHost[]>();
  readonly onStatus = new Emitter<LanStatus>();
  readonly onStart = new Emitter<NetMatchSetup>();
  readonly onSnapshot = new Emitter<Snapshot>();
  readonly onInput = new Emitter<RawInput>();
  /** Pause / resume / formation requests from the other side. */
  readonly onControl = new Emitter<{ t: 'pause' | 'resume' } | { t: 'formation'; id: FormationId }>();
  readonly onError = new Emitter<string>();

  private unsubscribe: (() => void) | null = null;

  private get bridge(): LanBridge | null {
    return desktopApp()?.lan ?? null;
  }

  private listen(): void {
    if (this.unsubscribe || !this.bridge) return;
    this.unsubscribe = this.bridge.onEvent((e) => this.onEvent(e));
  }

  private setStatus(s: LanStatus): void {
    this.status = s;
    this.onStatus.emit(s);
  }

  // ------------------------------------------------------------ start

  /** Host a game with the given lobby defaults. */
  host(lobby: LobbyState): void {
    this.listen();
    this.role = 'host';
    this.lobby = { ...lobby, guestConnected: false, guestReady: false };
    this.guestPick = {};
    this.setup = null;
    this.closeReason = '';
    this.setStatus('hosting');
    this.bridge?.host({ version: GAME_VERSION });
  }

  /** Look for games on the LAN (updates `hosts`). */
  discover(): void {
    this.listen();
    this.bridge?.discover();
  }

  /** Join a host by address. */
  join(address: string): void {
    this.listen();
    this.role = 'guest';
    this.lobby = null;
    this.setup = null;
    this.closeReason = '';
    this.setStatus('joining');
    this.bridge?.join(address);
  }

  /** Leave: tell the other side, close everything. */
  leave(): void {
    if (this.status === 'connected') this.send({ t: 'leave' });
    this.bridge?.stop();
    this.lobby = null;
    this.setup = null;
    this.setStatus('idle');
  }

  // ------------------------------------------------------------ lobby

  /** Host: change the lobby and send it to the guest. */
  updateLobby(change: Partial<LobbyState>): void {
    if (this.role !== 'host' || !this.lobby) return;
    this.lobby = { ...this.lobby, ...change };
    this.sendLobby();
  }

  private sendLobby(): void {
    if (this.lobby) {
      this.send({ t: 'lobby', lobby: this.lobby });
      this.onLobby.emit(this.lobby);
    }
  }

  /** Guest: send our choices. */
  pick(p: GuestPick): void {
    this.guestPick = { ...this.guestPick, ...p };
    this.send({ t: 'pick', pick: this.guestPick });
  }

  /** Host: start the match (both sides receive onStart). */
  startMatch(setup: NetMatchSetup): void {
    this.setup = setup;
    this.send({ t: 'start', setup });
    this.onStart.emit(setup);
  }

  /** Host, after a match: back to the lobby (the guest must ready up again). */
  backToLobby(): void {
    if (this.role !== 'host' || !this.lobby) return;
    this.setup = null;
    this.lobby = { ...this.lobby, guestReady: false };
    this.guestPick = { ...this.guestPick, ready: false };
    this.sendLobby();
  }

  // ------------------------------------------------------------ match

  send(msg: unknown): void {
    this.bridge?.send(msg);
  }

  sendInput(raw: RawInput): void {
    this.send({ t: 'input', raw });
  }

  sendSnapshot(s: Snapshot): void {
    this.send({ t: 'snap', s });
  }

  // ------------------------------------------------------------ events

  private onEvent(e: LanEvent): void {
    switch (e.type) {
      case 'hosting':
        this.addresses = e.addresses;
        this.onStatus.emit(this.status);
        break;
      case 'hosts':
        this.hosts = e.hosts;
        this.onHosts.emit(e.hosts);
        break;
      case 'connected':
        if (this.role === 'guest') this.send({ t: 'hello', version: GAME_VERSION });
        break;
      case 'message':
        this.onMessage(e.data as { t?: string } & Record<string, unknown>);
        break;
      case 'closed':
        if (this.role === 'host' && this.lobby && !this.setup) {
          // Guest left the lobby: keep hosting, wait for another
          this.lobby = { ...this.lobby, guestConnected: false, guestReady: false };
          this.onLobby.emit(this.lobby);
          this.setStatus('hosting');
        } else if (this.status !== 'idle') {
          this.closeReason = this.closeReason || e.reason;
          this.setup = null;
          this.setStatus('closed');
        }
        break;
      case 'error':
        this.onError.emit(e.message);
        if (this.status === 'joining') {
          this.closeReason = e.message;
          this.setStatus('closed');
        }
        break;
    }
  }

  private onMessage(m: { t?: string } & Record<string, unknown>): void {
    switch (m.t) {
      // ---- host side
      case 'hello':
        if (this.role !== 'host' || !this.lobby) return;
        if (m.version !== GAME_VERSION) {
          this.send({ t: 'refused', reason: 'version', version: GAME_VERSION });
          return;
        }
        this.send({ t: 'welcome' });
        this.lobby = { ...this.lobby, guestConnected: true, guestReady: false };
        this.guestPick = {};
        this.setStatus('connected');
        this.sendLobby();
        break;
      case 'pick':
        if (this.role !== 'host' || !this.lobby) return;
        this.guestPick = m.pick as GuestPick;
        this.lobby = {
          ...this.lobby,
          guestReady: !!this.guestPick.ready,
          teams: this.lobby.mode === 'versus' && this.guestPick.team && this.guestPick.team !== this.lobby.teams[0]
            ? [this.lobby.teams[0], this.guestPick.team] : this.lobby.teams,
          formations: this.lobby.mode === 'versus' && this.guestPick.formation
            ? [this.lobby.formations[0], this.guestPick.formation] : this.lobby.formations,
        };
        this.sendLobby();
        break;
      case 'input':
        if (this.role === 'host') this.onInput.emit(m.raw as RawInput);
        break;
      // ---- guest side
      case 'welcome':
        this.setStatus('connected');
        break;
      case 'refused':
        this.closeReason = m.reason === 'version' ? `version ${String(m.version)}` : String(m.reason);
        this.bridge?.stop();
        this.setStatus('closed');
        break;
      case 'lobby':
        this.lobby = m.lobby as LobbyState;
        this.setup = null;
        this.onLobby.emit(this.lobby);
        break;
      case 'start':
        this.setup = m.setup as NetMatchSetup;
        this.onStart.emit(this.setup);
        break;
      case 'snap':
        this.onSnapshot.emit(m.s as Snapshot);
        break;
      // ---- both
      case 'pause':
      case 'resume':
        this.onControl.emit({ t: m.t });
        break;
      case 'formation':
        this.onControl.emit({ t: 'formation', id: m.id as FormationId });
        break;
      case 'leave':
        this.closeReason = 'left';
        break;
    }
  }
}

/** The one LAN session of the app. */
export const lan = new LanSession();
