// ============================================================
// TouchPad — On-screen touch controls as pure logic (no Phaser, so
// it is unit-tested): layout in game pixels, which finger holds
// which control, and the RawInput they produce.
//
//   left half: floating stick (appears where the thumb lands)
//   right:     LOB  SPRINT / SHOOT  PASS diamond, like a pad's X Y B A
//   top right: pause
//
// The player can move every control and scale them all with one
// size (TOUCH LAYOUT screen): a saved TouchLayout is resolved into
// the circles used here. The stick floats on the half of the screen
// where its rest spot is.
//
// Buttons are "hold to charge, release to play" exactly like keys.
// A finger that slides from one button onto another holds the new
// one instead (rolling the thumb from SPRINT to PASS); sliding off
// onto empty space keeps the last button, so a drifting thumb
// doesn't fire a charged action early.
// ============================================================

import { GAME_HEIGHT, GAME_WIDTH } from '../../core/config/GameplayConfig';
import { EMPTY_RAW, RawInput } from '../../core/systems/InputTypes';

export type TouchButtonId = 'pass' | 'shoot' | 'lob' | 'sprint';
export const TOUCH_BUTTONS: TouchButtonId[] = ['pass', 'shoot', 'lob', 'sprint'];

export interface Point {
  x: number;
  y: number;
}

export interface Circle extends Point {
  r: number;
}

/** What the player saves: where each control is, and one size for all of them. */
export interface TouchLayout {
  buttons: Record<TouchButtonId, Point>;
  pause: Point;
  /** Where the stick rests while no thumb holds it. */
  stick: Point;
  /** Size of every control, TOUCH_SCALE.min..max (1 = default). */
  scale: number;
}

/** The layout as used by the pad: circles in game pixels. */
export interface ResolvedTouchLayout {
  buttons: Record<TouchButtonId, Circle>;
  pause: Circle;
  /** Where the stick is drawn while no finger holds it. */
  stickHome: Point;
  /** Knob travel in game pixels. */
  stickRadius: number;
  /** Knob size. */
  knobRadius: number;
  /** The stick floats on the left half (true) or the right half. */
  stickLeft: boolean;
  /** The stick can't start above this y (the HUD). */
  stickMinY: number;
  /** Below this fraction of the travel the stick is centred. */
  stickDeadzone: number;
  /** Full speed from this fraction of the travel (a thumb rarely goes to the edge). */
  stickFull: number;
  /** A touch this many radii from a button's centre still hits it. */
  hitScale: number;
  scale: number;
}

/** The size slider: from min to max in steps. */
export const TOUCH_SCALE = { min: 0.7, max: 1.5, step: 0.1 };

/** Unscaled sizes. */
const SIZE = { button: 40, pause: 22, stick: 56, knob: 22 };

export const DEFAULT_TOUCH_LAYOUT: TouchLayout = {
  buttons: {
    pass: { x: 820, y: 468 },
    shoot: { x: 906, y: 388 },
    lob: { x: 734, y: 388 },
    sprint: { x: 820, y: 308 },
  },
  pause: { x: 926, y: 58 },
  stick: { x: 150, y: 400 },
  scale: 1,
};

/** Size slider value snapped to its steps and range. */
export function snapScale(scale: number): number {
  const { min, max, step } = TOUCH_SCALE;
  const v = Math.round(Math.min(max, Math.max(min, scale)) / step) * step;
  return Math.round(v * 10) / 10;
}

/** Keep a control of radius r fully on screen. */
export function clampToScreen(p: Point, r: number): Point {
  return {
    x: Math.round(Math.min(GAME_WIDTH - r, Math.max(r, p.x))),
    y: Math.round(Math.min(GAME_HEIGHT - r, Math.max(r, p.y))),
  };
}

export function resolveTouchLayout(layout: TouchLayout): ResolvedTouchLayout {
  const s = layout.scale;
  const buttons = {} as Record<TouchButtonId, Circle>;
  for (const id of TOUCH_BUTTONS) buttons[id] = { ...layout.buttons[id], r: SIZE.button * s };
  return {
    buttons,
    pause: { ...layout.pause, r: SIZE.pause * s },
    stickHome: { ...layout.stick },
    stickRadius: SIZE.stick * s,
    knobRadius: SIZE.knob * s,
    stickLeft: layout.stick.x < GAME_WIDTH / 2,
    stickMinY: 44,
    stickDeadzone: 0.18,
    stickFull: 0.6,
    hitScale: 1.4,
    scale: s,
  };
}

/** The radius of each control for a size (for clamping in the editor). */
export function controlRadius(control: TouchButtonId | 'pause' | 'stick', scale: number): number {
  if (control === 'pause') return SIZE.pause * scale;
  if (control === 'stick') return SIZE.stick * scale;
  return SIZE.button * scale;
}

