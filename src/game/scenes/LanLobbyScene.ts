// ============================================================
// LanLobbyScene — The lobby of a network game, LAN or online (the
// active NetSession). The host (P1: LAN host or room creator) sets
// the match: mode (versus / co-op), length, CPU difficulty (co-op),
// stadium, his team and formation, and the CPU team in co-op. The
// guest (P2) picks his team and formation in versus and says READY.
// The host starts the match once the guest is ready.
// ============================================================

import Phaser from 'phaser';
import {
  DIFFICULTIES, Difficulty, FORMATION_IDS, FormationId, GAME_HEIGHT, GAME_WIDTH, MATCH, STADIUMS,
} from '../../core/config/GameplayConfig';
import { TWO_PLAYER_MODES, saveSettings, settings } from '../config/Settings';
import { t } from '../config/i18n';
import { cycleTeam } from '../config/Teams';
import type { LobbyState, NetMode, StadiumChoice } from '../../core/net/Lobby';
import { net } from '../net/NetSession';
import { soundManager } from '../systems/SoundManager';
import { Button, Focusable } from '../ui/Button';
import { MenuNavigator } from '../ui/MenuNavigator';
import { OptionSelector } from '../ui/OptionSelector';
import { UI, textStyle, titleStyle } from '../ui/Theme';
import type { MatchSceneData } from './MatchScene';
import { CARD_Y, TeamCard } from './TeamSelectScene';

const STADIUM_CHOICES: StadiumChoice[] = ['random', ...STADIUMS];
const formationLabel = (v: FormationId) => t().formationValue(v);

export class LanLobbyScene extends Phaser.Scene {
  private off: Array<() => void> = [];
  private status!: Phaser.GameObjects.Text;
  private info: Phaser.GameObjects.Text | null = null;
  private leftCard!: TeamCard;
  private rightCard!: TeamCard;
  private start: Button | null = null;
  private ready: Button | null = null;
  private mode: NetMode = 'versus';
  private focusIndex: number | null = null;

  private get session() {
    return net();
  }

  constructor() {
    super({ key: 'LanLobbyScene' });
  }

  init(data: { focus?: number }): void {
    this.focusIndex = data?.focus ?? null;
  }

