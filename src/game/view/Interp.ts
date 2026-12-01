// ============================================================
// Interp — Where to draw a core entity between two simulation
// ticks. The core advances in fixed steps (TICK_MS); on a faster
// display several frames fall between two ticks, so views draw
// prev + (current - prev) * alpha (MatchSimulation.renderAlpha).
// ============================================================

export interface Interpolated {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
}

/** Draw position of `e` at `alpha` (0 = previous tick, 1 = latest). */
export function drawPos(e: Interpolated, alpha: number): { x: number; y: number } {
  return {
    x: e.prevX + (e.x - e.prevX) * alpha,
    y: e.prevY + (e.y - e.prevY) * alpha,
  };
}