/** A saved layout from storage: anything missing or invalid falls back to the default. */
export function sanitizeTouchLayout(raw: unknown): TouchLayout {
  const d = DEFAULT_TOUCH_LAYOUT;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const scale = typeof r.scale === 'number' && Number.isFinite(r.scale) ? snapScale(r.scale) : d.scale;
  const point = (v: unknown, fallback: Point, radius: number): Point => {
    const o = v as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || typeof o.x !== 'number' || typeof o.y !== 'number'
      || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return { ...fallback };
    return clampToScreen({ x: o.x, y: o.y }, radius);
  };
  const rb = (r.buttons && typeof r.buttons === 'object' ? r.buttons : {}) as Record<string, unknown>;
  const buttons = {} as Record<TouchButtonId, Point>;
  for (const id of TOUCH_BUTTONS) buttons[id] = point(rb[id], d.buttons[id], controlRadius(id, scale));
  return {
    buttons,
    pause: point(r.pause, d.pause, controlRadius('pause', scale)),
    stick: point(r.stick, d.stick, controlRadius('stick', scale)),
    scale,
  };
}

/** The default layout, resolved. */
export const TOUCH_LAYOUT: ResolvedTouchLayout = resolveTouchLayout(DEFAULT_TOUCH_LAYOUT);

interface StickTouch {
  id: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

/** The button under (x, y), within the generous hit radius; the nearest wins. */
export function buttonAt(x: number, y: number, layout: ResolvedTouchLayout = TOUCH_LAYOUT): TouchButtonId | null {
  let best: TouchButtonId | null = null;
  let bestD = Infinity;
  for (const id of TOUCH_BUTTONS) {
    const b = layout.buttons[id];
    const d = Math.hypot(x - b.x, y - b.y);
    if (d <= b.r * layout.hitScale && d < bestD) {
      best = id;
      bestD = d;
    }
  }
  return best;
}

export function isPauseAt(x: number, y: number, layout: ResolvedTouchLayout = TOUCH_LAYOUT): boolean {
  const p = layout.pause;
  return Math.hypot(x - p.x, y - p.y) <= p.r * 1.6;
}

/** Stick offset (finger minus base) → movement, -1..1 on each axis. */
export function stickVector(dx: number, dy: number, layout: ResolvedTouchLayout = TOUCH_LAYOUT): { x: number; y: number } {
  const { stickRadius, stickDeadzone, stickFull } = layout;
  const len = Math.hypot(dx, dy) / stickRadius;
  if (len <= stickDeadzone) return { x: 0, y: 0 };
  const k = Math.min(1, (len - stickDeadzone) / (stickFull - stickDeadzone)) / len / stickRadius;
  return { x: dx * k, y: dy * k };
}

export class TouchPad {
  private stick: StickTouch | null = null;
  /** Finger id → the button it holds. */
  private held = new Map<number, TouchButtonId>();

  constructor(private layout: ResolvedTouchLayout = TOUCH_LAYOUT) {}

  get current(): ResolvedTouchLayout {
    return this.layout;
  }

  /** A new layout (fingers are lifted). */
  setLayout(layout: ResolvedTouchLayout): void {
    this.layout = layout;
    this.reset();
  }

  /**
   * A finger touched the screen at (x, y) in game pixels.
   * @returns 'pause' when it tapped the pause button
   */
  down(id: number, x: number, y: number): 'pause' | null {
    const l = this.layout;
    if (isPauseAt(x, y, l)) return 'pause';
    const button = buttonAt(x, y, l);
    if (button) {
      this.held.set(id, button);
      return null;
    }
    const onStickSide = l.stickLeft ? x < GAME_WIDTH / 2 : x >= GAME_WIDTH / 2;
    if (!this.stick && onStickSide && y > l.stickMinY) {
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
      const button = buttonAt(x, y, this.layout);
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
      const h = this.layout.stickHome;
      return { baseX: h.x, baseY: h.y, knobX: h.x, knobY: h.y, active: false };
    }
    const r = this.layout.stickRadius;
    const dx = s.x - s.baseX;
    const dy = s.y - s.baseY;
    const len = Math.hypot(dx, dy);
    const k = len > r ? r / len : 1;
    return { baseX: s.baseX, baseY: s.baseY, knobX: s.baseX + dx * k, knobY: s.baseY + dy * k, active: true };
  }

  read(): RawInput {
    const move = this.stick
      ? stickVector(this.stick.x - this.stick.baseX, this.stick.y - this.stick.baseY, this.layout)
      : { x: 0, y: 0 };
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