  create(): void {
    soundManager.playMusic('menu');
    const lobby = this.session.lobby;
    // The connection is gone (e.g. the other player left after the match)
    if (this.session.status === 'closed' || this.session.status === 'idle' || (!lobby && this.session.role === 'host')) {
      this.scene.start(this.session.menuScene);
      return;
    }
    const bg = this.add.graphics();
    bg.fillStyle(UI.background, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.add.text(GAME_WIDTH / 2, 36, `${this.session.title()}  •  ${t().lanLobby}`, titleStyle(20)).setOrigin(0.5);
    this.status = this.add.text(GAME_WIDTH / 2, 62, '', textStyle(11, UI.textHighlight, true)).setOrigin(0.5);

    if (this.session.role === 'host') this.createHost(lobby!);
    else this.createGuest();

    this.off.push(
      this.session.onLobby.on((l) => this.onLobby(l)),
      this.session.onStatus.on((s) => {
        if (s === 'closed') this.scene.start(this.session.menuScene);
        else this.refreshStatus();
      }),
      this.session.onStart.on((setup) => {
        const data: MatchSceneData = { net: { role: this.session.role, setup } };
        this.scene.start('MatchScene', data);
      }),
    );
    this.refreshStatus();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.off) off();
      this.off = [];
    });
  }

  // ------------------------------------------------------------ host

  private createHost(lobby: LobbyState): void {
    const cx = GAME_WIDTH / 2;
    this.mode = lobby.mode;
    const coop = lobby.mode === 'coop';
    this.leftCard = new TeamCard(
      this, cx - 150, lobby.teams[0], coop ? t().coopTeam : t().player1, 0xffcc00,
      () => this.session.lobby!.teams[1],
      (id) => {
        settings.teamP1 = id;
        saveSettings();
        this.session.updateLobby({ teams: [id, this.session.lobby!.teams[1]] });
      },
    );
    // Versus: the guest's team (his choice); co-op: the CPU team (ours to pick)
    this.rightCard = new TeamCard(
      this, cx + 150, lobby.teams[1], coop ? t().opponent : t().player2, coop ? 0x9aa8bb : 0x6dff7a,
      () => this.session.lobby!.teams[0],
      (id) => this.session.updateLobby({ teams: [this.session.lobby!.teams[0], id] }),
      coop,
    );
    this.add.text(cx, CARD_Y, 'VS', titleStyle(28)).setOrigin(0.5);

    const rowY = [282, 318, 354, 390];
    let row = 0;
    const items: Focusable[] = [this.leftCard];
    if (coop) items.push(this.rightCard);
    items.push(new OptionSelector<NetMode>(
      this, cx, rowY[row++], t().twoPlayerMode, [...TWO_PLAYER_MODES], TWO_PLAYER_MODES.indexOf(lobby.mode),
      (v) => t().twoPlayerModeValue(v),
      (v) => {
        this.session.updateLobby({ mode: v, guestReady: false });
        this.scene.restart({ focus: coop ? 2 : 1 });
      },
    ));
    items.push(new OptionSelector<number>(
      this, cx, rowY[row++], t().matchLength, MATCH.durationOptions,
      Math.max(0, MATCH.durationOptions.indexOf(lobby.minutes)), (v) => `${v} MIN`,
      (v) => this.session.updateLobby({ minutes: v }),
    ));
    if (coop) {
      items.push(new OptionSelector<Difficulty>(
        this, cx, rowY[row++], t().difficulty, DIFFICULTIES, Math.max(0, DIFFICULTIES.indexOf(lobby.difficulty)),
        (v) => t().difficultyName(v), (v) => this.session.updateLobby({ difficulty: v }),
      ));
    }
    items.push(new OptionSelector<StadiumChoice>(
      this, cx, rowY[row++], t().stadium, STADIUM_CHOICES, Math.max(0, STADIUM_CHOICES.indexOf(lobby.stadium)),
      (v) => t().stadiumChoice(v), (v) => this.session.updateLobby({ stadium: v }),
    ));
    if (row < 4) {
      items.push(new OptionSelector<FormationId>(
        this, cx, rowY[row++], t().formation, FORMATION_IDS, Math.max(0, FORMATION_IDS.indexOf(lobby.formations[0])),
        formationLabel,
        (v) => {
          settings.formation = v;
          saveSettings();
          this.session.updateLobby({ formations: [v, this.session.lobby!.formations[1]] });
        },
      ));
    }
    this.start = new Button(this, cx, 436, t().kickOffButton, () => this.startMatch(), {
      width: 240, height: 40, fontSize: 20, color: 0x2a8a4a, focusColor: 0x3fb066,
    });
    const back = new Button(this, cx, 484, t().back, () => this.leave(), { width: 140, height: 30, fontSize: 16 });
    items.push(this.start, back);
    new MenuNavigator(this, items, () => this.leave()).activate(this.focusIndex ?? items.indexOf(this.start));
  }

  private startMatch(): void {
    if (!this.session.lobby?.guestReady) return;
    this.session.start({ passAssist: settings.passAssist, lobAssist: settings.lobAssist }, settings.gameSpeed);
  }

  // ------------------------------------------------------------ guest

  private createGuest(): void {
    const cx = GAME_WIDTH / 2;
    const lobby = this.session.lobby;
    this.mode = lobby?.mode ?? 'versus';
    const coop = this.mode === 'coop';
    const hostTeam = lobby?.teams[0] ?? settings.teamP1;
    // Versus: our own team, never the host's
    let ownTeam = this.session.guestPick.team ?? settings.teamP2;
    if (ownTeam === hostTeam) ownTeam = cycleTeam(ownTeam, 1, hostTeam);
    this.leftCard = new TeamCard(
      this, cx - 150, hostTeam, coop ? t().coopTeam : t().player1, 0xffcc00, () => '', () => {}, false,
    );
    this.rightCard = new TeamCard(
      this, cx + 150, coop ? (lobby?.teams[1] ?? ownTeam) : ownTeam, coop ? t().opponent : t().player2,
      coop ? 0x9aa8bb : 0x6dff7a,
      () => this.session.lobby?.teams[0] ?? '',
      (id) => {
        settings.teamP2 = id;
        saveSettings();
        this.session.pick({ team: id });
      },
      !coop,
    );
    this.add.text(cx, CARD_Y, 'VS', titleStyle(28)).setOrigin(0.5);
    this.info = this.add.text(cx, 282, '', textStyle(11, UI.textSoft, true)).setOrigin(0.5);

    const items: Focusable[] = coop ? [] : [this.rightCard];
    if (!coop) {
      items.push(new OptionSelector<FormationId>(
        this, cx, 330, t().formation, FORMATION_IDS, Math.max(0, FORMATION_IDS.indexOf(settings.formationP2)),
        formationLabel,
        (v) => {
          settings.formationP2 = v;
          saveSettings();
          this.session.pick({ formation: v });
        },
      ));
    }
    this.ready = new Button(this, cx, 436, '', () => this.session.pick({ ready: !this.session.guestPick.ready }), {
      width: 240, height: 40, fontSize: 20, color: 0x2a8a4a, focusColor: 0x3fb066,
    });
    const back = new Button(this, cx, 484, t().back, () => this.leave(), { width: 140, height: 30, fontSize: 16 });
    items.push(this.ready, back);
    new MenuNavigator(this, items, () => this.leave()).activate(items.indexOf(this.ready));

    // Our choices (and aim assists) go to the host; not ready yet
    this.session.pick({
      team: coop ? undefined : ownTeam,
      formation: settings.formationP2,
      ready: false,
      passAssist: settings.passAssist,
      lobAssist: settings.lobAssist,
    });
  }

  // ------------------------------------------------------------ both

  private onLobby(l: LobbyState): void {
    // The host switched versus / co-op: the screen is different (the host
    // restarts his own screen when he changes it)
    if (l.mode !== this.mode) {
      if (this.session.role === 'guest') this.scene.restart();
      return;
    }
    if (this.session.role === 'guest') {
      this.leftCard.setTeam(l.teams[0]);
      if (l.mode === 'coop') this.rightCard.setTeam(l.teams[1]);
    } else if (l.mode === 'versus') {
      this.rightCard.setTeam(l.teams[1]);
    }
    this.refreshStatus();
  }

  private refreshStatus(): void {
    const l = this.session.lobby;
    if (this.session.role === 'host') {
      const addr = this.session.joinInfo();
      const guest = !l?.guestConnected ? t().lanWaiting : l.guestReady ? t().lanGuestReady : t().lanGuestJoined;
      this.status.setText(`${guest}${addr ? `   •   ${addr}` : ''}`);
      this.start?.setEnabled(!!l?.guestReady);
    } else {
      this.status.setText(this.session.guestPick.ready ? t().lanWaitingHost : t().lanPressReady);
      if (l && this.info) {
        const parts = [
          t().twoPlayerModeValue(l.mode), `${l.minutes} MIN`, `${t().stadium}: ${t().stadiumChoice(l.stadium)}`,
        ];
        if (l.mode === 'coop') parts.push(t().hudCpu(l.difficulty));
        this.info.setText(`${t().lanHostSettings}:  ${parts.join('  •  ')}`);
      }
      this.ready?.setText(this.session.guestPick.ready ? t().lanNotReady : t().lanReady);
    }
  }

  private leave(): void {
    this.session.leave();
    this.scene.start(this.session.menuScene);
  }
}
