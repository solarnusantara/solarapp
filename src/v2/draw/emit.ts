// What a drawn object looks like, as plain strokes. The canvas, the sheets and the DXF all draw these.
import type { SavedLayout } from "../../engine/layoutStore";
import { Pen, type Layer as PenLayer } from "../cad/pen";
import { isStarter } from "../draft";
import { apply, dist, hatchLines, lerp, onCircle } from "./geom";
import { anchorAt, blockOf, circlePts, dimGeom, hatchRing, insertMove } from "./items";
import { layerOf, readDrawing, type LineType, type Obj, type Pt, type World } from "./model";
import { curved, flatten } from "./arcs";
import { dimLook, tableGrid, textHeight } from "./looks";

export type Prim =
  /** `width` in mm of roof; `raw` keeps the arcs for CAD; `wipe` hides what lies under. */
  | { k: "path"; pts: Pt[]; closed?: boolean; fill?: boolean; width?: number; raw?: { pts: Pt[]; bulge: number[] }; wipe?: boolean }
  | { k: "circle"; c: Pt; r: number; fill?: boolean }
  /** `h` is letter height on paper in mm; `up` lifts it off its point by so many letter heights. */
  | { k: "text"; at: Pt; text: string; h: number; rot?: number; middle?: boolean; up?: number };

/** `u` is how many millimetres of roof one millimetre of paper stands for; arrows and ticks are sized with it. */
export function prims(o: Obj, w: World, u: number, depth = 0): Prim[] {
  switch (o.t) {
    case "line": return [{ k: "path", pts: flatten(o.pts, o.closed, o.bulge), closed: o.closed, ...(o.width && { width: o.width }), ...(curved(o.bulge) && { raw: { pts: o.pts, bulge: o.bulge! } }) }];
    case "wipe": return [{ k: "path", pts: o.pts, closed: true, wipe: true }];
    case "table": {
      const g = tableGrid(o, w, u), x0 = g.x[0], x1 = g.x[g.x.length - 1], y0 = g.y[0], y1 = g.y[g.y.length - 1];
      return [
        ...g.y.map((y): Prim => ({ k: "path", pts: [{ x: x0, y }, { x: x1, y }] })),
        ...g.x.map((x): Prim => ({ k: "path", pts: [{ x, y: y0 }, { x, y: y1 }] })),
        ...g.rows.flatMap((r, j) => r.map((t, i): Prim => ({ k: "text", at: { x: g.x[i] + o.h * 0.5 * u, y: g.y[j] + o.h * 1.6 * u }, text: t, h: o.h }))).filter((p) => p.k === "text" && p.text !== ""),
      ];
    }
    case "circle": return [{ k: "circle", c: o.c, r: o.r }];
    case "arc": return [{ k: "path", pts: circlePts(o.c, o.r, o.a0, o.sweep) }];
    case "text": return [{ k: "text", at: o.at, text: o.text, h: textHeight(o, w, u), rot: o.rot }];
    case "leader": {
      const pts = o.pts.map((a) => anchorAt(a, w)), end = pts[pts.length - 1], left = end.x < pts[pts.length - 2].x, lines = o.text.split("\n");
      const h = textHeight(o, w, u), wide = Math.max(...lines.map((l) => l.length), 1) * h * 0.8 * u;
      return [{ k: "path", pts }, arrow(pts[0], pts[1], 2.5 * u), { k: "text", at: { x: left ? end.x - wide - u : end.x + u, y: end.y + (h / 2) * u }, text: o.text, h }];
    }
    case "dim": {
      const g = dimGeom(o, w), look = dimLook(o, w), out: Prim[] = g.lines.map((pts) => ({ k: "path", pts }));
      if (g.arc) out.push({ k: "path", pts: circlePts(g.arc.c, g.arc.r, g.arc.a0, g.arc.sweep) });
      if (o.mode === "radius") out.push(...g.ticks.map(([tip, from]) => arrow(tip, from, 2.5 * u)));
      else if (o.mode === "angle") { const a = g.arc!; out.push(arrow(onCircle(a.c, a.r, a.a0), onCircle(a.c, a.r, a.a0 + Math.min(10, a.sweep / 3)), 2 * u), arrow(onCircle(a.c, a.r, a.a0 + a.sweep), onCircle(a.c, a.r, a.a0 + a.sweep - Math.min(10, a.sweep / 3)), 2 * u)); }
      // Ticks at 45 degrees, as on the automatic dimensions.
      else if (look.tick === "panah") out.push(...g.ticks.map(([tip, from]) => arrow(tip, from, 2.5 * u)));
      else if (look.tick === "titik") out.push(...g.ticks.map(([p]): Prim => ({ k: "circle", c: p, r: 0.5 * u, fill: true })));
      else for (const [p, q] of g.ticks) { const a = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 4, dx = Math.cos(a) * 1.2 * u, dy = Math.sin(a) * 1.2 * u; out.push({ k: "path", pts: [{ x: p.x - dx, y: p.y - dy }, { x: p.x + dx, y: p.y + dy }] }); }
      out.push({ k: "text", at: g.textAt, text: g.text, h: look.h, rot: g.rot, middle: true, up: 0.4 });
      return out;
    }
    case "hatch": {
      const ring = hatchRing(w, o);
      if (o.pattern === "penuh") return [{ k: "path", pts: ring, closed: true, fill: true }];
      return (o.pattern === "silang" ? [-45, 45] : [-45]).flatMap((deg) => hatchLines(ring, deg, o.spacing).map((pts): Prim => ({ k: "path", pts })));
    }
    case "insert": {
      const b = blockOf(w, o.block);
      if (!b || depth > 2) return [];
      const m = insertMove(o), to = (p: Pt) => apply(m, p);
      const out = b.objects.flatMap((x) => prims(x, w, u, depth + 1)).map((p): Prim => (p.k === "path" ? { ...p, pts: p.pts.map(to), raw: p.raw && { pts: p.raw.pts.map(to), bulge: o.flip ? p.raw.bulge.map((v) => -v) : p.raw.bulge } } : p.k === "circle" ? { ...p, c: to(p.c), r: p.r * o.scale } : { ...p, at: to(p.at) }));
      // The values of its tags stand under the symbol.
      const values = Object.values(o.attrs ?? {}).filter(Boolean);
      if (values.length) {
        let low = o.at.y;
        for (const p of out) if (p.k === "path") for (const q of p.pts) low = Math.max(low, q.y); else if (p.k === "circle") low = Math.max(low, p.c.y + p.r);
        values.forEach((t, i) => out.push({ k: "text", at: { x: o.at.x, y: low + (2.4 + i * 2.8) * u }, text: t, h: 1.8, middle: true }));
      }
      return out;
    }
  }
}
const arrow = (tip: Pt, toward: Pt, size: number): Prim => {
  const l = dist(tip, toward) || 1, base = lerp(tip, toward, size / l), nx = (-(toward.y - tip.y) / l) * size * 0.18, ny = ((toward.x - tip.x) / l) * size * 0.18;
  return { k: "path", pts: [tip, { x: base.x + nx, y: base.y + ny }, { x: base.x - nx, y: base.y - ny }], closed: true, fill: true };
};

