// ============================================================
// NetSession — What the lobby and match scenes need from a network
// game, whatever carries it: LanSession (desktop LAN, the host runs
// the match) or OnlineSession (WebSocket to the online server, which
// runs the match). The scene that opens a game makes its session the
// active one (setNet); the lobby and MatchScene use net().
// ============================================================

import type { FormationId } from '../../core/config/GameplayConfig';
import type { GameSpeed } from '../../core/config/GameplayConfig';
import type { GuestPick, LobbyState, NetMatchSetup, OwnerOptions } from '../../core/net/Lobby';
import type { Snapshot } from '../../core/net/Snapshot';
import type { RawInput } from '../../core/systems/InputTypes';

/** host = the lobby owner (P1: LAN host or room creator); guest = P2. */
export type NetRole = 'host' | 'guest';
export type NetStatus = 'idle' | 'hosting' | 'joining' | 'connected' | 'closed';
export type NetControl = { t: 'pause' | 'resume' } | { t: 'formation'; id: FormationId };

type Listener<T> = (v: T) => void;

export class Emitter<T> {
  private fns = new Set<Listener<T>>();
  on(fn: Listener<T>): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  emit(v: T): void {
    for (const fn of [...this.fns]) fn(v);
  }
}

export interface NetSession {
  readonly kind: 'lan' | 'online';
  /** The scene with the game list / room entry: where a finished game returns to. */
  readonly menuScene: string;
  role: NetRole;
  status: NetStatus;
  /** Why the connection ended (shown to the player). */
  closeReason: string;
  lobby: LobbyState | null;
  /** P2's latest pick (LAN host side) / our own (P2 side). */
  guestPick: GuestPick;

  readonly onLobby: Emitter<LobbyState>;
  readonly onStatus: Emitter<NetStatus>;
  readonly onStart: Emitter<NetMatchSetup>;
  readonly onSnapshot: Emitter<Snapshot>;
  /** LAN host: the guest's input. */
  readonly onInput: Emitter<RawInput>;
  /** LAN host: pause / resume / formation requests from the guest. */
  readonly onControl: Emitter<NetControl>;

  /** Screen title (LAN / ONLINE). */
  title(): string;
  /** Owner's status line: how the other player gets in (addresses / room code). */
  joinInfo(): string;
  /** Owner: change the lobby. */
  updateLobby(change: Partial<LobbyState>): void;
  /** P2: send our choices. */
  pick(p: GuestPick): void;
  /** Owner: start the match (both sides receive onStart). */
  start(owner: OwnerOptions, speed: GameSpeed): void;
  /** After a match: back to the lobby (the owner resets it; P2 must ready up again). */
  backToLobby(): void;
  /** Leave the game for good. */
  leave(): void;
  /** Pause / resume / formation from a player who doesn't run the match. */
  sendControl(c: NetControl): void;
  sendInput(raw: RawInput): void;
  /** LAN host only. */
  sendSnapshot(s: Snapshot): void;
}

let active: NetSession | null = null;

/** Make `s` the session the lobby and the match use. */
export function setNet(s: NetSession): void {
  active = s;
}

/** The current network session (set by LanScene / OnlineScene). */
export function net(): NetSession {
  if (!active) throw new Error('no network session');
  return active;
}
