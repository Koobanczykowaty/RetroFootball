// ============================================================
// OnlineTest — Automated online match (URL ?onlinetest=create or
// ?onlinetest=join, with &server=<address>&code=<room>&minutes=M;
// used by scripts/online-test.mjs with two desktop app instances and
// a local server started with RF_TEST_CODE). Goes through the real
// protocol (hello, create / join, lobby, pick, start, inputs,
// snapshots) without the screens; a bot plays each side.
// ============================================================

import type Phaser from 'phaser';
import { setNet } from '../net/NetSession';
import { online } from '../net/OnlineSession';
import type { MatchSceneData } from '../scenes/MatchScene';

export function runOnlineTest(
  game: Phaser.Game, role: 'create' | 'join', server: string, code: string, minutes: number,
): void {
  setNet(online);
  const startMatch = (data: MatchSceneData) => {
    const current = game.scene.getScenes(true)[0];
    current?.scene.start('MatchScene', { ...data, sim: true, simMatches: 1, simIndex: 0, lanBot: true });
  };
  online.onStart.on((setup) => startMatch({ net: { role: online.role, setup } }));

  if (role === 'create') {
    online.create(server, {
      mode: 'versus', minutes, difficulty: 'normal', stadium: 'random',
      teams: ['orly', 'bociany'], formations: ['2-3', '3-2'], guestConnected: false, guestReady: false,
    });
    const off = online.onLobby.on((lobby) => {
      if (!lobby.guestReady) return;
      off();
      online.start({ passAssist: 'auto', lobAssist: 'manual' }, 'normal');
    });
  } else {
    // The room may not exist yet: retry for a while
    let tries = 0;
    const tryJoin = () => {
      if (online.status === 'connected' || tries++ > 20) return;
      online.join(server, code);
      setTimeout(tryJoin, 1000);
    };
    online.onStatus.on((s) => {
      if (s === 'connected') online.pick({ team: 'zubry', formation: '2-3', ready: true });
    });
    tryJoin();
  }
}
