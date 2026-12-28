// Adding and moving single modules by hand. A place is either right or refused with the reason; nothing is pushed
// aside, shrunk or dropped to make it fit.
import { computeInsetPolygon, isPanelInsidePolygon, type FieldSegment, type Obstacle, type Panel, type Walkway } from "../PVLayout";
import { roomFor, type Pt } from "../v2/draft";
import { blocks, setbackOf } from "./shape";
import { planScale } from "./slope";
import { clearText, tooNear, type Guard } from "../v2/roof/rules";
import { around, levelled, overlap, placed, spin } from "./turned";

export interface Keepouts { obstacles: Obstacle[]; walkways: Walkway[]; /** The project's rules for one roof. */ guard?: (seg: FieldSegment) => Guard }
export type Edit = { segments: FieldSegment[]; ids: number[] } | { why: string };

const short = (s: string) => s.split(" (")[0];
/** Size of a module on the map and the distance from one to the next, along and across the row. */
function pitch(seg: FieldSegment) {
  const long = Math.max(seg.moduleWidth, seg.moduleHeight), narrow = Math.min(seg.moduleWidth, seg.moduleHeight), wide = seg.orientation === "landscape";
  const w = wide ? long : narrow, h = wide ? narrow : long, seen = planScale(seg), r = (v: number) => Math.round(v * 10) / 10;
  return { w: r(w * seen.x), h: r(h * seen.y), stepX: (w + seg.gap) * seen.x, stepY: (h + seg.gap) * seen.y, extra: Math.max(0, (seg.rowSpacing ?? 0) - seg.gap, ((seg.aisleYMm ?? 0) - seg.gap) * seen.y), path: Math.max(0, (seg.colSpacing ?? 0) - seg.gap, ((seg.aisleXMm ?? 0) - seg.gap) * seen.x) };
}

/** Places in line with a module at `from`: next to it, across the wider space between tables or groups, or whole steps away towards `to`. */
const beside = (from: number, to: number, step: number, extra: number) => [0, step, -step, ...(extra ? [step + extra, -step - extra] : []), Math.round((to - from) / step) * step].map((d) => from + d);

/** Why these modules cannot stand where they are, or null. `moving` are the modules' own ids, so they do not block themselves. */
export function blockedBy(list: Panel[], seg: FieldSegment, segments: FieldSegment[], k: Keepouts, moving: ReadonlySet<number> = new Set()): string | null {
  const box = around(list), near = <T extends { x: number; y: number; w: number; h: number; rot?: number }>(x: T) => overlap(x, box, 1);
  const rot = seg.rotation || 0, inset = computeInsetPolygon(rot ? seg.polygon.map((p) => spin(p, -rot)) : seg.polygon, setbackOf(seg));
  // Corners are whole millimetres, so a slanted edge is never perfectly level after turning.
  if (!list.every((p) => isPanelInsidePolygon(levelled({ ...p, rot: p.rot || rot || undefined }), inset, rot ? 2 : 0.5))) return `Keluar dari ${short(seg.name)}, termasuk setback ${(seg.setback / 1000).toLocaleString("id-ID")} m.`;
  for (const s of segments) if (s.id === seg.id || s.visible !== false) {
    const there = s.panels.filter((p) => !moving.has(p.id) && near(p));
    if (list.some((p) => there.some((q) => overlap(p, q, 1)))) return s.id === seg.id ? "Menimpa modul lain." : `Menimpa modul di ${short(s.name)}.`;
  }
  for (const o of [...k.obstacles, ...k.walkways]) if (list.some((p) => blocks(o, p, 1))) return `Menimpa ${o.label || "penghalang"}.`;
  const guard = k.guard?.(seg), broken = guard && list.map((p) => tooNear(p, guard.clear)).find(Boolean);
  if (broken) return `Modul ${clearText(broken)}. Kalau disengaja, beri alasannya di Periksa jalur dan tepi.`;
  return null;
}

/** One module at a clicked point: in line with its neighbours when there is room, otherwise exactly there. */
export function addModule(segments: FieldSegment[], segId: string, at: Pt, k: Keepouts): Edit {
  const seg = segments.find((s) => s.id === segId);
  if (!seg) return { why: "Segmen tidak ditemukan." };
  if (seg.panels.length + 1 > roomFor(seg)) return { why: `${short(seg.name)} dibatasi ${seg.maxKwp?.toLocaleString("id-ID")} kWp dan sudah penuh.` };
  const { w, h, stepX, stepY, extra, path } = pitch(seg), rot = seg.rotation || 0, here = spin(at, -rot);
  const top = Math.max(Date.now(), ...segments.map((s) => s.panels.reduce((m, p) => Math.max(m, p.id), 0)));
  const make = (x: number, y: number): Panel => placed({ id: top + 1, x: x - w / 2, y: y - h / 2, w, h, segmentId: seg.id } as Panel, rot);
  const spots: Pt[] = [];
  let next: Pt | null = null, best = Infinity;
  for (const p of seg.panels) { const l = levelled(p), c = { x: l.x + l.w / 2, y: l.y + l.h / 2 }, d = Math.hypot(c.x - here.x, c.y - here.y); if (d < best) { best = d; next = c; } }
  if (next) {
    const xs = beside(next.x, here.x, stepX, path), ys = beside(next.y, here.y, stepY, extra), off = (s: Pt) => Math.hypot(s.x - here.x, s.y - here.y);
    spots.push(...ys.flatMap((y) => xs.map((x) => ({ x, y }))).filter((s) => Math.abs(s.x - here.x) <= stepX / 2 + 1 && Math.abs(s.y - here.y) <= stepY / 2 + 1).sort((a, b) => off(a) - off(b)));
  }
  spots.push(here);
  let why: string | null = null;
  for (const s of spots) {
    const p = make(s.x, s.y), no = blockedBy([p], seg, segments, k);
    if (!no) return { segments: segments.map((x) => (x.id === seg.id ? { ...x, panels: [...x.panels, p] } : x)), ids: [p.id] };
    why ??= no;
  }
  return { why: why! };
}

/** Moves the chosen modules together. With `tol` they click into line with the modules that stay, `lead` first. */
export function moveModules(segments: FieldSegment[], ids: ReadonlySet<number>, d: Pt, k: Keepouts, snap?: { lead: number; tol: number }): Edit {
  let by = d;
  const home = snap && segments.find((s) => s.panels.some((p) => p.id === snap.lead));
  if (snap && home) {
    const rot = home.rotation || 0, { stepX, stepY, extra, path } = pitch(home), lead = levelled(home.panels.find((p) => p.id === snap.lead)!), flat = spin(d, -rot), to = { x: lead.x + flat.x, y: lead.y + flat.y };
    let next: Pt | null = null, best = Infinity;
    for (const p of home.panels) if (!ids.has(p.id)) { const l = levelled(p), far = Math.hypot(l.x - to.x, l.y - to.y); if (far < best) { best = far; next = l; } }
    if (next) {
      const off = (v: number, step: number, more: number) => { const r = beside(0, v, step, more).map((s) => v - s).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; return Math.abs(r) <= snap.tol ? r : 0; };
      by = spin({ x: flat.x - off(to.x - next.x, stepX, path), y: flat.y - off(to.y - next.y, stepY, extra) }, rot);
    }
  }
  const round = (v: number) => Math.round(v * 100) / 100, moved = segments.map((s) => (s.panels.some((p) => ids.has(p.id)) ? { ...s, panels: s.panels.map((p) => (ids.has(p.id) ? { ...p, x: round(p.x + by.x), y: round(p.y + by.y) } : p)) } : s));
  for (const [i, s] of moved.entries()) {
    if (s === segments[i]) continue;
    const why = blockedBy(s.panels.filter((p) => ids.has(p.id)), s, moved, k, ids);
    if (why) return { why };
  }
  return { segments: moved, ids: [...ids] };
}
