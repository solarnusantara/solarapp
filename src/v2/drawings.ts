// Drawing sheets made from the design: paper scale and DXF. All geometry is in millimetres on the roof.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { groundTables, postPoints, runsOf } from "./ground";
import { mountingInputs } from "./mounting";

export interface Rect { x: number; y: number; w: number; h: number }
export interface Line { x1: number; y1: number; x2: number; y2: number }
export interface Plan {
  modules: Array<Rect & { inverter: number }>;
  blocks: Array<Rect & { name: string; modules: number }>;
  keepouts: Array<Rect & { label: string }>;
  rails: Line[];
  inverters: Array<{ x: number; y: number; label: string; strings: number; modules: number }>;
  panel: { x: number; y: number } | null;
  /** AC cables along the roof axes, the way their length is counted. */
  cables: Array<{ label: string; points: Array<{ x: number; y: number }> }>;
  /** One bonding point at the start of every rail. */
  bonds: Array<{ x: number; y: number }>;
  /** Posts of a ground system, once their spacing is known. */
  posts: Array<{ x: number; y: number }>;
  box: Rect;
  /** `box` plus equipment standing beside the array: what a sheet with equipment has to show. */
  view: Rect;
}

/** A3 landscape with the drawing area left of a title block, in mm of paper. */
export const PAPER = { w: 420, h: 297, area: { x: 26, y: 26, w: 290, h: 245 } } as const;
const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000];

const bounds = (r: Rect[]): Rect => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of r) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x + p.w); d = Math.max(d, p.y + p.h); }
  return { x: a, y: b, w: c - a, h: d - b };
};
/** Block letters as on a roof plan: A to Z, then AA. */
export const letter = (i: number): string => (i < 26 ? "" : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

export function planOf(d: StudioDesign, layout: SavedLayout | null): Plan | null {
  if (!d.panels.length) return null;
  const s = d.solution;
  const modules = d.panels.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, inverter: s?.panelClusterMap.get(p.id) ?? 0 }));
  const segs = (layout?.segments ?? []).filter((x) => x.visible !== false && x.panels?.length);
  const blocks = segs.map((x, i) => ({ ...bounds(x.panels as Rect[]), name: letter(i), modules: x.panels.length }));
  const shown = (x: { visible?: boolean }) => x.visible !== false;
  const keepouts = [
    ...(layout?.obstacles ?? []).filter(shown).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, label: o.label || "Penghalang" })),
    ...((layout?.walkways ?? []) as any[]).filter((w) => shown(w) && [w.x, w.y, w.w, w.h].every(Number.isFinite)).map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, label: "Jalur jalan" })),
  ];
  const runs = runsOf(d.ground, d.panels);
  const posts = d.ground ? (segs.length ? segs.map((x) => x.panels as Rect[]) : [d.panels]).flatMap((x) => postPoints(groundTables(runsOf(true, x)), mountingInputs(layout))) : [];
  const rails = runs.flatMap((r) => [0.25, 0.75].map((k): Line => {
    const at = r.at + r.depth * k;
    return r.along === "x" ? { x1: r.from, y1: at, x2: r.to, y2: at } : { x1: at, y1: r.from, x2: at, y2: r.to };
  }));
  // Equipment positions nobody placed are the solver's guess; a drawing must not show them as decided.
  const placed = !!d.config?.inverterPins?.length;
  const inverters = placed && s ? s.stringGroups.flatMap((g, i) => (s.inverterPins[i] ? [{ x: s.inverterPins[i].x, y: s.inverterPins[i].y, label: g.inverterLabel, strings: g.stringCount, modules: g.totalModules }] : [])) : [];
  const panel = d.config?.mdpPin && s ? { x: s.mdpPin.x, y: s.mdpPin.y } : null;
  const cables = panel ? inverters.map((i) => ({ label: i.label, points: [{ x: i.x, y: i.y }, { x: panel.x, y: i.y }, panel] })) : [];
  const spots = [...inverters, ...(panel ? [panel] : [])].map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 }));
  return { modules, blocks, keepouts, rails, inverters, panel, cables, bonds: rails.map((r) => ({ x: r.x1, y: r.y1 })), posts, box: bounds([...modules, ...keepouts]), view: bounds([...modules, ...keepouts, ...spots]) };
}

export function fitScale(box: Rect, area: { w: number; h: number } = PAPER.area): number {
  const need = Math.max(box.w / area.w, box.h / area.h);
  return SCALES.find((s) => s >= need) ?? Math.ceil(need / 1000) * 1000;
}

