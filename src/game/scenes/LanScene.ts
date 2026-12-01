// ============================================================
// LanScene — LAN GAME (desktop app only): host a game, pick one of
// the games found on the network, or type the host's IP address.
// ============================================================

import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../../core/config/GameplayConfig';
import { settings } from '../config/Settings';
import { t } from '../config/i18n';
import { lan, LobbyState } from '../net/LanSession';
import { setNet } from '../net/NetSession';
import type { LanHost } from '../platform/Desktop';
import { soundManager } from '../systems/SoundManager';
import { Button } from '../ui/Button';
import { MenuNavigator } from '../ui/MenuNavigator';
import { UI, textStyle, titleStyle } from '../ui/Theme';

const SLOTS = 5;

export class LanScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private slots: Button[] = [];
  private hosts: LanHost[] = [];
  private nav!: MenuNavigator;
  /** Typing an IP address (null = not typing). */
  private ip: string | null = null;
  private off: Array<() => void> = [];
  private readonly typeHandler = (e: KeyboardEvent) => this.onType(e);

  constructor() {
    super({ key: 'LanScene' });
  }

  create(): void {
    setNet(lan);
    soundManager.playMusic('menu');
    const bg = this.add.graphics();
    bg.fillStyle(UI.background, 1);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    const cx = GAME_WIDTH / 2;
    this.add.text(cx, 40, t().lan, titleStyle(30)).setOrigin(0.5);
    this.add.text(cx, 72, t().lanFirewall, textStyle(10, UI.textMuted, true)).setOrigin(0.5);

    const host = new Button(this, cx, 116, t().lanHost, () => this.host(), {
      width: 300, height: 40, fontSize: 20, color: 0x2a8a4a, focusColor: 0x3fb066,
    });
    this.add.text(cx, 160, t().lanSearching, textStyle(11, UI.textSoft, true)).setOrigin(0.5);
    this.slots = Array.from({ length: SLOTS }, (_, i) => new Button(
      this, cx, 196 + i * 40, '', () => this.joinSlot(i), { width: 420, height: 34, fontSize: 16 },
    ));
    const typeIp = new Button(this, cx, 410, t().lanJoinIp, () => this.startTyping(), { width: 300, height: 34, fontSize: 16 });
    this.status = this.add.text(cx, 450, '', textStyle(11, UI.textHighlight, true)).setOrigin(0.5);
    const back = new Button(this, cx, 490, t().back, () => this.back(), { width: 140, height: 30, fontSize: 16 });
    this.nav = new MenuNavigator(this, [host, ...this.slots, typeIp, back], () => this.back()).activate(0);

    // A previous game ended: say why
    if (lan.status === 'closed') this.showClosed();
    lan.leave();
    this.off.push(
      lan.onHosts.on((h) => this.showHosts(h)),
      lan.onStatus.on((s) => {
        if (s === 'connected') this.scene.start('LanLobbyScene');
        else if (s === 'closed') this.showClosed();
      }),
    );
    lan.discover();
    this.showHosts([]);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const off of this.off) off();
      this.off = [];
      this.input.keyboard?.off('keydown', this.typeHandler);
    });
  }

  private showHosts(hosts: LanHost[]): void {
    this.hosts = hosts.slice(0, SLOTS);
    this.slots.forEach((b, i) => {
      const h = this.hosts[i];
      if (h) {
        b.setText(`${h.name}  ${h.address}${h.full ? `  (${t().lanFull})` : ''}`);
        b.setEnabled(!h.full);
      } else {
        b.setText(i === 0 && hosts.length === 0 ? t().lanNoGames : '-');
        b.setEnabled(false);
      }
    });
  }

  private showClosed(): void {
    const r = lan.closeReason;
    this.status.setText(r.startsWith('version') ? t().lanVersion(r.slice(8)) : t().lanFailed(r || '?'))
      .setColor('#ff7766');
  }

  private host(): void {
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
    lan.host(lobby);
    this.scene.start('LanLobbyScene');
  }

  private joinSlot(i: number): void {
    const h = this.hosts[i];
    if (h && !h.full) this.join(h.address);
  }

  private join(address: string): void {
    this.status.setText(t().lanConnecting).setColor(UI.textHighlight);
    lan.join(address);
  }

  // ------------------------------------------------------------ IP entry

  private startTyping(): void {
    this.ip = '';
    this.nav.deactivate();
    // Next frame, so the Enter that chose "JOIN BY IP" isn't typed
    this.time.delayedCall(1, () => this.input.keyboard?.on('keydown', this.typeHandler));
    this.showIp();
  }

  private stopTyping(): void {
    this.ip = null;
    this.input.keyboard?.off('keydown', this.typeHandler);
    this.time.delayedCall(1, () => this.nav.activate(SLOTS + 1));
  }

  private showIp(): void {
    this.status.setText(`IP: ${this.ip ?? ''}_   ${t().lanEnterIp}`).setColor(UI.text);
  }

  private onType(e: KeyboardEvent): void {
    if (this.ip === null) return;
    if (/^[0-9.]$/.test(e.key) && this.ip.length < 15) this.ip += e.key;
    else if (e.key === 'Backspace') this.ip = this.ip.slice(0, -1);
    else if (e.key === 'Escape') {
      this.status.setText('');
      this.stopTyping();
      return;
    } else if (e.key === 'Enter') {
      const ip = this.ip;
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
        this.stopTyping();
        this.join(ip);
      }
      return;
    }
    this.showIp();
  }

  private back(): void {
    lan.leave();
    this.scene.start('MenuScene');
  }
}
