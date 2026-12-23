// Which inverters share an AC panel. One panel is right until its incomer would no longer be a breaker one can buy.
export interface AcPanel { x: number; y: number; units: number[]; /** Sum of the inverter currents, A. */ amps: number }
/** Current of one panel, so that 1,25 times it still fits a 4000 A incomer. */
export const PANEL_MAX_A = 3200;
/** Transformer ratings after the R10 series of IEC 60076-1, kVA. */
export const TRAFO_KVA = [100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150];

/** Neighbours together, panels about equally full. */
export function groupUnits(pins: Array<{ x: number; y: number }>, amps: number[]): number[][] {
  const total = amps.reduce((a, b) => a + b, 0), largest = Math.max(0, ...amps);
  if (total <= PANEL_MAX_A || pins.length < 2) return [pins.map((_, i) => i)];
  const per = Math.max(largest, Math.min(PANEL_MAX_A, total / Math.ceil(total / PANEL_MAX_A) + largest)), left = new Set(pins.map((_, i) => i)), out: number[][] = [];
  while (left.size) {
    let first = -1;
    for (const i of left) if (first < 0 || pins[i].x + pins[i].y < pins[first].x + pins[first].y) first = i;
    const group = [first]; let sum = amps[first], cx = pins[first].x, cy = pins[first].y; left.delete(first);
    for (;;) {
      let next = -1, d = Infinity;
      for (const i of left) { const q = Math.abs(pins[i].x - cx) + Math.abs(pins[i].y - cy); if (q < d) { d = q; next = i; } }
      if (next < 0 || sum + amps[next] > per) break;
      left.delete(next); group.push(next); sum += amps[next];
      cx += (pins[next].x - cx) / group.length; cy += (pins[next].y - cy) / group.length;
    }
    out.push(group.sort((a, b) => a - b));
  }
  return out;
}
export const median = (v: number[]): number => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };
