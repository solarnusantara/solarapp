// Where the inverters and the AC panel stand until somebody drags them: beside the array, off modules and obstacles, where
// the cables are short. The solver uses it, so the layout, cable lengths, BoQ and drawings of every project agree.
import { freeSpots } from "./freeSpot";
import { around, overlap, type TurnedBox } from "./turned";

export interface Spot { x: number; y: number }
const APART = 3500, OFF = 1200, STEP = 3000;

/** `several`: the plant needs more than one AC panel; `panel` is then only the grid connection. */
export function placeEquipment(panels: Array<TurnedBox & { id: number }>, unitOf: Map<number, number>, n: number, keepouts: TurnedBox[], several: boolean): { units: Spot[]; panel: Spot } | null {
  if (!panels.length || n < 1) return null;
  const blocked: TurnedBox[] = [...panels, ...keepouts], box = around(panels), mid = Array.from({ length: n }, () => ({ x: 0, y: 0, n: 0 }));
  for (const p of panels) { const c = mid[unitOf.get(p.id) ?? 0]; if (c) { c.x += p.x + p.w / 2; c.y += p.y + p.h / 2; c.n += 1; } }
  // An inverter without modules waits in the middle.
  for (const c of mid) { c.x = c.n ? c.x / c.n : box.x + box.w / 2; c.y = c.n ? c.y / c.n : box.y + box.h / 2; }
  // A large plant has no single edge to line everything up along: each inverter stands beside its own modules.
  if (several) { const spot = freeSpots(blocked); return { units: mid.map((c) => spot(c.x, c.y)), panel: spot(box.x - 3000, box.y - 3000, 2500, 1500) }; }
  const free = (x: number, y: number) => !blocked.some((b) => overlap({ x: x - 500, y: y - 350, w: 1000, h: 700 }, b));
  const order = mid.map((_, i) => i).sort((a, b) => mid[a].x - mid[b].x), xs: number[] = [];
  order.forEach((i, k) => { xs[i] = Math.max(mid[i].x, k ? xs[order[k - 1]] + APART : -Infinity); });
  const shift = xs.reduce((a, x, i) => a + x - mid[i].x, 0) / n, sorted = xs.map((x) => x - shift).sort((a, b) => a - b), px = sorted[Math.floor(n / 2)] + (n % 2 ? 0 : -APART / 2);
  let best: { cost: number; y: number; out: number } | null = null;
  for (const out of [1, -1]) {
    let y = out > 0 ? box.y + box.h + OFF : box.y - OFF;
    for (let i = 0; i < 20 && ![...xs.map((x) => [x - shift, y]), [px, y + out * STEP]].every(([a, b]) => free(a, b)); i++) y += out * 500;
    const cost = mid.reduce((a, c, i) => a + c.n * (Math.abs(c.y - y) + Math.abs(c.x - xs[i] + shift)), 0);
    if (!best || cost < best.cost) best = { cost, y, out };
  }
  const { y, out } = best!;
  return { units: xs.map((x) => ({ x: Math.round(x - shift), y: Math.round(y) })), panel: { x: Math.round(px), y: Math.round(y + out * STEP) } };
}