/** The drawing of a stored layout, with the roof objects dimensions and hatches hang on. */
export function worldOf(layout: SavedLayout | null | undefined): World {
  const segments = (layout?.segments ?? []).filter((s) => Array.isArray(s.polygon));
  return { ...readDrawing(layout), segments: isStarter(segments) ? [] : segments, obstacles: layout?.obstacles ?? [], walkways: layout?.walkways ?? [], modules: [], north: Number((layout?.site as any)?.rotationDeg) || 0 };
}
/** Visible objects in drawing order: by the order a person set, then fills first so lines lie on them. */
export const drawn = (w: World): Obj[] => Object.values(w.drawObjects).filter((o) => layerOf(w, o.layer).visible).sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || Number(b.t === "hatch") - Number(a.t === "hatch"));

const PEN: Record<LineType, PenLayer> = { solid: "GAMBAR", dashed: "GAMBAR_PUTUS", dashdot: "GAMBAR_SUMBU", dotted: "GAMBAR_TITIK" };

/** Puts the drawing on a sheet or into a DXF. `paper` is how many pen units one millimetre of paper takes. */
export function emit(p: Pen, w: World, list: Obj[] = drawn(w), paper = 1) {
  const u = paper * p.view.scale;
  for (const o of list) {
    const layer = layerOf(w, o.layer), l: PenLayer = o.t === "dim" ? "UKURAN" : PEN[o.line ?? layer.line], from = p.ents.length, weight = o.weight ?? layer.weight;
    for (const s of prims(o, w, u)) {
      if (s.k === "path") {
        const pts = s.pts.map(p.at);
        if (s.wipe) p.ents.push({ k: "area", l, rings: [pts], fill: "#ffffff", wipe: true });
        else if (s.fill) p.ents.push({ k: "area", l, rings: [pts], fill: o.t === "hatch" ? "#bbbbbb" : "#111111" });
        else p.ents.push({ k: "line", l, pts, close: s.closed, ...(s.raw && { raw: { pts: s.raw.pts.map(p.at), bulge: s.raw.bulge } }), ...(s.width ? { w: s.width / p.view.scale, wide: true as const } : weight && { w: weight }) });
      } else if (s.k === "circle") { p.circle(l, p.X(s.c.x), p.Y(s.c.y), s.r / p.view.scale, s.fill ? "solid" : undefined); if (weight) p.ents[p.ents.length - 1].w = weight; }
      else {
        const h = s.h * paper, r = ((s.rot ?? 0) * Math.PI) / 180;
        s.text.split("\n").forEach((t, i) => {
          const down = i * h * 1.65 - (s.up ?? 0) * h;
          p.text(p.X(s.at.x) - Math.sin(r) * down, p.Y(s.at.y) + Math.cos(r) * down, t, { h, l, rot: s.rot || undefined, a: s.middle ? "m" : undefined });
        });
      }
    }
    // A straight dimension stays one that CAD can measure and stretch.
    if (o.t === "dim" && o.mode !== "radius" && o.mode !== "angle") {
      const g = dimGeom(o, w);
      const look = dimLook(o, w);
      for (const e of p.ents.slice(from)) if (e.k === "line") e.part = true; else if (e.k === "text") e.dim = { a: p.at(g.lines[0][0]), b: p.at(g.lines[2][0]), at: p.at(g.lines[1][0]), turn: g.rot, mm: g.value, ...(look.unit === "m" || look.dp ? { dp: look.dp ?? 0, per: look.unit === "m" ? 0.001 : 1 } : {}), ...(o.textAt && { moved: true as const }) };
    }
    for (let i = from; i < p.ents.length; i++) p.ents[i] = { ...p.ents[i], as: { name: layer.name, aci: layer.color }, ...(o.color && { aci: o.color }) };
  }
}

/** Box round what is drawn, or nothing. */
export function extentOf(w: World, list: Obj[] = drawn(w)): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (p: Pt) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); };
  for (const o of list) for (const s of prims(o, w, 100)) if (s.k === "path") s.pts.forEach(see); else if (s.k === "circle") { see({ x: s.c.x - s.r, y: s.c.y - s.r }); see({ x: s.c.x + s.r, y: s.c.y + s.r }); } else see(s.at);
  return x1 >= x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}
