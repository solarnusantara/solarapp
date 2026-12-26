// Shade that obstacles, parapets and the row in front throw on each module.
import type { SavedLayout } from "../../engine/layoutStore";
import { levelled, spin } from "../../pv/turned";
import { moduleShade, type Blocker, type Obstacle } from "../shading";
import { parapetMm } from "./building";

const RAD = Math.PI / 180;
export interface Parapet { ax: number; ay: number; bx: number; by: number; /** Above the plane of the modules, m. */ heightM: number }

/** Edges somebody gave a parapet. Its height counts from the module plane: less the gap under the modules, when that is known. */
export function parapetsOf(layout: SavedLayout | null): Parapet[] {
  const under = Number((layout?.settings as any)?.siteData?.standOffMm) || 0;
  return ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && Array.isArray(s.parapets)).flatMap((s) => s.polygon.flatMap((a: any, i: number) => {
    const b = s.polygon[(i + 1) % s.polygon.length], heightM = (parapetMm(s, i) - under) / 1000;
    return heightM > 0 ? [{ ax: a.x, ay: a.y, bx: b.x, by: b.y, heightM }] : [];
  }));
}

export function parapetShade(walls: Parapet[]): Blocker | undefined {
  if (!walls.length) return undefined;
  return (bearing, tan) => {
    const sx = Math.sin(bearing), sy = -Math.cos(bearing);
    const rays = walls.map((w) => ({ w, ex: w.bx - w.ax, ey: w.by - w.ay, len: (w.heightM * 1000) / tan })).map((r) => ({ ...r, det: sx * r.ey - sy * r.ex })).filter((r) => Math.abs(r.det) > 1e-9);
    return (x, y) => rays.some(({ w, ex, ey, len, det }) => {
      const qx = w.ax - x, qy = w.ay - y, t = (qx * ey - qy * ex) / det, u = (qx * sy - qy * sx) / det;
      return t > 0 && t < len && u >= 0 && u <= 1;
    });
  };
}

interface Table { rot: number; /** +1 when the front (low) side is towards -y of the levelled drawing. */ face: 1 | -1; u0: number; length: number; cos: number; sin: number; spans: Array<[number, number]> }

/**
 * Tilted tables that stand one behind another: ground tables, and racks on a flat roof (they have a free distance between tables).
 * Modules flush on a pitched roof do not shade each other and are left out. Rows that do not face across the drawing's rows are too.
 */
export function rackTables(layout: SavedLayout | null, ground: boolean): Table[] {
  const north = Number((layout?.site as any)?.rotationDeg) || 0, out: Table[] = [];
  for (const s of (layout?.segments ?? []) as any[]) {
    const tilt = Number(s.tilt);
    if (s.visible === false || !s.panels?.length || !(tilt > 0) || (!ground && (s.rowSpacing === undefined || s.slopeNorth !== undefined))) continue;
    const rot = Number(s.panels[0].rot) || 0, a = (Number(s.azimuth) + north) * RAD, facing = spin({ x: Math.sin(a), y: -Math.cos(a) }, -rot);
    if (!Number.isFinite(facing.y) || Math.abs(facing.x) > 0.35) continue;
    const face: 1 | -1 = facing.y > 0 ? -1 : 1;
    const boxes = (s.panels as any[]).map((p) => levelled({ ...p, rot: Number(p.rot) || 0 })).map((p) => ({ x0: p.x, x1: p.x + p.w, u0: face === 1 ? p.y : -(p.y + p.h), u1: face === 1 ? p.y + p.h : -p.y })).sort((p, q) => p.u0 - q.u0);
    const join = (Number(s.gap) || 0) + 5, groups: Array<typeof boxes> = [];
    let end = -Infinity;
    for (const b of boxes) { if (b.u0 > end + join) groups.push([b]); else groups[groups.length - 1].push(b); end = Math.max(b.u0 > end + join ? b.u1 : end, b.u1); }
    for (const g of groups) {
      const spans: Array<[number, number]> = [];
      for (const b of [...g].sort((p, q) => p.x0 - q.x0)) { const last = spans[spans.length - 1]; if (last && b.x0 <= last[1] + join) last[1] = Math.max(last[1], b.x1); else spans.push([b.x0, b.x1]); }
      const u0 = g[0].u0;
      out.push({ rot, face, u0, length: Math.max(...g.map((b) => b.u1)) - u0, cos: Math.cos(tilt * RAD), sin: Math.sin(tilt * RAD), spans });
    }
  }
  return out;
}

