// ============================================================
// Desktop — What the Electron app (desktop/preload.cjs) exposes to
// the game. Absent in a browser: that is how the game knows whether
// it runs as the desktop app.
// ============================================================

/** A LAN game seen on the network (desktop/lan.cjs). */
export interface LanHost {
  address: string;
  name: string;
  version: string;
  full: boolean;
}

/** Events from the LAN layer (desktop/lan.cjs). */
export type LanEvent =
  | { type: 'hosting'; port: number; addresses: string[] }
  | { type: 'hosts'; hosts: LanHost[] }
  | { type: 'connected'; address: string }
  | { type: 'message'; data: unknown }
  | { type: 'closed'; reason: string }
  | { type: 'error'; message: string };

export interface LanBridge {
  host(info: { name?: string; version: string }): void;
  discover(): void;
  join(address: string): void;
  send(msg: unknown): void;
  stop(): void;
  onEvent(fn: (e: LanEvent) => void): () => void;
}

interface DesktopBridge {
  /** Close the app. */
  quit(): void;
  lan: LanBridge;
}

declare global {
  interface Window {
    retroDesktop?: DesktopBridge;
  }
}

/** The desktop bridge, or null in a browser. */
export function desktopApp(): DesktopBridge | null {
  return typeof window !== 'undefined' && window.retroDesktop ? window.retroDesktop : null;
}
