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
import { TOUCH_BUTTONS, TOUCH_LAYOUT, TouchButtonId, TouchPad } from '../systems/TouchPad';
import { UI, pixelStroke, textStyle } from './Theme';

const DEPTH = 150;

/** Button colours (like a pad: A green, B red, X blue, Y yellow). */
const COLORS: Record<TouchButtonId, number> = {
  pass: 0x3fb066,
  shoot: 0xd8443a,
  lob: 0x3a7bd8,
  sprint: 0xe0b52a,
};

export class TouchControls implements InputSource {
  private readonly pad = new TouchPad();
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[] = [];
  private shown = false;

  /** @param onPause the pause button was tapped */
  constructor(private readonly scene: Phaser.Scene, private readonly onPause: () => void) {
    this.gfx = scene.add.graphics().setDepth(DEPTH).setScrollFactor(0);
    const s = t();
    const names: Record<TouchButtonId, string> = {
      pass: s.touchPass, shoot: s.touchShoot, lob: s.touchLob, sprint: s.touchSprint,
    };
    for (const id of TOUCH_BUTTONS) {
      const b = TOUCH_LAYOUT.buttons[id];
      this.labels.push(scene.add.text(b.x, b.y, names[id], {
        ...textStyle(10, UI.text, true), stroke: '#000000', strokeThickness: pixelStroke(10),
      }).setOrigin(0.5).setDepth(DEPTH + 1).setScrollFactor(0));
    }
    this.setShown(false);

    const input = scene.input;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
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
    const g = this.gfx;
    g.clear();

    // Stick: base ring and knob (faint while no thumb holds it)
    const st = this.pad.stickView();
    const a = st.active ? 1 : 0.5;
    g.fillStyle(0x000000, 0.25 * a);
    g.fillCircle(st.baseX, st.baseY, TOUCH_LAYOUT.stickRadius);
    g.lineStyle(2, 0xffffff, 0.35 * a);
    g.strokeCircle(st.baseX, st.baseY, TOUCH_LAYOUT.stickRadius);
    g.fillStyle(0xffffff, 0.35 * a);
    g.fillCircle(st.knobX, st.knobY, 22);
    g.lineStyle(2, 0x000000, 0.5 * a);
    g.strokeCircle(st.knobX, st.knobY, 22);

    for (const id of TOUCH_BUTTONS) {
      const b = TOUCH_LAYOUT.buttons[id];
      const held = this.pad.isHeld(id);
      g.fillStyle(COLORS[id], held ? 0.75 : 0.3);
      g.fillCircle(b.x, b.y, b.r);
      g.lineStyle(2, held ? 0xffffff : COLORS[id], held ? 0.9 : 0.7);
      g.strokeCircle(b.x, b.y, b.r);
    }

    // Pause: two bars in a circle
    const p = TOUCH_LAYOUT.pause;
    g.fillStyle(0x000000, 0.35);
    g.fillCircle(p.x, p.y, p.r);
    g.lineStyle(2, 0xffffff, 0.6);
    g.strokeCircle(p.x, p.y, p.r);
    g.fillStyle(0xffffff, 0.8);
    g.fillRect(p.x - 7, p.y - 8, 5, 16);
    g.fillRect(p.x + 2, p.y - 8, 5, 16);
  }

  private setShown(show: boolean): void {
    this.shown = show;
    // Fingers still down when the controls hide must not stay "held"
    if (!show) this.pad.reset();
    this.gfx.setVisible(show);
    if (!show) this.gfx.clear();
    for (const l of this.labels) l.setVisible(show);
  }

  destroy(): void {
    const input = this.scene.input;
    input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }
}
