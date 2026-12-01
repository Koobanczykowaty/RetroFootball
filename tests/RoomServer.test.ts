import { describe, expect, it } from 'vitest';
import { GAME_VERSION } from '../src/core/config/GameplayConfig';
import { TICK_MS } from '../src/core/MatchSimulation';
import { Rng } from '../src/core/Rng';
import { Conn, RoomServer, sanitizeRaw } from '../src/server/RoomServer';

/** A fake client: records what the server sends. */
class FakeClient {
  readonly got: Array<Record<string, unknown>> = [];
  closed = false;
  readonly conn: Conn;

  constructor(readonly server: RoomServer) {
    this.conn = server.connect({
      send: (msg) => this.got.push(JSON.parse(JSON.stringify(msg))),
      close: () => { this.closed = true; },
    });
  }

  say(msg: Record<string, unknown>): void {
    this.server.message(this.conn, msg);
  }

  last(t: string): Record<string, unknown> | undefined {
    return [...this.got].reverse().find((m) => m.t === t);
  }

  count(t: string): number {
    return this.got.filter((m) => m.t === t).length;
  }
}

function newServer(): RoomServer {
  const rng = new Rng(99);
  return new RoomServer({ random: () => rng.next() });
}

/** Owner creates a room, P2 joins it with the code. */
function openRoom(server = newServer(), minutes = 0.25) {
  const owner = new FakeClient(server);
  const guest = new FakeClient(server);
  owner.say({ t: 'hello', version: GAME_VERSION });
  owner.say({ t: 'create', lobby: { mode: 'versus', minutes, teams: ['orly', 'bociany'] } });
  const code = owner.last('welcome')!.code as string;
  guest.say({ t: 'hello', version: GAME_VERSION });
  guest.say({ t: 'join', code: code.toLowerCase() });
  return { server, owner, guest, code };
}

/** Run the server clock for `ms` of real time. */
function run(server: RoomServer, ms: number): void {
  for (let t = 0; t < ms; t += TICK_MS) server.update(TICK_MS);
}

