// Drawing sheets made from the design: paper scale and DXF. All geometry is in millimetres on the roof.
import { around, spin, type TurnedBox } from "../pv/turned";
import { cablePath } from "../pv/cableRoute";
import { firstPin, type NamedPin } from "./pins";
import { grow, outlineOf, radiusOf, setbackOf, type Shaped } from "../pv/shape";
const rangeOf = (s: number | number[]): [number, number] | undefined => (Array.isArray(s) && Math.min(...s) !== Math.max(...s) ? [Math.min(...s), Math.max(...s)] : undefined);
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { groundTables, postPoints, runsOf } from "./ground";
import { mountingInputs } from "./mounting";
import { onRoof } from "../pv/slope";
import { toDxf, Pen, PAPER_VIEW, type Layer } from "./cad/pen";
import { LINE_KINDS, lengthM, roofLinesOf, type LineKind, type RoofLine } from "./roofKit";

export type Rect = TurnedBox;
export interface Line { x1: number; y1: number; x2: number; y2: number }
/** One segment: `x y w h` is around its modules, `outline` is the edge somebody drew. Sizes in mm on the roof itself. */
export interface Block extends Rect { name: string; modules: number; outline: Array<{ x: number; y: number }>; kwp: number; tilt: number | null; azimuth: number | null; moduleW: number; moduleH: number; gap: number | null; setback: number | null; /** Lowest and highest, when edges have their own. */ setbackRange?: [number, number]; /** Rails run up and down the slope; false when they lie across it, null when it is flat or at an angle. */ railDown: boolean | null; turned: boolean }
export interface Plan {
  modules: Array<Rect & { inverter: number; /** Roof plane, as the solver counts them. */ side: number; block: number }>;
  blocks: Block[];
  /** The site as drawn on the map, when somebody drew it. */
  site: Array<{ x: number; y: number }> | null;
  keepouts: Array<Rect & Pick<Shaped, "shape" | "pts" | "clearMm"> & { label: string; path: boolean; heightM: number | null }>;
  /** Obstacles and paths too far off to draw. */
  away: number;
  rails: Line[];
  /** Where one bar of rail ends and the next begins. */
  splices: Array<{ x: number; y: number; along: number }>;
  /** Roof supports, once their spacing is known. */
  supports: Array<{ x: number; y: number }>;
  inverters: Array<{ x: number; y: number; label: string; strings: number; modules: number }>;
  /** AC panels, once their place is known. */
  panels: Array<{ x: number; y: number; label: string; units: number[] }>;
  /** Safety line, washing pipe and cable tray. */
  kit: RoofLine[];
  /** AC cables along their route, the way their length is counted. */
  cables: Array<{ label: string; points: Array<{ x: number; y: number }> }>;
  /** Things placed by hand, and the routes from the AC panel to the main panel and to the earth electrode. */
  pins: NamedPin[];
  mainRoute: Array<{ x: number; y: number }> | null;
  earthRoute: Array<{ x: number; y: number }> | null;
  /** One bonding point at the start of every rail. */
  bonds: Array<{ x: number; y: number }>;
  /** Posts of a ground system, once their spacing is known. */
  posts: Array<{ x: number; y: number }>;
  box: Rect;
  /** `box` plus obstacles, roof edges and equipment standing beside the array: what a sheet with equipment has to show. */
  view: Rect;
  /** Draw the modules of this block only. */
  only?: number;
}

const SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 5000, 7500, 10000];

/** Block letters as on a roof plan: A to Z, then AA. */
export const letter = (i: number): string => (i < 26 ? "" : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

export function planOf(d: StudioDesign, layout: SavedLayout | null): Plan | null {
  if (!d.panels.length) return null;
  const s = d.solution, north = Number((layout?.site as any)?.rotationDeg) || 0, fin = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const segs = (layout?.segments ?? []).filter((x) => x.visible !== false && x.panels?.length);
  // `d.panels` is the segments' modules one after another.
  const owner = segs.flatMap((x, i) => x.panels.map(() => i));
  const modules = d.panels.map((p, i) => ({ x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot, inverter: s?.panelClusterMap.get(p.id) ?? 0, side: s?.panelSideMap.get(p.id) ?? 0, block: owner[i] ?? 0 }));
  const inputs = mountingInputs(layout);
  const blocks = segs.map((x, i): Block => {
    const real = onRoof([x.panels[0] as Rect], x)[0], tilt = fin(x.tilt), azimuth = fin(x.azimuth), rot = real.rot ?? 0;
    const along = runsOf(d.ground, [real])[0].along, off = azimuth === null || !tilt ? null : Math.abs(Math.sin(((azimuth + north - rot - (along === "x" ? 90 : 0)) * Math.PI) / 180));
    return {
      ...around(x.panels as Rect[]), name: letter(i), modules: x.panels.length, outline: x.polygon ?? [], kwp: d.segments.find((g) => g.id === x.id)?.dcKwp ?? 0, tilt, azimuth,
      moduleW: real.w, moduleH: real.h, gap: fin(x.gap), setback: fin(x.setback), setbackRange: rangeOf(setbackOf(x)), railDown: off === null ? null : off < 0.17 ? true : off > 0.985 ? false : null, turned: !!rot,
    };
  });
  const shown = (x: { visible?: boolean }) => x.visible !== false;
  const everything = [
    ...(layout?.obstacles ?? []).filter(shown).map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h, label: o.label || "Penghalang", shape: o.shape, pts: o.pts, clearMm: o.clearMm, path: false, heightM: fin((o as any).heightM) })),
    ...((layout?.walkways ?? []) as any[]).filter((w) => shown(w) && [w.x, w.y, w.w, w.h].every(Number.isFinite)).map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, label: w.label || "Jalur jalan", path: true, heightM: null })),
  ];
  // Leftovers far from the array would only shrink the drawing; the sheet says how many were left out.
  const core = around([...modules, ...blocks.flatMap((b) => b.outline).map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))]), NEAR = 5000;
  const keepouts = everything.filter((k) => k.x < core.x + core.w + NEAR && k.x + k.w > core.x - NEAR && k.y < core.y + core.h + NEAR && k.y + k.h > core.y - NEAR);
  const runs = runsOf(d.ground, d.panels.map((p, at) => ({ ...p, at })));
  const posts = d.ground ? (segs.length ? segs.map((x) => x.panels as Rect[]) : [d.panels]).flatMap((x) => postPoints(groundTables(runsOf(true, x)), inputs)) : [];
  const rails: Line[] = [], splices: Plan["splices"] = [], supports: Plan["supports"] = [];
  for (const r of runs) {
    // Bars and supports are counted along the real rail, which a slope makes shorter on the map.
    const m = r.panels[0] as Rect & { at: number }, b = blocks[modules[m.at].block], f = !b ? 1 : r.along === "x" ? m.w / b.moduleW : m.h / b.moduleH, len = r.to - r.from;
    for (const k of [0.25, 0.75]) {
      const at = r.at + r.depth * k, on = (v: number) => spin(r.along === "x" ? { x: r.from + v, y: at } : { x: at, y: r.from + v }, r.rot ?? 0), p = on(0), q = on(len);
      rails.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
      for (let v = inputs.railStockM * 1000 * f; v < len - 1; v += inputs.railStockM * 1000 * f) splices.push({ ...on(v), along: Math.atan2(q.y - p.y, q.x - p.x) });
      if (inputs.supportSpacingM && !d.ground) { const n = Math.ceil(len / f / 1000 / inputs.supportSpacingM - 1e-9); for (let i = 0; i <= n; i++) supports.push(on((len * i) / n)); }
    }
  }
  // Where nobody placed the equipment this is the proposal of the solver, and the sheets say so.
  const inverters = s ? s.stringGroups.flatMap((g, i) => (s.inverterPins[i] ? [{ x: s.inverterPins[i].x, y: s.inverterPins[i].y, label: g.inverterLabel, strings: g.stringCount, modules: g.totalModules }] : [])) : [];
  const panels = s ? s.acPanels.map((q, i) => ({ x: q.x, y: q.y, label: s.acPanels.length > 1 ? `ACDB-${i + 1}` : "ACDB", units: q.units })) : [];
  const cables = inverters.flatMap((i, k) => { const q = panels.find((x) => x.units.includes(k)); return q ? [{ label: i.label, points: cablePath(i, q, s!.trays).pts }] : []; });
  const pins = d.pins ?? [], run = (kind: "lvmdp" | "electrode") => { const to = firstPin(pins, kind); return to && panels.length === 1 ? cablePath(panels[0], to, s?.trays ?? []).pts : null; };
  const kit = roofLinesOf(layout);
  const spots = [...inverters, ...panels, ...kit.flatMap((l) => l.points)].map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 }));
  const drawn = (layout?.site as any)?.polygonCorners, edges = blocks.flatMap((b) => b.outline).map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }));
  const site = Array.isArray(drawn) && drawn.length > 2 && drawn.every((q: any) => Number.isFinite(q?.x) && Number.isFinite(q?.y)) && around(drawn.map((q: any) => ({ x: q.x, y: q.y, w: 0, h: 0 }))).w > 1000 ? drawn : null;
  return { site, away: everything.length - keepouts.length, splices, supports, modules, blocks, keepouts, rails, inverters, panels, cables, kit, pins, mainRoute: run("lvmdp"), earthRoute: run("electrode"), bonds: rails.map((r) => ({ x: r.x1, y: r.y1 })), posts, box: around(modules), view: around([...modules, ...keepouts, ...edges, ...spots]) };
}

