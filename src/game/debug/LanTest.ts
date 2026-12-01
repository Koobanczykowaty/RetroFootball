// ============================================================
// LanTest — Automated LAN match (URL ?lantest=host or
// ?lantest=guest&ip=127.0.0.1, used by scripts/lan-test.mjs with two
// desktop app instances). Goes through the real protocol (hello,
// lobby, pick, start, inputs, snapshots) without the lobby screens;
// a bot plays each side. Each instance writes its own result.
// ============================================================

import type Phaser from 'phaser';
import { settings } from '../config/Settings';
import { matchSetupFrom } from '../../core/net/Lobby';
import { lan } from '../net/LanSession';
import { setNet } from '../net/NetSession';
import type { MatchSceneData } from '../scenes/MatchScene';

export function runLanTest(game: Phaser.Game, role: 'host' | 'guest', ip: string, minutes: number): void {
  const startMatch = (data: MatchSceneData) => {
    const current = game.scene.getScenes(true)[0];
    current?.scene.start('MatchScene', { ...data, sim: true, simMatches: 1, simIndex: 0, lanBot: true });
  };

  setNet(lan);
  if (role === 'host') {
    lan.host({
      mode: 'versus', minutes, difficulty: 'normal', stadium: 'random',
      teams: ['orly', 'bociany'], formations: ['2-3', '3-2'], guestConnected: false, guestReady: false,
    });
    const off = lan.onLobby.on((lobby) => {
      if (!lobby.guestReady) return;
      off();
      const setup = matchSetupFrom(
        lobby, lan.guestPick, { passAssist: 'auto', lobAssist: 'manual' }, settings.gameSpeed, Math.random,
      );
      lan.startMatch(setup);
      startMatch({ net: { role: 'host', setup } });
    });
  } else {
    // The host may not be listening yet: retry for a while
    let tries = 0;
    const tryJoin = () => {
      if (lan.status === 'connected' || tries++ > 20) return;
      lan.join(ip);
      setTimeout(tryJoin, 1000);
    };
    lan.onStatus.on((s) => {
      if (s === 'connected') lan.pick({ team: 'zubry', formation: '2-3', ready: true });
    });
    lan.onStart.on((setup) => startMatch({ net: { role: 'guest', setup } }));
    tryJoin();
  }
}
