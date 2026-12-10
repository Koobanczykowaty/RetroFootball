import { describe, expect, it } from 'vitest';
import { TOUCH_LAYOUT, TouchPad, buttonAt, stickVector } from '../src/game/systems/TouchPad';

const B = TOUCH_LAYOUT.buttons;
const R = TOUCH_LAYOUT.stickRadius;

describe('touch stick', () => {
  it('is centred inside the deadzone and full speed from stickFull', () => {
    expect(stickVector(R * 0.1, 0)).toEqual({ x: 0, y: 0 });
    const full = stickVector(R * TOUCH_LAYOUT.stickFull, 0);
    expect(full.x).toBeCloseTo(1);
    expect(full.y).toBeCloseTo(0);
    const far = stickVector(0, -R * 3);
    expect(far.y).toBeCloseTo(-1);
    const half = stickVector(R * 0.39, 0).x;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(1);
  });

  it('floats: its base is where the thumb landed', () => {
    const pad = new TouchPad();
    pad.down(1, 200, 300);
    expect(pad.read().moveX).toBe(0);
    pad.move(1, 200 + R, 300);
    expect(pad.read().moveX).toBeCloseTo(1);
    expect(pad.stickView()).toMatchObject({ baseX: 200, baseY: 300, knobX: 200 + R, active: true });
    pad.up(1);
    expect(pad.read().moveX).toBe(0);
    expect(pad.stickView().active).toBe(false);
  });

  it('does not start on the right half or over the HUD', () => {
    const pad = new TouchPad();
    pad.down(1, 600, 300);
    pad.move(1, 700, 300);
    expect(pad.read().moveX).toBe(0);
    pad.down(2, 200, 20);
    pad.move(2, 300, 20);
    expect(pad.read().moveX).toBe(0);
  });
});

describe('touch buttons', () => {
  it('hit within the generous radius, nearest first', () => {
    expect(buttonAt(B.pass.x, B.pass.y)).toBe('pass');
    expect(buttonAt(B.shoot.x + B.shoot.r * 1.3, B.shoot.y)).toBe('shoot');
    expect(buttonAt(B.lob.x - B.lob.r * 2, B.lob.y)).toBeNull();
  });

  it('stick and a button work together (multi-touch)', () => {
    const pad = new TouchPad();
    pad.down(1, 150, 400);
    pad.move(1, 150, 400 - R);
    pad.down(2, B.shoot.x, B.shoot.y);
    const raw = pad.read();
    expect(raw.moveY).toBeCloseTo(-1);
    expect(raw.shoot).toBe(true);
    expect(raw.pass).toBe(false);
    pad.up(2);
    expect(pad.read().shoot).toBe(false);
  });

  it('a sliding finger holds the button it reaches, and keeps it over empty space', () => {
    const pad = new TouchPad();
    pad.down(5, B.sprint.x, B.sprint.y);
    expect(pad.read().sprint).toBe(true);
    pad.move(5, B.pass.x, B.pass.y);
    expect(pad.read()).toMatchObject({ sprint: false, pass: true });
    pad.move(5, 600, 200);
    expect(pad.read().pass).toBe(true);
    pad.up(5);
    expect(pad.read().pass).toBe(false);
  });

  it('pause is a tap, not a held button', () => {
    const pad = new TouchPad();
    expect(pad.down(1, TOUCH_LAYOUT.pause.x, TOUCH_LAYOUT.pause.y)).toBe('pause');
    expect(pad.read()).toMatchObject({ pass: false, shoot: false, lob: false, sprint: false });
  });

  it('reset lifts every finger', () => {
    const pad = new TouchPad();
    pad.down(1, 150, 400);
    pad.move(1, 250, 400);
    pad.down(2, B.lob.x, B.lob.y);
    pad.reset();
    expect(pad.read()).toMatchObject({ moveX: 0, lob: false });
  });
});
