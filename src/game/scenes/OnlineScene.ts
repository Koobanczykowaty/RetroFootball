// ============================================================
// OnlineScene — ONLINE (browser and desktop app): create a room on
// the online server and get its code, or join a room by typing its
// code. The server address can be changed (it is saved).
// ============================================================

import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../core/config/GameplayConfig';
import type { LobbyState } from '../../core/net/Lobby';
import { saveSettings, settings } from '../config/Settings';
import { t } from '../config/i18n';
import { setNet } from '../net/NetSession';
import { online } from '../net/OnlineSession';
import { touchActive } from '../platform/Touch';
import { soundManager } from '../systems/SoundManager';
import { Button } from '../ui/Button';
import { createEventDeduper, MenuNavigator } from '../ui/MenuNavigator';
import { SoftKeyboard } from '../ui/SoftKeyboard';
import { UI, textStyle, titleStyle } from '../ui/Theme';

/** What is being typed (null = nothing). */
type Typing = { field: 'code' | 'server'; text: string } | null;

const CODE_LENGTH = 4;
const SERVER_MAX = 60;

/** What a field accepts: code letters (upper case) or address characters (lower case). */
function filterTyped(field: 'code' | 'server', text: string): string {
  return field === 'code'
    ? text.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, CODE_LENGTH)
    : text.replace(/[^\w.:/[\]-]/g, '').toLowerCase().slice(0, SERVER_MAX);
}

export class OnlineScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private serverButton!: Button;
  private nav!: MenuNavigator;
  private typing: Typing = null;
  /** Touch screen: the phone's keyboard while typing. */
  private softKeyboard: SoftKeyboard | null = null;
  private off: Array<() => void> = [];
  /** Phaser can deliver a key event twice (see createEventDeduper). */
  private readonly typeOnce = createEventDeduper();
  private readonly typeHandler = (e: KeyboardEvent) => {
    if (this.typeOnce(e)) this.onType(e);
  };

  constructor() {
    super({ key: 'OnlineScene' });
  }

  create(): void {
    setNet(online);
    soundManager.playMusic('menu');
    const bg = this.add.graphics();
    bg.fillStyle(UI.background, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    const cx = GAME_WIDTH / 2;
    this.add.text(cx, 50, t().online, titleStyle(30)).setOrigin(0.5);

    const create = new Button(this, cx, 150, t().onlineCreate, () => this.createRoom(), {
      width: 300, height: 40, fontSize: 20, color: 0x2a8a4a, focusColor: 0x3fb066,
    });
    const join = new Button(this, cx, 206, t().onlineJoin, () => this.startTyping('code'), {
      width: 300, height: 40, fontSize: 20,
    });
    this.serverButton = new Button(this, cx, 300, '', () => this.startTyping('server'), {
      width: 420, height: 30, fontSize: 16,
    });
    this.showServer();
    this.status = this.add.text(cx, 370, '', textStyle(11, UI.textHighlight, true)).setOrigin(0.5);
    const back = new Button(this, cx, 470, t().back, () => this.back(), { width: 140, height: 30, fontSize: 16 });
    this.nav = new MenuNavigator(this, [create, join, this.serverButton, back], () => this.back()).activate(0);

    // A previous game ended: say why
    if (online.status === 'closed') this.showClosed();
    online.leave();
    this.off.push(online.onStatus.on((s) => {
      if (s === 'connected') this.scene.start('LanLobbyScene');
      else if (s === 'closed') this.showClosed();
    }));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.off) off();
      this.off = [];
      this.input.keyboard?.off('keydown', this.typeHandler);
      this.closeSoftKeyboard();
    });
  }

  private showServer(): void {
    this.serverButton.setText(t().onlineServer(settings.onlineServer.toUpperCase()));
  }

  private showClosed(): void {
    const r = online.closeReason;
    this.status.setText(r.startsWith('version') ? t().onlineVersion(r.slice(8)) : t().onlineProblem(r))
      .setColor('#ff7766');
  }

  private createRoom(): void {
    const lobby: LobbyState = {
      mode: settings.twoPlayerMode,
      minutes: settings.matchMinutes,
      difficulty: settings.difficulty,
      stadium: 'random',
      teams: [settings.teamP1, settings.teamP2],
      formations: [settings.formation, settings.formationP2],
      guestConnected: false,
      guestReady: false,
    };
    this.status.setText(t().lanConnecting).setColor(UI.textHighlight);
    online.create(settings.onlineServer, lobby);
  }

  // ------------------------------------------------------------ typing

  private startTyping(field: 'code' | 'server'): void {
    this.typing = { field, text: field === 'server' ? settings.onlineServer : '' };
    this.nav.deactivate();
    // Next frame, so the Enter that chose the button isn't typed
    this.time.delayedCall(1, () => this.input.keyboard?.on('keydown', this.typeHandler));
    if (touchActive()) {
      const typing = this.typing;
      this.softKeyboard = new SoftKeyboard(typing.text, {
        onInput: (text) => {
          typing.text = filterTyped(typing.field, text);
          this.showTyping();
          return typing.text;
        },
        onEnter: () => this.onType({ key: 'Enter' } as KeyboardEvent),
        onEscape: () => this.onType({ key: 'Escape' } as KeyboardEvent),
      });
    }
    this.showTyping();
  }

  private closeSoftKeyboard(): void {
    this.softKeyboard?.close();
    this.softKeyboard = null;
  }

  private stopTyping(focus: number): void {
    this.typing = null;
    this.input.keyboard?.off('keydown', this.typeHandler);
    this.closeSoftKeyboard();
    this.time.delayedCall(1, () => this.nav.activate(focus));
  }

  private showTyping(): void {
    const typing = this.typing;
    if (!typing) return;
    const label = typing.field === 'code' ? t().onlineJoin : t().onlineServer('');
    const hint = typing.field === 'code' ? t().onlineEnterCode : t().onlineEnterServer;
    this.status.setText(`${label}  ${typing.text.toUpperCase()}_\n${hint}`).setColor(UI.text);
  }

  private onType(e: KeyboardEvent): void {
    const typing = this.typing;
    if (!typing) return;
    const focus = typing.field === 'code' ? 1 : 2;
    if (e.key === 'Escape') {
      this.status.setText('');
      this.stopTyping(focus);
      return;
    }
    if (e.key === 'Backspace') {
      typing.text = typing.text.slice(0, -1);
    } else if (e.key === 'Enter') {
      if (typing.field === 'code' && typing.text.length === CODE_LENGTH) {
        this.stopTyping(focus);
        this.status.setText(t().lanConnecting).setColor(UI.textHighlight);
        online.join(settings.onlineServer, typing.text.toUpperCase());
      } else if (typing.field === 'server' && typing.text.trim()) {
        settings.onlineServer = typing.text.trim();
        saveSettings();
        this.showServer();
        this.status.setText('');
        this.stopTyping(focus);
      }
      return;
    } else if (e.key.length === 1) {
      typing.text = filterTyped(typing.field, typing.text + e.key);
    }
    this.showTyping();
  }

  private back(): void {
    online.leave();
    this.scene.start('MenuScene');
  }
}
