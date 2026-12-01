// ============================================================
// LAN networking for the desktop app (Electron main process, P3
// stage 3). Node built-ins only:
// - Discovery: a host broadcasts a small UDP datagram every second
//   on DISCOVERY_PORT; players browsing for games listen there.
// - Connection: TCP on GAME_PORT, newline-delimited JSON messages.
//   One host and one guest (2 players); a second guest is refused.
// The renderer (the game) talks to this module through IPC (see
// main.cjs / preload.cjs): it only sees "connected", "message",
// "closed" and "hosts" events and sends plain objects.
// ============================================================

const dgram = require('node:dgram');
const net = require('node:net');
const os = require('node:os');

const GAME_PORT = 47770;
const DISCOVERY_PORT = 47771;
const BEACON_MS = 1000;
/** A host not heard from for this long disappears from the list. */
const HOST_TTL_MS = 3500;
const MAGIC = 'RetroFootball-LAN';

/** IPv4 addresses of this machine (for "your address" and broadcasting). */
function localAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ address: a.address, netmask: a.netmask });
    }
  }
  return out;
}

/** Directed broadcast address of an interface (e.g. 192.168.1.255). */
function broadcastOf({ address, netmask }) {
  const a = address.split('.').map(Number);
  const m = netmask.split('.').map(Number);
  return a.map((v, i) => (v & m[i]) | (~m[i] & 255)).join('.');
}

/** Newline-delimited JSON over a TCP socket. */
function wrapSocket(socket, onMessage, onClose) {
  let buffer = '';
  let closed = false;
  socket.setNoDelay(true);
  socket.setEncoding('utf8');
  socket.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        onMessage(JSON.parse(line));
      } catch {
        // Ignore a malformed line
      }
    }
  });
  const close = (reason) => {
    if (closed) return;
    closed = true;
    onClose(reason);
  };
  socket.on('close', () => close('closed'));
  socket.on('error', (e) => close(e.code || 'error'));
  return {
    send(msg) {
      if (!closed && !socket.destroyed) socket.write(`${JSON.stringify(msg)}\n`);
    },
    close() {
      socket.destroy();
    },
  };
}

class Lan {
  /** @param emit (event) => void, forwards events to the renderer */
  constructor(emit) {
    this.emit = emit;
    this.server = null;
    this.beacon = null;
    this.beaconTimer = null;
    this.listener = null;
    this.hosts = new Map();
    this.hostsTimer = null;
    this.peer = null;
  }

  // ------------------------------------------------------------ host

  /** Start hosting: accept one guest, advertise the game on the LAN. */
  host(info) {
    this.stop();
    const server = net.createServer((socket) => {
      if (this.peer) {
        // Only one guest: refuse politely
        socket.end(`${JSON.stringify({ t: 'refused', reason: 'full' })}\n`);
        return;
      }
      this.attach(socket);
    });
    server.on('error', (e) => this.emit({ type: 'error', message: e.code || String(e) }));
    server.listen(GAME_PORT, () => {
      this.emit({ type: 'hosting', port: GAME_PORT, addresses: localAddresses().map((a) => a.address) });
    });
    this.server = server;

    // Advertise every second on every interface
    const beacon = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    beacon.on('error', () => {});
    beacon.bind(() => {
      beacon.setBroadcast(true);
      const send = () => {
        const msg = Buffer.from(JSON.stringify({
          magic: MAGIC, name: info.name || os.hostname(), version: info.version, port: GAME_PORT, full: !!this.peer,
        }));
        const targets = new Set(['255.255.255.255', ...localAddresses().map(broadcastOf)]);
        for (const t of targets) beacon.send(msg, DISCOVERY_PORT, t, () => {});
      };
      send();
      this.beaconTimer = setInterval(send, BEACON_MS);
    });
    this.beacon = beacon;
  }

  // ------------------------------------------------------------ browse

  /** Listen for hosts on the LAN; emits { type: 'hosts', hosts: [...] }. */
  discover() {
    this.stopDiscover();
    const listener = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    listener.on('error', (e) => this.emit({ type: 'error', message: e.code || String(e) }));
    listener.on('message', (buf, rinfo) => {
      try {
        const m = JSON.parse(buf.toString('utf8'));
        if (m.magic !== MAGIC) return;
        this.hosts.set(rinfo.address, {
          address: rinfo.address, name: String(m.name).slice(0, 24), version: m.version, full: !!m.full, seen: Date.now(),
        });
        this.publishHosts();
      } catch {
        // Not ours
      }
    });
    listener.bind(DISCOVERY_PORT);
    this.listener = listener;
    this.hostsTimer = setInterval(() => this.publishHosts(), 1000);
  }

  publishHosts() {
    const now = Date.now();
    for (const [k, h] of this.hosts) if (now - h.seen > HOST_TTL_MS) this.hosts.delete(k);
    this.emit({ type: 'hosts', hosts: [...this.hosts.values()].map(({ seen, ...h }) => h) });
  }

  stopDiscover() {
    if (this.listener) this.listener.close();
    this.listener = null;
    if (this.hostsTimer) clearInterval(this.hostsTimer);
    this.hostsTimer = null;
    this.hosts.clear();
  }

  // ------------------------------------------------------------ join

  /** Connect to a host by IPv4 address. */
  join(address) {
    this.stopDiscover();
    this.closePeer();
    const socket = net.connect({ host: address, port: GAME_PORT, timeout: 4000 });
    socket.once('timeout', () => socket.destroy(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })));
    socket.once('connect', () => {
      socket.setTimeout(0);
      this.attach(socket);
    });
    socket.once('error', (e) => {
      if (!this.peer) this.emit({ type: 'error', message: e.code || String(e) });
    });
  }

  // ------------------------------------------------------------ peer

  attach(socket) {
    this.peer = wrapSocket(
      socket,
      (msg) => this.emit({ type: 'message', data: msg }),
      (reason) => {
        this.peer = null;
        this.emit({ type: 'closed', reason });
      },
    );
    this.emit({ type: 'connected', address: socket.remoteAddress });
  }

  send(msg) {
    this.peer?.send(msg);
  }

  closePeer() {
    if (this.peer) this.peer.close();
    this.peer = null;
  }

  /** Stop everything (leaving the LAN screens). */
  stop() {
    this.stopDiscover();
    this.closePeer();
    if (this.server) this.server.close();
    this.server = null;
    if (this.beaconTimer) clearInterval(this.beaconTimer);
    this.beaconTimer = null;
    if (this.beacon) this.beacon.close();
    this.beacon = null;
  }
}

module.exports = { Lan, GAME_PORT, DISCOVERY_PORT, localAddresses };
