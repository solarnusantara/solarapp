// Ballast blocks and protection mats per base on a roof. The bases are the roof supports of the rail layout,
// the blocks per base come from the engineer: this only places and adds them.
import type { SavedLayout } from "../../engine/layoutStore";
import { zoneOf } from "../mounting";
import { zoneInputs } from "../roofZones.data";
import { roofEdges } from "./rules";

export type Zone = "corner" | "edge" | "interior";
export const ZONE_LABEL: Record<Zone, string> = { corner: "Sudut", edge: "Tepi", interior: "Tengah" };
export interface Ballast { per: Partial<Record<Zone, number>>; /** Protection mat under each base: material and size, as entered. */ pad?: string }
export const ballastOf = (l: SavedLayout | null | undefined): Ballast | null => {
  const b = (l?.settings as any)?.ballast;
  if (!b || typeof b !== "object") return null;
  const per: Ballast["per"] = {};
  for (const z of Object.keys(ZONE_LABEL) as Zone[]) if (Number.isInteger(b.per?.[z]) && b.per[z] >= 0) per[z] = b.per[z];
  const pad = typeof b.pad === "string" && b.pad.trim() ? b.pad.trim() : undefined;
  return Object.keys(per).length || pad ? { per, pad } : null;
};

export interface Base { x: number; y: number; zone: Zone; blocks: number | null }
export interface BallastPlan { bases: Base[]; /** null while some base has no number. */ blocks: number | null; missing: string[]; kg: number | null; pad?: string }

/** `supports` are the plan's roof supports. null when the project has no ballast. */
export function ballastPlan(layout: SavedLayout | null, supports: Array<{ x: number; y: number }>): BallastPlan | null {
  const b = ballastOf(layout);
  if (!b) return null;
  const z = zoneInputs(layout), edges = z.edgeM ? roofEdges(layout) : [];
  const bySeg = new Map<any, Array<[{ x: number; y: number }, { x: number; y: number }]>>();
  for (const e of edges) bySeg.get(e.seg)?.push([e.a, e.b]) ?? bySeg.set(e.seg, [[e.a, e.b]]);
  // Without an edge width there are no zones, and one number serves every base.
  const zoneAt = (p: { x: number; y: number }): Zone => {
    let worst: Zone = "interior";
    for (const lines of bySeg.values()) {
      let n = 0;
      for (const [a, c] of lines) if (zoneOf(p, [a, c, c], z.edgeM! * 1000) !== "interior") n++;
      if (n >= 2) return "corner";
      if (n) worst = "edge";
    }
    return worst;
  };
  const bases = supports.map((p) => { const zone = zoneAt(p); return { x: p.x, y: p.y, zone, blocks: b.per[zone] ?? null }; });
  const missing = [...new Set(bases.filter((x) => x.blocks === null).map((x) => x.zone))].map((x) => `Jumlah blok per alas zona ${ZONE_LABEL[x].toLowerCase()}`);
  if (!bases.length) missing.push("Jarak dudukan di Struktur dan mounting, supaya posisi alas diketahui");
  return { bases, blocks: missing.length ? null : bases.reduce((n, x) => n + x.blocks!, 0), missing, kg: z.ballastKg, pad: b.pad };
}
