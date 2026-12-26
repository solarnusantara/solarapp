// Ridge and gutter on the plan, only where somebody said the building has them by entering their height.
import type { SavedLayout } from "../../engine/layoutStore";
import { roofSlope } from "../../pv/roofPlanes";
import { buildingOf } from "./building";

export interface Eave { a: { x: number; y: number }; b: { x: number; y: number }; label: "Nok" | "Talang" }

export function eavesOf(layout: SavedLayout | null): Eave[] {
  const h = buildingOf(layout), north = Number((layout?.site as any)?.rotationDeg) || 0, out: Eave[] = [];
  if (!h.ridgeM && !h.gutterM) return out;
  for (const s of (layout?.segments ?? []) as any[]) {
    // Rows tilted on a flat roof have a pitch of their own, not of the roof.
    if (s.visible === false || !(Number(s.tilt) > 0.5) || roofSlope(layout, s) === 0 || !Number.isFinite(Number(s.azimuth)) || (s.polygon?.length ?? 0) < 3) continue;
    const a = ((Number(s.azimuth) + north) * Math.PI) / 180, up = { x: -Math.sin(a), y: Math.cos(a) }, poly = s.polygon as Array<{ x: number; y: number }>;
    const c = poly.reduce((m, p) => ({ x: m.x + p.x / poly.length, y: m.y + p.y / poly.length }), { x: 0, y: 0 });
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], len = Math.hypot(q.x - p.x, q.y - p.y);
      if (!len) return;
      let n = { x: (q.y - p.y) / len, y: (p.x - q.x) / len };
      if (n.x * ((p.x + q.x) / 2 - c.x) + n.y * ((p.y + q.y) / 2 - c.y) < 0) n = { x: -n.x, y: -n.y };
      const rise = n.x * up.x + n.y * up.y;
      if (rise > 0.9 && h.ridgeM) out.push({ a: p, b: q, label: "Nok" });
      else if (rise < -0.9 && h.gutterM) out.push({ a: p, b: q, label: "Talang" });
    });
  }
  return out;
}
