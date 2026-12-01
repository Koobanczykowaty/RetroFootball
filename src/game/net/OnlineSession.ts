// ============================================================
// OnlineSession — One online game (P3 stage 4) through the online
// server (src/server, protocol in RoomServer.ts) over a WebSocket,
// in the browser and the desktop app alike. The server runs the
// match; both players only send their input and draw its snapshots.
// The room creator owns the lobby (role 'host', P1); the player who
// joins with the code is P2 (role 'guest').
// ============================================================

import { GAME_VERSION } from '../../core/config/GameplayConfig';
import type { GameSpeed } from '../../core/config/GameplayConfig';
import type { GuestPick, LobbyState, NetMatchSetup, OwnerOptions } from '../../core/net/Lobby';
import type { Snapshot } from '../../core/net/Snapshot';
import type { RawInput } from '../../core/systems/InputTypes';
import { t } from '../config/i18n';
import { Emitter, NetControl, NetRole, NetSession, NetStatus } from './NetSession';

/** The server's port when the address doesn't name one. */
export const ONLINE_PORT = 47780;

/**
 * WebSocket URL for what the player typed: a host name or address
 * ("localhost", "192.168.1.5", "example.com:9000") or a full ws:// / wss:// URL.
 */
export function serverUrl(address: string): string {
  const a = address.trim();
  if (/^wss?:\/\//i.test(a)) return a;
  const hasPort = /:\d+$/.test(a);
  return `ws://${a}${hasPort ? '' : `:${ONLINE_PORT}`}`;
}

export class OnlineSession implements NetSession {
  readonly kind = 'online';
  readonly menuScene = 'OnlineScene';
  role: NetRole = 'host';
  status: NetStatus = 'idle';
  closeReason = '';
  lobby: LobbyState | null = null;
  guestPick: GuestPick = {};
  /** The room's code (shown to the owner, typed by P2). */
  code = '';
  setup: NetMatchSetup | null = null;

  readonly onLobby = new Emitter<LobbyState>();
  readonly onStatus = new Emitter<NetStatus>();
  readonly onStart = new Emitter<NetMatchSetup>();
  readonly onSnapshot = new Emitter<Snapshot>();
  /** Never fires online (the server runs the match). */
  readonly onInput = new Emitter<RawInput>();
  readonly onControl = new Emitter<NetControl>();

  private ws: WebSocket | null = null;
  /** Last input sent: input goes out only when it changes (the server keeps it). */
  private lastInput = '';

  title(): string {
    return t().online;
  }

  joinInfo(): string {
    return this.code ? t().onlineRoomCode(this.code) : '';
  }

  // ------------------------------------------------------------ start

  /** Create a room with these lobby defaults. */
  create(address: string, lobby: LobbyState): void {
    this.connect(address, 'host', { t: 'create', lobby });
  }

  /** Join the room with this code. */
  join(address: string, code: string): void {
    this.connect(address, 'guest', { t: 'join', code });
  }

  private connect(address: string, role: NetRole, first: unknown): void {
    this.close();
    this.role = role;
    this.lobby = null;
    this.setup = null;
    this.guestPick = {};
    this.code = '';
    this.closeReason = '';
    this.lastInput = '';
    this.setStatus('joining');
    let ws: WebSocket;
    try {
      ws = new WebSocket(serverUrl(address));
    } catch {
      this.fail('connection');
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.send({ t: 'hello', version: GAME_VERSION });
      this.send(first);
    };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      try {
        this.onMessage(JSON.parse(String(e.data)) as { t?: string } & Record<string, unknown>);
      } catch {
        // Not JSON: ignore
      }
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.ws = null;
      if (this.status !== 'idle') this.fail(this.closeReason || 'connection');
    };
  }

  /** Leave: tell the server, close the connection. */
  leave(): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.send({ t: 'leave' });
    this.close();
    this.lobby = null;
    this.setup = null;
    this.setStatus('idle');
  }

  private close(): void {
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  private fail(reason: string): void {
    this.closeReason = this.closeReason || reason;
    this.setup = null;
    this.close();
    this.setStatus('closed');
  }

  private setStatus(s: NetStatus): void {
    this.status = s;
    this.onStatus.emit(s);
  }

  // ------------------------------------------------------------ lobby and match

  updateLobby(change: Partial<LobbyState>): void {
    if (this.role !== 'host' || !this.lobby) return;
    this.lobby = { ...this.lobby, ...change };
    this.onLobby.emit(this.lobby);
    this.send({ t: 'lobby', change });
  }

  pick(p: GuestPick): void {
    this.guestPick = { ...this.guestPick, ...p };
    this.send({ t: 'pick', pick: this.guestPick });
  }

  start(owner: OwnerOptions, speed: GameSpeed): void {
    if (this.role === 'host') this.send({ t: 'start', owner, speed });
  }

  backToLobby(): void {
    this.setup = null;
    if (this.role !== 'host' || !this.lobby) return;
    this.lobby = { ...this.lobby, guestReady: false };
    this.send({ t: 'toLobby' });
  }

  sendControl(c: NetControl): void {
    this.send(c);
  }

  sendInput(raw: RawInput): void {
    const s = JSON.stringify(raw);
    if (s === this.lastInput) return;
    this.lastInput = s;
    this.send({ t: 'input', raw });
  }

  sendSnapshot(): void {
    // The server sends the snapshots
  }

  private send(msg: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  // ------------------------------------------------------------ messages

  private onMessage(m: { t?: string } & Record<string, unknown>): void {
    switch (m.t) {
      case 'welcome':
        this.code = String(m.code ?? '');
        break;
      case 'refused':
        this.closeReason = m.reason === 'version' ? `version ${String(m.version)}` : String(m.reason);
        this.fail(this.closeReason);
        break;
      case 'closed':
        this.closeReason = String(m.reason ?? 'left');
        break;
      case 'lobby': {
        this.lobby = m.lobby as LobbyState;
        this.onLobby.emit(this.lobby);
        // In the room once the first lobby arrives (the lobby scene needs it)
        if (this.status === 'joining') this.setStatus('connected');
        break;
      }
      case 'start':
        this.setup = m.setup as NetMatchSetup;
        this.lastInput = '';
        this.onStart.emit(this.setup);
        break;
      case 'snap':
        this.onSnapshot.emit(m.s as Snapshot);
        break;
    }
  }
}

/** The one online session of the app. */
export const online = new OnlineSession();
