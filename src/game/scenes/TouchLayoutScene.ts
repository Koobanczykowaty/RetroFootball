// ============================================================
// TouchLayoutScene — TOUCH LAYOUT: drag the touch controls (four
// buttons, pause, the stick's rest spot) where the thumbs want them,
// one SIZE for all of them, DEFAULT to start over. BACK saves.
// Reached from SETTINGS and from the pause menu (touch screens only);
// from a match it returns to the paused match.
// ============================================================

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../../core/config/GameplayConfig';
import { saveSettings, settings } from '../config/Settings';
import { t } from '../config/i18n';
import { Pitch } from '../entities/Pitch';
import {
  DEFAULT_TOUCH_LAYOUT, Point, TOUCH_BUTTONS, TOUCH_SCALE, TouchButtonId, TouchLayout,
  clampToScreen, controlRadius, resolveTouchLayout, snapScale,
} from '../systems/TouchPad';
import { soundManager } from '../systems/SoundManager';
import { Button } from '../ui/Button';
import { MenuNavigator } from '../ui/MenuNavigator';
import { OptionSelector } from '../ui/OptionSelector';
import { TouchControlsView } from '../ui/TouchControls';
import { UI, drawPanel, textStyle, titleStyle } from '../ui/Theme';

export interface TouchLayoutSceneData {
  /** Opened from the pause menu: BACK resumes the (paused) MatchScene. */
  fromMatch?: boolean;
  /** SETTINGS row to focus when going back there. */
  settingsFocus?: number;
}

type Control = TouchButtonId | 'pause' | 'stick';

const CX = GAME_WIDTH / 2;
/** The menu panel at the top; controls can't be dropped under it. */
const PANEL = { left: CX - 220, right: CX + 220, bottom: 150 };

const SCALES: number[] = [];
for (let v = TOUCH_SCALE.min; v <= TOUCH_SCALE.max + 1e-6; v += TOUCH_SCALE.step) SCALES.push(snapScale(v));

function copyLayout(l: TouchLayout): TouchLayout {
  const buttons = {} as Record<TouchButtonId, Point>;
  for (const id of TOUCH_BUTTONS) buttons[id] = { ...l.buttons[id] };
  return { buttons, pause: { ...l.pause }, stick: { ...l.stick }, scale: l.scale };
}

export class TouchLayoutScene extends Phaser.Scene {
  private layout!: TouchLayout;
  private view!: TouchControlsView;
  private drag: { control: Control; pointerId: number; dx: number; dy: number } | null = null;
  private sceneData: TouchLayoutSceneData = {};

  constructor() {
    super({ key: 'TouchLayoutScene' });
  }

  create(data?: TouchLayoutSceneData): void {
    this.sceneData = data ?? {};
    this.layout = copyLayout(settings.touchLayout);
    this.drag = null;
    new Pitch(this, 'narodowy');
    this.add.rectangle(CX, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.25);

    const s = t();
    const g = this.add.graphics();
    drawPanel(g, PANEL.left, 6, PANEL.right - PANEL.left, PANEL.bottom - 12);
    this.add.text(CX, 28, s.touchLayout, titleStyle(20)).setOrigin(0.5);
    this.add.text(CX, 52, s.touchLayoutHint, textStyle(10, UI.textMuted)).setOrigin(0.5);

    const scaleIndex = () => Math.max(0, SCALES.indexOf(snapScale(this.layout.scale)));
    const size = new OptionSelector<number>(
      this, CX, 82, s.touchSize, SCALES, scaleIndex(),
      (v) => `${Math.round(v * 100)}%`,
      (v) => this.setScale(v),
      400,
    );
    const opts = { width: 190, height: 32, fontSize: 14 };
    const reset = new Button(this, CX - 102, 122, s.touchDefault, () => {
      this.layout = copyLayout(DEFAULT_TOUCH_LAYOUT);
      size.setIndex(scaleIndex());
      soundManager.menuClick();
    }, opts);
    const back = () => this.close();
    const backBtn = new Button(this, CX + 102, 122, s.back, back, opts);
    new MenuNavigator(this, [size, reset, backBtn], back).activate(0);

    this.view = new TouchControlsView(this, 50);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
      this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
      this.input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
      this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    });
  }

  update(): void {
    const l = resolveTouchLayout(this.layout);
    const h = l.stickHome;
    this.view.draw(
      l, { baseX: h.x, baseY: h.y, knobX: h.x, knobY: h.y, active: false },
      () => false, this.drag?.control ?? null,
    );
  }

  private setScale(scale: number): void {
    this.layout.scale = snapScale(scale);
    // Bigger controls must still fit on screen and stay clear of the panel
    for (const id of TOUCH_BUTTONS) this.layout.buttons[id] = this.place(id, this.layout.buttons[id]);
    this.layout.pause = this.place('pause', this.layout.pause);
    this.layout.stick = this.place('stick', this.layout.stick);
  }

  /** Where a control dropped at p ends up: on screen and not under the menu panel. */
  private place(control: Control, p: Point): Point {
    const r = controlRadius(control, this.layout.scale);
    const q = clampToScreen(p, r);
    if (q.x + r > PANEL.left && q.x - r < PANEL.right && q.y - r < PANEL.bottom) q.y = Math.round(PANEL.bottom + r);
    return q;
  }

  private positionOf(control: Control): Point {
    if (control === 'pause') return this.layout.pause;
    if (control === 'stick') return this.layout.stick;
    return this.layout.buttons[control];
  }

  /** The control under (x, y): the nearest one whose circle (a bit enlarged) contains it. */
  private controlAt(x: number, y: number): Control | null {
    let best: Control | null = null;
    let bestD = Infinity;
    for (const c of [...TOUCH_BUTTONS, 'pause', 'stick'] as Control[]) {
      const p = this.positionOf(c);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d <= controlRadius(c, this.layout.scale) * 1.2 && d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  private onDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    // Menu widgets first
    if (this.drag || over.length > 0) return;
    const c = this.controlAt(pointer.x, pointer.y);
    if (!c) return;
    const p = this.positionOf(c);
    this.drag = { control: c, pointerId: pointer.id, dx: p.x - pointer.x, dy: p.y - pointer.y };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const d = this.drag;
    if (!d || d.pointerId !== pointer.id) return;
    const p = this.place(d.control, { x: pointer.x + d.dx, y: pointer.y + d.dy });
    if (d.control === 'pause') this.layout.pause = p;
    else if (d.control === 'stick') this.layout.stick = p;
    else this.layout.buttons[d.control] = p;
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.drag?.pointerId === pointer.id) this.drag = null;
  }

  /** BACK: save, then back to the paused match or to SETTINGS. */
  private close(): void {
    settings.touchLayout = copyLayout(this.layout);
    saveSettings();
    if (this.sceneData.fromMatch) {
      this.scene.resume('MatchScene');
      this.scene.stop();
    } else {
      this.scene.start('SettingsScene', { focus: this.sceneData.settingsFocus });
    }
  }
}