export type SheetId = "layout" | "string" | "mounting" | "cable" | "earth" | "load" | "section";
const f = (v: number) => Number(v.toFixed(2));
// R12 is an 8-bit format: characters outside ASCII come out as noise.
const ascii = (t: string) => t.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
type Dxf = Array<string | number>;
const addShape = (o: Dxf, pts: Array<{ x: number; y: number }>, layer: string) => {
  o.push(0, "POLYLINE", 8, layer, 66, 1, 70, 1, 10, 0, 20, 0, 30, 0);
  for (const p of pts) o.push(0, "VERTEX", 8, layer, 10, f(p.x), 20, f(-p.y), 30, 0);
  o.push(0, "SEQEND", 8, layer);
};
const addRect = (o: Dxf, r: Rect, layer: string) => addShape(o, [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }], layer);
const addText = (o: Dxf, x: number, y: number, h: number, t: string, layer: string) => o.push(0, "TEXT", 8, layer, 10, f(x), 20, f(-y), 30, 0, 40, h, 1, ascii(t));
const openDxf = (layers: string[]): Dxf => {
  const o: Dxf = [0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 0, "ENDSEC", 0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, layers.length];
  layers.forEach((l, i) => o.push(0, "LAYER", 2, l, 70, 0, 62, i + 1, 6, "CONTINUOUS"));
  o.push(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  return o;
};
const closeDxf = (o: Dxf): string => { o.push(0, "ENDSEC", 0, "EOF"); return o.join("\r\n") + "\r\n"; };

export interface LayoutParts {
  modules: Rect[];
  areas: Array<{ name: string; pts: Array<{ x: number; y: number }>; modules: number }>;
  site: Array<{ x: number; y: number }> | null;
  obstacles: Array<Rect & { label?: string; heightM?: number; visible?: boolean }>;
  walkways: Array<Rect & { label?: string; visible?: boolean }>;
}
/** The whole roof plan as drawn: 1:1 in millimetres, north side up as on screen. */
export function layoutDxf(p: LayoutParts): string {
  const o = openDxf(["BATAS_AREA", "SEGMEN", "PV_MODUL", "PENGHALANG", "JALUR_JALAN", "CATATAN"]);
  if (p.site && p.site.length > 2) addShape(o, p.site, "BATAS_AREA");
  for (const a of p.areas) { addShape(o, a.pts, "SEGMEN"); addText(o, Math.min(...a.pts.map((q) => q.x)), Math.min(...a.pts.map((q) => q.y)) - 300, 600, `${a.name}, ${a.modules} modul`, "SEGMEN"); }
  for (const m of p.modules) addRect(o, m, "PV_MODUL");
  const shown = (x: { visible?: boolean }) => x.visible !== false;
  for (const k of p.obstacles.filter(shown)) { addRect(o, k, "PENGHALANG"); addText(o, k.x, k.y - 150, 300, `${k.label || "Penghalang"}${k.heightM ? `, tinggi ${k.heightM} m` : ""}`, "PENGHALANG"); }
  for (const w of p.walkways.filter(shown)) { addRect(o, w, "JALUR_JALAN"); addText(o, w.x, w.y - 150, 300, w.label || "Jalur jalan", "JALUR_JALAN"); }
  const all = [...p.modules, ...p.obstacles, ...p.walkways, ...[...(p.site ?? []), ...p.areas.flatMap((a) => a.pts)].map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))];
  // R12 has no unit setting, so the drawing says it itself.
  if (all.length) { const b = bounds(all); addText(o, b.x, b.y + b.h + 1500, 600, "Satuan: 1 unit = 1 mm. Skala 1:1.", "CATATAN"); }
  return closeDxf(o);
}

/** AutoCAD R12 text, which every CAD program reads. One drawing unit is one millimetre; y points up. */
export function planDxf(p: Plan, sheet: SheetId): string {
  const withRails = sheet === "mounting" || sheet === "earth", withUnits = sheet === "string" || sheet === "cable";
  const layers = ["PV_MODUL", "PV_BLOK", "PENGHALANG", ...(withRails ? ["REL"] : []), ...(sheet === "mounting" && p.posts.length ? ["TIANG"] : []), ...(withUnits ? ["INVERTER"] : []), ...(sheet === "cable" ? ["KABEL_AC"] : []), ...(sheet === "earth" ? ["BONDING"] : [])];
  const o = openDxf(layers);
  const rect = (r: Rect, layer: string) => addRect(o, r, layer), text = (x: number, y: number, h: number, t: string, layer: string) => addText(o, x, y, h, t, layer);
  for (const m of p.modules) rect(m, "PV_MODUL");
  for (const b of p.blocks) text(b.x, b.y - 300, 600, `${b.name}, ${b.modules} modul`, "PV_BLOK");
  for (const k of p.keepouts) { rect(k, "PENGHALANG"); text(k.x, k.y - 150, 300, k.label, "PENGHALANG"); }
  const line = (l: Line, layer: string) => o.push(0, "LINE", 8, layer, 10, f(l.x1), 20, f(-l.y1), 30, 0, 11, f(l.x2), 21, f(-l.y2), 31, 0);
  if (withRails) for (const l of p.rails) line(l, "REL");
  if (sheet === "mounting") for (const b of p.posts) o.push(0, "CIRCLE", 8, "TIANG", 10, f(b.x), 20, f(-b.y), 30, 0, 40, 60);
  if (sheet === "earth") for (const b of p.bonds) o.push(0, "CIRCLE", 8, "BONDING", 10, f(b.x), 20, f(-b.y), 30, 0, 40, 100);
  if (sheet === "cable") for (const c of p.cables) c.points.slice(1).forEach((q, i) => line({ x1: c.points[i].x, y1: c.points[i].y, x2: q.x, y2: q.y }, "KABEL_AC"));
  if (sheet === "cable" && p.panel) { rect({ x: p.panel.x - 500, y: p.panel.y - 350, w: 1000, h: 700 }, "INVERTER"); text(p.panel.x - 500, p.panel.y - 500, 400, "Panel AC", "INVERTER"); }
  if (withUnits) for (const i of p.inverters) { rect({ x: i.x - 500, y: i.y - 350, w: 1000, h: 700 }, "INVERTER"); text(i.x - 500, i.y - 500, 400, `${i.label}, ${i.strings} string`, "INVERTER"); }
  return closeDxf(o);
}
