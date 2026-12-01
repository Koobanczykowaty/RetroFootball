// ============================================================
// Online server entry point (Node): WebSockets (package ws) in front
// of RoomServer, and the clock that steps every running match.
// Build and start: npm run server. Port: PORT (default 47780).
// RF_TEST=1 prints one RF_FULLTIME <json> line per finished match
// (used by scripts/online-test.mjs).
// ============================================================

import { WebSocketServer } from 'ws';
import type { Telemetry } from '../core/MatchEvents';
import { TICK_MS } from '../core/MatchSimulation';
import { RoomServer, type Room } from './RoomServer';

const port = Number(process.env.PORT) || 47780;
const testMode = !!process.env.RF_TEST;

/** Counts telemetry events of one match (test mode only). */
class EventCounter implements Telemetry {
  readonly events: Record<string, number> = {};
  event(name: string): void { this.events[name] = (this.events[name] ?? 0) + 1; }
  add(name: string, value: number): void { this.events[name] = (this.events[name] ?? 0) + value; }
  max(name: string, value: number): void { this.events[name] = Math.max(this.events[name] ?? 0, value); }
  state(): void {}
  goal(): void {}
}

const counters = new Map<Room, EventCounter>();
const rooms = new RoomServer({
  fixedCode: process.env.RF_TEST_CODE || undefined,
  telemetry: testMode ? (room) => {
    const c = new EventCounter();
    counters.set(room, c);
    return c;
  } : undefined,
  onFulltime: (room) => {
    if (!testMode || !room.sim) return;
    const result = { code: room.code, score: room.sim.match.data.score, events: counters.get(room)?.events ?? {} };
    console.log(`RF_FULLTIME ${JSON.stringify(result)}`);
    counters.delete(room);
  },
});

const wss = new WebSocketServer({ port, maxPayload: 64 * 1024 });
wss.on('connection', (ws) => {
  const conn = rooms.connect({
    send: (msg) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    },
    close: () => ws.close(),
  });
  ws.on('message', (data) => {
    let msg: unknown;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    rooms.message(conn, msg);
  });
  ws.on('close', () => rooms.disconnect(conn));
  ws.on('error', () => ws.close());
});
wss.on('listening', () => console.log(`RetroFootball server: ws://localhost:${port}`));

// The match clock: real time since the last run (setInterval is not exact;
// each MatchSimulation turns it into fixed ticks)
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  rooms.update(now - last);
  last = now;
}, TICK_MS);