export function fitScale(box: Rect, area: { w: number; h: number }): number {
  const need = Math.max(box.w / area.w, box.h / area.h);
  return SCALES.find((s) => s >= need) ?? Math.ceil(need / 1000) * 1000;
}

export interface LayoutParts {
  modules: Rect[];
  areas: Array<{ name: string; pts: Array<{ x: number; y: number }>; modules: number }>;
  site: Array<{ x: number; y: number }> | null;
  obstacles: Array<Rect & Pick<Shaped, "shape" | "pts" | "clearMm"> & { label?: string; heightM?: number; visible?: boolean }>;
  walkways: Array<Rect & { label?: string; visible?: boolean }>;
  lines?: RoofLine[];
}
/** Drawing layer of each kind of line. */
export const KIT_LAYER = { safety: "TALI_PENGAMAN", pipe: "PIPA_AIR", tray: "TRAY_KABEL" } as const satisfies Record<LineKind, Layer>;
/** An obstacle in its real shape, with its free strip as a dashed line around it. */
export function obstacleShape(p: Pen, l: Layer, k: Shaped) {
  if (k.shape === "circle") {
    const x = k.x + k.w / 2, y = k.y + k.h / 2;
    p.circle(l, p.X(x), p.Y(y), radiusOf(k) / p.view.scale);
    if (k.clearMm) p.circle("JALUR_JALAN", p.X(x), p.Y(y), (radiusOf(k) + k.clearMm) / p.view.scale);
    return;
  }
  p.mLine(l, outlineOf(k), true);
  if (k.clearMm) p.mLine("JALUR_JALAN", grow(outlineOf(k), k.clearMm), true);
}
/** The whole roof plan as drawn: 1:1 in millimetres, north side up as on screen. */
export function layoutDxf(p: LayoutParts): string {
  const o = new Pen(), shown = (x: { visible?: boolean }) => x.visible !== false;
  if (p.site && p.site.length > 2) o.shape("BATAS_AREA", p.site);
  for (const a of p.areas) { o.shape("SEGMEN", a.pts); o.text(Math.min(...a.pts.map((q) => q.x)), Math.min(...a.pts.map((q) => q.y)) - 300, `${a.name}, ${a.modules} modul`, { h: 600, l: "SEGMEN" }); }
  for (const m of p.modules) o.mBox("PV_MODUL", m);
  for (const k of p.obstacles.filter(shown)) { obstacleShape(o, "PENGHALANG", k); o.text(k.x, k.y - 150, `${k.label || "Penghalang"}${k.heightM ? `, tinggi ${k.heightM} m` : ""}`, { h: 300, l: "PENGHALANG" }); }
  for (const w of p.walkways.filter(shown)) { o.mBox("JALUR_JALAN", w); o.text(w.x, w.y - 150, w.label || "Jalur jalan", { h: 300, l: "JALUR_JALAN" }); }
  for (const l of p.lines ?? []) { o.mLine(KIT_LAYER[l.kind], l.points); o.text(l.points[0].x, l.points[0].y - 150, `${LINE_KINDS[l.kind].label} ${lengthM(l).toFixed(1)} m${l.proposed ? ", usulan" : ""}`, { h: 300, l: KIT_LAYER[l.kind] }); }
  const all = [...p.modules, ...p.obstacles, ...p.walkways, ...[...(p.site ?? []), ...(p.lines ?? []).flatMap((l) => l.points), ...p.areas.flatMap((a) => a.pts)].map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))];
  // R12 has no unit setting, so the drawing says it itself.
  if (all.length) { const b = around(all); o.text(b.x, b.y + b.h + 1500, "Satuan: 1 unit = 1 mm. Skala 1:1.", { h: 600 }); }
  return toDxf(o.ents, PAPER_VIEW, 100);
}