describe('RoomServer', () => {
  it('creates a room with a 4-character code and lets P2 join it', () => {
    const { owner, guest, code } = openRoom();
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    expect(owner.last('welcome')).toMatchObject({ role: 'host', code });
    expect(guest.last('welcome')).toMatchObject({ role: 'guest', code });
    expect(owner.last('lobby')!.lobby).toMatchObject({ guestConnected: true, guestReady: false, teams: ['orly', 'bociany'] });
  });

  it('refuses another game version, a wrong code and a third player', () => {
    const server = newServer();
    const old = new FakeClient(server);
    old.say({ t: 'hello', version: '0.0.1' });
    expect(old.last('refused')).toMatchObject({ reason: 'version', version: GAME_VERSION });
    expect(old.closed).toBe(true);

    const lost = new FakeClient(server);
    lost.say({ t: 'hello', version: GAME_VERSION });
    lost.say({ t: 'join', code: 'ZZZZ' });
    expect(lost.last('refused')).toMatchObject({ reason: 'noRoom' });

    const { code } = openRoom(server);
    const third = new FakeClient(server);
    third.say({ t: 'hello', version: GAME_VERSION });
    third.say({ t: 'join', code });
    expect(third.last('refused')).toMatchObject({ reason: 'roomFull' });
  });

  it('ignores messages before hello and drops invalid lobby values', () => {
    const server = newServer();
    const c = new FakeClient(server);
    c.say({ t: 'create', lobby: {} });
    expect(server.rooms.size).toBe(0);
    c.say({ t: 'hello', version: GAME_VERSION });
    c.say({ t: 'create', lobby: { minutes: 9999, teams: ['orly', 'orly'], difficulty: 'godlike', mode: 'versus' } });
    const lobby = c.last('lobby')!.lobby as Record<string, unknown>;
    expect(lobby.minutes).toBe(4);
    expect(lobby.difficulty).toBe('normal');
    expect(sanitizeRaw({ moveX: 7, moveY: 'x', pass: 1, shoot: true })).toMatchObject({
      moveX: 1, moveY: 0, pass: false, shoot: true,
    });
  });

  it('P2 picks his team; START needs P2 ready and only the owner can start', () => {
    const { server, owner, guest } = openRoom();
    guest.say({ t: 'pick', pick: { team: 'zubry', formation: '3-2', ready: false } });
    owner.say({ t: 'start', owner: {}, speed: 'normal' });
    guest.say({ t: 'start', owner: {}, speed: 'normal' });
    expect(owner.count('start')).toBe(0);
    guest.say({ t: 'pick', pick: { team: 'zubry', formation: '3-2', ready: true } });
    expect(owner.last('lobby')!.lobby).toMatchObject({ guestReady: true, teams: ['orly', 'zubry'], formations: ['2-3', '3-2'] });
    owner.say({ t: 'start', owner: { passAssist: 'manual' }, speed: 'fast' });
    const setup = owner.last('start')!.setup as Record<string, unknown>;
    expect(guest.last('start')!.setup).toEqual(setup);
    expect(setup).toMatchObject({ teams: ['orly', 'zubry'], speed: 'fast' });
    expect(server.rooms.values().next().value!.sim).not.toBeNull();
  });

  it('runs the match: inputs reach the right human, both get the same snapshots, full time', () => {
    const { server, owner, guest } = openRoom();
    guest.say({ t: 'pick', pick: { ready: true } });
    owner.say({ t: 'start', owner: {}, speed: 'normal' });
    const room = [...server.rooms.values()][0];
    // P2 holds right: the player P2 controls must move right
    guest.say({ t: 'input', raw: { moveX: 1, moveY: 0 } });
    run(server, 3000);
    const p2 = room.sim!.humans[1].controlled!;
    expect(p2.vx).toBeGreaterThan(0);
    expect(owner.count('snap')).toBe(guest.count('snap'));
    expect(owner.count('snap')).toBeGreaterThan(100);
    // Pause from P2 stops the clock for both
    guest.say({ t: 'pause' });
    run(server, 200);
    expect((owner.last('snap')!.s as { match: { state: string } }).match.state).toBe('paused');
    owner.say({ t: 'resume' });
    // A 0.25-minute match ends well within a minute of real time
    run(server, 60_000);
    expect(room.finished).toBe(true);
    expect((guest.last('snap')!.s as { match: { state: string } }).match.state).toBe('fulltime');
  });

  it('after the match the owner returns to the lobby and P2 must ready up again', () => {
    const { server, owner, guest } = openRoom();
    guest.say({ t: 'pick', pick: { ready: true } });
    owner.say({ t: 'start', owner: {}, speed: 'normal' });
    run(server, 60_000);
    owner.say({ t: 'toLobby' });
    const room = [...server.rooms.values()][0];
    expect(room.setup).toBeNull();
    expect(guest.last('lobby')!.lobby).toMatchObject({ guestConnected: true, guestReady: false });
  });

  it('P2 leaving the lobby keeps the room; the owner leaving closes it', () => {
    const { server, owner, guest, code } = openRoom();
    server.disconnect(guest.conn);
    expect(server.rooms.has(code)).toBe(true);
    expect(owner.last('lobby')!.lobby).toMatchObject({ guestConnected: false });
    const next = new FakeClient(server);
    next.say({ t: 'hello', version: GAME_VERSION });
    next.say({ t: 'join', code });
    expect(next.last('welcome')).toBeDefined();
    owner.say({ t: 'leave' });
    expect(server.rooms.size).toBe(0);
    expect(next.last('closed')).toMatchObject({ reason: 'left' });
    expect(next.closed).toBe(true);
  });

  it('someone leaving during a match ends it for the other player', () => {
    const { server, owner, guest } = openRoom();
    guest.say({ t: 'pick', pick: { ready: true } });
    owner.say({ t: 'start', owner: {}, speed: 'normal' });
    run(server, 1000);
    server.disconnect(guest.conn);
    expect(owner.last('closed')).toMatchObject({ reason: 'left' });
    expect(server.rooms.size).toBe(0);
  });
});
