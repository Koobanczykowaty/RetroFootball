// ============================================================
// TouchControls — The on-screen stick and buttons in a match (view
// and Phaser pointer plumbing around the pure TouchPad). It is an
// InputSource, so the human's touches go through exactly the same
// path as keys and pad buttons (charging included).
// Only touch pointers drive it; mouse clicks are ignored.
// ============================================================

import Phaser from 'phaser';
import type { InputSource, RawInput } from '../../core/systems/InputTypes';
import { t } from '../config/i18n';
import { settings } from '../config/Settings';
import {
  ResolvedTouchLayout, TOUCH_BUTTONS, TouchButtonId, TouchPad, resolveTouchLayout,
} from '../systems/TouchPad';
import { UI, pixelStroke, textStyle } from './Theme';

export const TOUCH_DEPTH = 150;

/** Button colours (like a pad: A green, B red, X blue, Y yellow). */
const COLORS: Record<TouchButtonId, number> = {
  pass: 0x3fb066,
  shoot: 0xd8443a,
  lob: 0x3a7bd8,
  sprint: 0xe0b52a,
};

/** Stick state to draw (TouchPad.stickView). */
export type StickView = ReturnType<TouchPad['stickView']>;

/** Draws the stick, buttons and pause (used by the match and the layout editor). */
export class TouchControlsView {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly labels = new Map<TouchButtonId, Phaser.GameObjects.Text>();

  constructor(scene: Phaser.Scene, depth = TOUCH_DEPTH) {
    this.gfx = scene.add.graphics().setDepth(depth).setScrollFactor(0);
    const s = t();
    const names: Record<TouchButtonId, string> = {
      pass: s.touchPass, shoot: s.touchShoot, lob: s.touchLob, sprint: s.touchSprint,
    };
    for (const id of TOUCH_BUTTONS) {
      this.labels.set(id, scene.add.text(0, 0, names[id], {
        ...textStyle(10, UI.text, true), stroke: '#000000', strokeThickness: pixelStroke(10),
      }).setOrigin(0.5).setDepth(depth + 1).setScrollFactor(0));
    }
  }

  setVisible(show: boolean): void {
    this.gfx.setVisible(show);
    if (!show) this.gfx.clear();
    for (const l of this.labels.values()) l.setVisible(show);
  }

  /**
   * @param highlight a control to outline (the one being dragged in the editor)
   */
  draw(
    l: ResolvedTouchLayout, st: StickView, isHeld: (id: TouchButtonId) => boolean,
    highlight: TouchButtonId | 'pause' | 'stick' | null = null,
  ): void {
    const g = this.gfx;
    g.clear();

    // Stick: base ring and knob (faint while no thumb holds it)
    const a = st.active || highlight === 'stick' ? 1 : 0.5;
    g.fillStyle(0x000000, 0.25 * a);
    g.fillCircle(st.baseX, st.baseY, l.stickRadius);
    g.lineStyle(2, highlight === 'stick' ? 0xffd34d : 0xffffff, highlight === 'stick' ? 1 : 0.35 * a);
    g.strokeCircle(st.baseX, st.baseY, l.stickRadius);
    g.fillStyle(0xffffff, 0.35 * a);
    g.fillCircle(st.knobX, st.knobY, l.knobRadius);
    g.lineStyle(2, 0x000000, 0.5 * a);
    g.strokeCircle(st.knobX, st.knobY, l.knobRadius);

    for (const id of TOUCH_BUTTONS) {
      const b = l.buttons[id];
      const held = isHeld(id) || highlight === id;
      g.fillStyle(COLORS[id], held ? 0.75 : 0.3);
      g.fillCircle(b.x, b.y, b.r);
      g.lineStyle(2, held ? 0xffffff : COLORS[id], held ? 0.9 : 0.7);
      g.strokeCircle(b.x, b.y, b.r);
      this.labels.get(id)!.setPosition(b.x, b.y);
    }

    // Pause: two bars in a circle
    const p = l.pause;
    const k = l.scale;
    g.fillStyle(0x000000, 0.35);
    g.fillCircle(p.x, p.y, p.r);
    g.lineStyle(2, highlight === 'pause' ? 0xffd34d : 0xffffff, highlight === 'pause' ? 1 : 0.6);
    g.strokeCircle(p.x, p.y, p.r);
    g.fillStyle(0xffffff, 0.8);
    g.fillRect(p.x - 7 * k, p.y - 8 * k, 5 * k, 16 * k);
    g.fillRect(p.x + 2 * k, p.y - 8 * k, 5 * k, 16 * k);
  }
}

export class TouchControls implements InputSource {
  private readonly pad = new TouchPad(resolveTouchLayout(settings.touchLayout));
  private readonly view: TouchControlsView;
  private shown = false;

  /** @param onPause the pause button was tapped */
  constructor(private readonly scene: Phaser.Scene, private readonly onPause: () => void) {
    this.view = new TouchControlsView(scene);
    this.setShown(false);

    const input = scene.input;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }

  /** The player changed the layout (TOUCH LAYOUT screen opened from the pause menu). */
  reloadLayout(): void {
    this.pad.setLayout(resolveTouchLayout(settings.touchLayout));
  }

  private onDown(p: Phaser.Input.Pointer): void {
    // Hidden (paused, goal zoom, full time): touches belong to the menus
    if (!p.wasTouch || !this.shown) return;
    if (this.pad.down(p.id, p.x, p.y) === 'pause') this.onPause();
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (p.wasTouch && p.isDown) this.pad.move(p.id, p.x, p.y);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    this.pad.up(p.id);
  }

  read(): RawInput {
    return this.pad.read();
  }

  /** Once per frame: show or hide, and draw. */
  update(show: boolean): void {
    if (show !== this.shown) this.setShown(show);
    if (!show) return;
    this.view.draw(this.pad.current, this.pad.stickView(), (id) => this.pad.isHeld(id));
  }

  private setShown(show: boolean): void {
    this.shown = show;
    // Fingers still down when the controls hide must not stay "held"
    if (!show) this.pad.reset();
    this.view.setVisible(show);
  }

  destroy(): void {
    const input = this.scene.input;
    input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }
}
