// ============================================================
// TouchPad — On-screen touch controls as pure logic (no Phaser, so
// it is unit-tested): layout in game pixels, which finger holds
// which control, and the RawInput they produce.
//
//   left half: floating stick (appears where the thumb lands)
//   right:     LOB  SPRINT / SHOOT  PASS diamond, like a pad's X Y B A
//   top right: pause
//
// Buttons are "hold to charge, release to play" exactly like keys.
// A finger that slides from one button onto another holds the new
// one instead (rolling the thumb from SPRINT to PASS); sliding off
// onto empty space keeps the last button, so a drifting thumb
// doesn't fire a charged action early.
// ============================================================

import { EMPTY_RAW, RawInput } from '../../core/systems/InputTypes';

export type TouchButtonId = 'pass' | 'shoot' | 'lob' | 'sprint';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export const TOUCH_LAYOUT = {
  /** The stick can start anywhere left of this x, below the HUD. */
  stickMaxX: 480,
  stickMinY: 44,
  /** Where the stick is drawn while no finger holds it. */
  stickHome: { x: 150, y: 400 },
  /** Knob travel in game pixels. */
  stickRadius: 56,
  /** Below this fraction of the travel the stick is centred. */
  stickDeadzone: 0.18,
  /** Full speed from this fraction of the travel (a thumb rarely goes to the edge). */
  stickFull: 0.6,
  buttons: {
    pass: { x: 820, y: 468, r: 40 },
    shoot: { x: 906, y: 388, r: 40 },
    lob: { x: 734, y: 388, r: 40 },
    sprint: { x: 820, y: 308, r: 40 },
  } as Record<TouchButtonId, Circle>,
  pause: { x: 926, y: 58, r: 22 } as Circle,
  /** A touch this many radii from a button's centre still hits it. */
  hitScale: 1.4,
};

export const TOUCH_BUTTONS: TouchButtonId[] = ['pass', 'shoot', 'lob', 'sprint'];

interface StickTouch {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

/** The button under (x, y), within the generous hit radius; the nearest wins. */
export function buttonAt(x: number, y: number): TouchButtonId | null {
  let best: TouchButtonId | null = null;
  let bestD = Infinity;
  for (const id of TOUCH_BUTTONS) {
    const b = TOUCH_LAYOUT.buttons[id];
    const d = Math.hypot(x - b.x, y - b.y);
    if (d <= b.r * TOUCH_LAYOUT.hitScale && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
}

export function isPauseAt(x: number, y: number): boolean {
  const p = TOUCH_LAYOUT.pause;
  return Math.hypot(x - p.x, y - p.y) <= p.r * 1.6;
}

/** Stick offset (finger minus base) → movement, -1..1 on each axis. */
export function stickVector(dx: number, dy: number): { x: number; y: number } {
  const { stickRadius, stickDeadzone, stickFull } = TOUCH_LAYOUT;
  const len = Math.hypot(dx, dy) / stickRadius;
  if (len <= stickDeadzone) return { x: 0, y: 0 };
  const k = Math.min(1, (len - stickDeadzone) / (stickFull - stickDeadzone)) / len / stickRadius;
  return { x: dx * k, y: dy * k };
}

export class TouchPad {
  private stick: StickTouch | null = null;
  /** Finger id → the button it holds. */
  private held = new Map<number, TouchButtonId>();

  /**
   * A finger touched the screen at (x, y) in game pixels.
   * @returns 'pause' when it tapped the pause button
   */
  down(id: number, x: number, y: number): 'pause' | null {
    if (isPauseAt(x, y)) return 'pause';
    const button = buttonAt(x, y);
    if (button) {
      this.held.set(id, button);
      return null;
    }
    if (!this.stick && x < TOUCH_LAYOUT.stickMaxX && y > TOUCH_LAYOUT.stickMinY) {
      this.stick = { id, baseX: x, baseY: y, x, y };
    }
    return null;
  }

  move(id: number, x: number, y: number): void {
    if (this.stick?.id === id) {
      this.stick.x = x;
      this.stick.y = y;
      return;
    }
    if (this.held.has(id)) {
      const button = buttonAt(x, y);
      if (button) this.held.set(id, button);
    }
  }

  up(id: number): void {
    if (this.stick?.id === id) this.stick = null;
    this.held.delete(id);
  }

  /** Lift every finger (the scene lost its pointers). */
  reset(): void {
    this.stick = null;
    this.held.clear();
  }

  isHeld(button: TouchButtonId): boolean {
    for (const b of this.held.values()) if (b === button) return true;
    return false;
  }

  /** Stick base and knob to draw: the resting stick when no finger holds it. */
  stickView(): { baseX: number; baseY: number; knobX: number; knobY: number; active: boolean } {
    const s = this.stick;
    if (!s) {
      const h = TOUCH_LAYOUT.stickHome;
      return { baseX: h.x, baseY: h.y, knobX: h.x, knobY: h.y, active: false };
    }
    const r = TOUCH_LAYOUT.stickRadius;
    const dx = s.x - s.baseX;
    const dy = s.y - s.baseY;
    const len = Math.hypot(dx, dy);
    const k = len > r ? r / len : 1;
    return { baseX: s.baseX, baseY: s.baseY, knobX: s.baseX + dx * k, knobY: s.baseY + dy * k, active: true };
  }

  read(): RawInput {
    const move = this.stick ? stickVector(this.stick.x - this.stick.baseX, this.stick.y - this.stick.baseY) : { x: 0, y: 0 };
    return {
      ...EMPTY_RAW,
      moveX: move.x,
      moveY: move.y,
      sprint: this.isHeld('sprint'),
      pass: this.isHeld('pass'),
      shoot: this.isHeld('shoot'),
      lob: this.isHeld('lob'),
    };
  }
}
