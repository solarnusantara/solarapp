// A first place for the inverters and the AC panel, so cables can be drawn and counted before anybody drags them.
// It is a proposal: beside the array, off the modules, where the cables are short. Sheets say so until it is accepted.
import type { SavedLayout } from "../../engine/layoutStore";
import { around, overlap, type TurnedBox } from "../../pv/turned";
import { freeSpots } from "../../pv/freeSpot";
import type { StudioDesign } from "../design";

export interface Pins { inverterPins: Array<{ id: string; label: string; x: number; y: number; userDragged: boolean }>; mdpPin: { id: string; label: string; x: number; y: number; userDragged: boolean } }
const APART = 3500, OFF = 1200, STEP = 3000;

export function proposePins(d: StudioDesign, layout: SavedLayout | null): Pins | null {
  const s = d.solution;
  if (!s || !d.panels.length) return null;
  const pinned = d.config?.inverterPins ?? [], n = s.inverterPins.length, blocked: TurnedBox[] = [...d.panels, ...(layout?.obstacles ?? []).filter((o) => o.visible !== false)];
  const mid = Array.from({ length: n }, () => ({ x: 0, y: 0, n: 0 }));
  for (const p of d.panels) { const c = mid[s.panelClusterMap.get(p.id) ?? 0]; if (c) { c.x += p.x + p.w / 2; c.y += p.y + p.h / 2; c.n += 1; } }
  for (const c of mid) if (c.n) { c.x /= c.n; c.y /= c.n; }
  // A large plant has no single edge to line everything up along: each inverter stands beside its own modules.
  if (s.acPanels.length > 1) {
    const spot = freeSpots(blocked), connection = d.config?.mdpPin as Pins["mdpPin"] | null | undefined;
    return {
      inverterPins: s.inverterPins.map((p, i) => (pinned[i]?.userDragged ? { ...pinned[i] } as Pins["inverterPins"][number] : { id: p.id, label: p.label, ...spot(mid[i].n ? mid[i].x : p.x, mid[i].n ? mid[i].y : p.y), userDragged: true })),
      mdpPin: connection ?? { id: "mdp-main", label: "MDP / PLN", x: Math.round(around(d.panels).x - 3000), y: Math.round(around(d.panels).y - 3000), userDragged: true },
    };
  }
  const box = around(d.panels), free = (x: number, y: number) => !blocked.some((b) => overlap({ x: x - 500, y: y - 350, w: 1000, h: 700 }, b));
  const order = mid.map((_, i) => i).sort((a, b) => mid[a].x - mid[b].x);
  const xs: number[] = [];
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
  return {
    inverterPins: s.inverterPins.map((p, i) => (pinned[i]?.userDragged ? { ...pinned[i] } as Pins["inverterPins"][number] : { id: p.id, label: p.label, x: Math.round(xs[i] - shift), y: Math.round(y), userDragged: true })),
    mdpPin: d.config?.mdpPin ? (d.config.mdpPin as Pins["mdpPin"]) : { id: "mdp-main", label: "MDP / PLN", x: Math.round(px), y: Math.round(y + out * STEP), userDragged: true },
  };
}
export const withPins = (layout: SavedLayout, pins: Pins): SavedLayout => ({ ...layout, electricalConfig: { ...(layout as any).electricalConfig, ...pins } } as SavedLayout);
/** Nobody placed all of it yet. */
export const unplaced = (d: StudioDesign): boolean => !!d.solution && (!d.config?.mdpPin || d.solution.inverterPins.some((_, i) => !d.config?.inverterPins?.[i]?.userDragged));
