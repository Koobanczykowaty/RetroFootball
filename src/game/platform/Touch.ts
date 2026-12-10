/// <reference types="vite/client" />
// ============================================================
// Touch — Whether the player uses a touch screen, and the Android
// app (Capacitor) hooks.
//
// The on-screen controls appear after the first touch (or always in
// the Android app), so nothing changes for keyboard and pad players.
// In a phone browser the first touch also asks for full screen in
// landscape, once per session.
// ============================================================

/** True in the Android app (the `android` Vite build). */
export const isAndroidApp = import.meta.env.MODE === 'android';

let active = isAndroidApp;
let started = false;

/** Did the player touch the screen (or is this the Android app)? */
export function touchActive(): boolean {
  return active;
}

/** Call once at startup. */
export function initTouch(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('touchstart', () => { active = true; }, { capture: true, passive: true });
  if (isAndroidApp) {
    void initAndroidApp();
    return;
  }
  // Phone browser: full screen and landscape on the first touch (needs a user gesture)
  const goFullScreen = () => {
    window.removeEventListener('touchend', goFullScreen, true);
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined);
  };
  window.addEventListener('touchend', goFullScreen, true);
}

/**
 * Android app: the system Back button acts like Esc (back in menus,
 * pause in a match) instead of closing the app.
 */
async function initAndroidApp(): Promise<void> {
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', () => pressEscape());
  } catch {
    // Not running inside the native shell (e.g. the android build opened in a browser)
  }
}

/** Android app: closes the app (the main menu's quit button); null elsewhere. */
export function androidQuit(): (() => void) | null {
  if (!isAndroidApp) return null;
  return () => {
    void import('@capacitor/app').then(({ App }) => App.exitApp()).catch(() => undefined);
  };
}

function pressEscape(): void {
  for (const type of ['keydown', 'keyup']) {
    const e = new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true });
    Object.defineProperty(e, 'keyCode', { get: () => 27 });
    Object.defineProperty(e, 'which', { get: () => 27 });
    window.dispatchEvent(e);
  }
}
