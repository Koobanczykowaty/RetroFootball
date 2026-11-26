// ============================================================
// Desktop preload: the only bridge between the game page and the
// Electron app. The page sees window.retroDesktop (absent in a
// browser, which is how the game knows it runs as the desktop app).
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('retroDesktop', {
  /** Close the game (the main menu's red X, after confirmation). */
  quit: () => ipcRenderer.send('rf:quit'),
  /** LAN play (desktop/lan.cjs). Messages are plain JSON objects. */
  lan: {
    host: (info) => ipcRenderer.send('lan:host', info),
    discover: () => ipcRenderer.send('lan:discover'),
    join: (address) => ipcRenderer.send('lan:join', address),
    send: (msg) => ipcRenderer.send('lan:send', msg),
    stop: () => ipcRenderer.send('lan:stop'),
    /** Receive LAN events; returns a function that stops listening. */
    onEvent: (fn) => {
      const listener = (_e, event) => fn(event);
      ipcRenderer.on('lan:event', listener);
      return () => ipcRenderer.removeListener('lan:event', listener);
    },
  },
});