export function rowShade(tables: Table[]): Blocker | undefined {
  const sets = new Map<string, Table[]>();
  for (const t of tables) { const k = `${Math.round(t.rot)}/${t.face}`; sets.get(k)?.push(t) ?? sets.set(k, [t]); }
  if (![...sets.values()].some((l) => l.length > 1)) return undefined;
  for (const l of sets.values()) l.sort((a, b) => a.u0 - b.u0);
  const tallest = Math.max(...tables.map((t) => t.length * t.sin));
  return (bearing, tan) => {
    const views = [...sets.values()].map((list) => {
      const d = spin({ x: Math.sin(bearing), y: -Math.cos(bearing) }, -list[0].rot);
      return { list, rot: list[0].rot, face: list[0].face, dx: d.x, du: d.y * list[0].face };
      // Only a sun in front of the rows throws one table on the next.
    }).filter((v) => v.du < -1e-6);
    if (!views.length) return null;
    return (x, y) => views.some(({ list, rot, face, dx, du }) => {
      const p = spin({ x, y }, -rot), u = p.y * face;
      let lo = 0;
      for (let hi = list.length; lo < hi;) { const m = (lo + hi) >> 1; if (list[m].u0 <= u + 1) lo = m + 1; else hi = m; }
      // The table the point is on, then the ones in front of it, nearest first.
      let own = lo - 1;
      while (own >= 0 && !(u <= list[own].u0 + list[own].length + 1 && list[own].spans.some(([a, b]) => p.x >= a - 1 && p.x <= b + 1))) own--;
      if (own < 0) return false;
      const t = list[own], s = u - t.u0, at = t.u0 + s * t.cos, z = s * t.sin;
      for (let j = own - 1; j >= 0; j--) {
        const f = list[j], gone = (at - (f.u0 + f.length * f.cos)) / -du;
        if (gone <= 0) continue;
        if (z + gone * tan >= tallest) return false;
        const across = p.x + dx * gone;
        if (z + gone * tan < f.length * f.sin && f.spans.some(([a, b]) => across >= a && across <= b)) return true;
      }
      return false;
    });
  };
}

const both = (a?: Blocker, b?: Blocker): Blocker | undefined => (!a || !b ? a ?? b : (bearing, tan) => {
  const f = a(bearing, tan), g = b(bearing, tan);
  return !f || !g ? f ?? g : (x, y) => f(x, y) || g(x, y);
});

/** What shades besides drawn obstacles: parapets, and the row in front. */
export const buildingShade = (walls: Parapet[], tables: Table[]): Blocker | undefined => both(parapetShade(walls), rowShade(tables));

/** Whether anything here can shade a module at all. */
export const canShade = (layout: SavedLayout | null, ground: boolean, obstacles: Obstacle[]): boolean =>
  obstacles.some((o) => o.heightM > 0) || parapetsOf(layout).length > 0 || rowShade(rackTables(layout, ground)) !== undefined;

/** Part of a year's direct sun each of these modules loses, 0 to 1, under a clear sky. */
export function moduleLoss(layout: SavedLayout | null, ground: boolean, panels: Array<{ x: number; y: number; w: number; h: number; rot?: number }>, obstacles: Obstacle[], lat: number, north: number): Float64Array {
  return moduleShade(panels, obstacles, lat, north, buildingShade(parapetsOf(layout), rackTables(layout, ground)));
}
