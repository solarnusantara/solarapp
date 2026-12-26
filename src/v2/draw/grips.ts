// Handles on a selected object, and what dragging one of them does.
import { angleOf, arcBy3, dist, norm360, onCircle } from "./geom";
import { anchorAt, dimGeom, keyPoint, outlineOf } from "./items";
import { bulgeThrough } from "./arcs";
import type { Anchor, Obj, Pt, Ref, World } from "./model";
import { settled, type Change } from "./ops";

export interface Grip { ref: Ref; key: string; at: Pt }

export function gripsOf(w: World, ref: Ref): Grip[] {
  const g = (key: string, at: Pt): Grip => ({ ref, key, at });
  if (ref.k === "b" || ref.k === "w") return (outlineOf(w, ref) ?? []).map((p, i) => g(`k${i}`, p));
  // Segment corners have their own handles.
  const o = ref.k === "o" ? w.drawObjects[ref.id] : null;
  if (!o) return [];
  switch (o.t) {
    case "line": return [...o.pts.map((p, i) => g(`v${i}`, p)), ...o.pts.slice(0, o.closed ? o.pts.length : -1).map((_, i) => g(`m${i}`, keyPoint(w, ref, i + 0.5)!))];
    case "circle": return [g("c", o.c), ...[0, 1, 2, 3].map((i) => g(`q${i}`, onCircle(o.c, o.r, i * 90)))];
    case "arc": return [g("c", o.c), g("s", onCircle(o.c, o.r, o.a0)), g("e", onCircle(o.c, o.r, o.a0 + o.sweep)), g("h", onCircle(o.c, o.r, o.a0 + o.sweep / 2))];
    case "text": case "insert": case "table": return [g("at", o.at)];
    case "wipe": return o.pts.map((p, i) => g(`v${i}`, p));
    case "leader": return o.pts.map((a, i) => g(`v${i}`, anchorAt(a, w)));
    case "dim": return [g("a", anchorAt(o.a, w)), g("b", anchorAt(o.b, w)), ...(o.c ? [g("cc", anchorAt(o.c, w))] : []), g("at", o.at), g("txt", dimGeom(o, w).textAt)];
    case "hatch": return [];
  }
}

/** The change a grip dragged to `to` makes; null when it would leave nothing. */
export function dragGrip(w: World, grip: Grip, to: Anchor): Change | null {
  const { ref, key } = grip, i = Number(key.slice(1)), p = { x: to.x, y: to.y };
  if (ref.k === "b" || ref.k === "w") {
    const ring = outlineOf(w, ref);
    if (!ring) return null;
    const far = ring[(i + 2) % 4], x = Math.round(Math.min(far.x, p.x)), y = Math.round(Math.min(far.y, p.y)), wide = Math.round(Math.abs(far.x - p.x)), high = Math.round(Math.abs(far.y - p.y));
    if (wide < 10 || high < 10) return null;
    const box = { x, y, w: wide, h: high };
    return ref.k === "b" ? { obstacles: w.obstacles.map((o) => (String(o.id) === ref.id ? { ...o, ...box } : o)) } : { walkways: w.walkways.map((o) => (o.id === ref.id ? { ...o, ...box } : o)) };
  }
  if (!w.drawObjects[ref.id]) return null;
  const o = settled(w.drawObjects[ref.id], w);
  const put = (n: Obj): Change => ({ objects: { [n.id]: n } });
  const d = { x: p.x - grip.at.x, y: p.y - grip.at.y }, add = (q: Pt): Pt => ({ x: q.x + d.x, y: q.y + d.y });
  switch (o.t) {
    case "line":
      // The middle of an arc bends it; its ends stay.
      if (key[0] === "m" && o.bulge?.[i]) return put({ ...o, bulge: o.bulge.map((b, k) => (k === i ? bulgeThrough(o.pts[i], p, o.pts[(i + 1) % o.pts.length]) : b)) });
      return put({ ...o, pts: o.pts.map((q, k) => (key[0] === "v" ? (k === i ? p : q) : k === i || k === (i + 1) % o.pts.length ? add(q) : q)) });
    case "circle": { const r = Math.round(dist(o.c, p) * 10) / 10; return key === "c" ? put({ ...o, c: p }) : r > 0 ? put({ ...o, r }) : null; }
    case "arc": {
      if (key === "c") return put({ ...o, c: p });
      const s = onCircle(o.c, o.r, o.a0), e = onCircle(o.c, o.r, o.a0 + o.sweep);
      if (key === "h") { const made = arcBy3(s, p, e); return made && put({ ...o, c: made.c, r: made.r, a0: made.a0, sweep: made.sweep }); }
      const a = angleOf(o.c, p), end = o.a0 + o.sweep, sweep = key === "s" ? norm360(end - a) : norm360(a - o.a0);
      return sweep > 0.1 ? put({ ...o, a0: key === "s" ? a : o.a0, sweep }) : null;
    }
    case "text": case "insert": case "table": return put({ ...o, at: p });
    case "wipe": return put({ ...o, pts: o.pts.map((q, k) => (k === i ? p : q)) });
    case "leader": return put({ ...o, pts: o.pts.map((q, k) => (k === i ? to : q)) });
    case "dim": return put(key === "txt" ? { ...o, textAt: p } : key === "at" ? { ...o, at: p, textAt: undefined } : key === "a" ? { ...o, a: to } : key === "b" ? { ...o, b: to } : { ...o, c: to });
    case "hatch": return null;
  }
}
