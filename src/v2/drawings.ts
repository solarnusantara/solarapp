// Drawing sheets made from the design: paper scale and DXF. All geometry is in millimetres on the roof.
import { around, corners, spin, type TurnedBox } from "../pv/turned";
import { cablePath } from "../pv/cableRoute";
import { firstPin, type NamedPin } from "./pins";
import { grow, outlineOf, radiusOf, setbackOf, type Shaped } from "../pv/shape";
const rangeOf = (s: number | number[]): [number, number] | undefined => (Array.isArray(s) && Math.min(...s) !== Math.max(...s) ? [Math.min(...s), Math.max(...s)] : undefined);
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { groundTables, postPoints, runsOf } from "./ground";
import { eavesOf, type Eave } from "./roof/eaves";
import { mountingInputs, pointOn, railLayout, purlinLines, toPlan } from "./mounting";
import { onRoof } from "../pv/slope";
import { offModules } from "./roof/omit";
import { toDxf } from "./cad/dxfOut";
import { Pen, PAPER_VIEW, type Layer } from "./cad/pen";
import { extentOf, worldOf } from "./draw/emit";
import { emitCad } from "./cad/emitCad";
import type { World } from "./draw/model";
import { splitSite, type SiteKind } from "./siteMap";
import { LINE_KINDS, lengthM, roofLinesOf, type LineKind, type RoofLine } from "./roofKit";

export type Rect = TurnedBox;
export interface Line { x1: number; y1: number; x2: number; y2: number }
/** One segment: `x y w h` is around its modules, `outline` is the edge somebody drew. Sizes in mm on the roof itself. */
export interface Block extends Rect { name: string; modules: number; outline: Array<{ x: number; y: number }>; kwp: number; tilt: number | null; azimuth: number | null; moduleW: number; moduleH: number; gap: number | null; setback: number | null; /** Lowest and highest, when edges have their own. */ setbackRange?: [number, number]; /** Rails run up and down the slope; false when they lie across it, null when it is flat or at an angle. */ railDown: boolean | null; turned: boolean }
export interface Plan {
  modules: Array<Rect & { inverter: number; /** Roof plane, as the solver counts them. */ side: number; block: number; /** Block between the free strips of its roof. */ part?: number }>;
  blocks: Block[];
  /** The site as drawn on the map, when somebody drew it. */
  site: Array<{ x: number; y: number }> | null;
  keepouts: Array<Rect & Pick<Shaped, "shape" | "pts" | "clearMm"> & { label: string; path: boolean; heightM: number | null }>;
  /** Obstacles and paths too far off to draw. */
  away: number;
  rails: Line[];
  /** Where one bar of rail ends and the next begins. */
  splices: Array<{ x: number; y: number; along: number }>;
  /** Where the clamps sit on the rails. */
  eaves: Eave[];
  /** Roof purlins from "Data lapangan", cut to the roof edge. */
  purlins: Line[];
  mids: Array<{ x: number; y: number; along: number }>;
  ends: Array<{ x: number; y: number; along: number }>;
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
  battery?: StudioDesign["battery"];
  mainRoute: Array<{ x: number; y: number }> | null;
  earthRoute: Array<{ x: number; y: number }> | null;
  /** One bonding point at the start of every rail. */
  bonds: Array<{ x: number; y: number }>;
  /** Posts of a ground system, once their spacing is known. */
  posts: Array<{ x: number; y: number }>;
  box: Rect;
  /** `box` plus obstacles, roof edges and equipment standing beside the array: what a sheet with equipment has to show. */
  view: Rect;
  /** Switched-off modules: drawn hatched, counted nowhere. */
  off?: Rect[];
  /** Draw the modules of this block only. */
  only?: number;
  /** Free drawing of the drafter: lines, notes, dimensions. */
  draw?: World;
  /** Streets, neighbouring buildings and the way in, for the site sheet. */
  surroundings?: ReturnType<typeof splitSite>["around"];
}

/** Paper scales a drawing may have. */
export const SCALES = [1, 2, 5, 10, 20, 25, 40, 50, 75, 100, 125, 150, 200, 250, 400, 500, 750, 1000, 1250, 2000, 2500, 5000, 10000];

/** Block letters as on a roof plan: A to Z, then AA. */
export const letter = (i: number): string => (i < 26 ? "" : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

export function planOf(d: StudioDesign, layout: SavedLayout | null): Plan | null {
  if (!d.panels.length) return null;
  const s = d.solution, north = Number((layout?.site as any)?.rotationDeg) || 0, fin = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const segs = (layout?.segments ?? []).filter((x) => x.visible !== false && x.panels?.length);
  // `d.panels` is the segments' modules one after another.
  const owner = segs.flatMap((x, i) => x.panels.map(() => i));
  const modules = d.panels.map((p, i) => ({ x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot, inverter: s?.panelClusterMap.get(p.id) ?? 0, side: s?.panelSideMap.get(p.id) ?? 0, block: owner[i] ?? 0, ...(p.part !== undefined && { part: p.part }) }));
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
  const posts = d.ground ? (segs.length ? segs.map((x) => x.panels as Rect[]) : [d.panels]).flatMap((x) => postPoints(groundTables(runsOf(true, x)), inputs)) : [];
  // The same rails as the quantities, laid on the roof at real size and brought back to the drawing.
  const rails: Line[] = [], splices: Plan["splices"] = [], supports: Plan["supports"] = [], mids: Plan["mids"] = [], ends: Plan["ends"] = [];
  for (const r of railLayout(runsOf(d.ground, d.roofPanels), inputs).rails) {
    const on = (v: number) => toPlan(r.roof, pointOn(r, v), r.rot ?? 0), p = on(r.s0), q = on(r.s1), along = Math.atan2(q.y - p.y, q.x - p.x);
    rails.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y });
    for (const v of r.splices) splices.push({ ...on(v), along });
    if (!d.ground) for (const v of r.supports ?? []) supports.push(on(v));
    for (const v of r.mids) mids.push({ ...on(v), along });
    for (const v of r.ends) ends.push({ ...on(v), along });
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
  const purlins = d.ground ? [] : [...new Set(inputs.roofs?.values() ?? [])].flatMap((f) => purlinLines(f).map(([a, b]) => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })));
  const { roof: draw, around: surroundings } = splitSite(worldOf(layout));
  return { eaves: eavesOf(layout), off: offModules((layout?.segments ?? []) as any), draw, surroundings, purlins, site, away: everything.length - keepouts.length, splices, supports, mids, ends, modules, blocks, keepouts, rails, inverters, panels, cables, kit, pins, battery: d.battery, mainRoute: run("lvmdp"), earthRoute: run("electrode"), bonds: rails.map((r) => ({ x: r.x1, y: r.y1 })), posts, box: around(modules), view: around([...modules, ...keepouts, ...edges, ...spots]) };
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
  off?: Rect[];
  lines?: RoofLine[];
  draw?: World;
}
/** Drawing layer of each kind of line. */
export const KIT_LAYER = { safety: "TALI_PENGAMAN", pipe: "PIPA_AIR", tray: "TRAY_KABEL", fence: "PAGAR", firewall: "DINDING_API", gutter: "TALANG" } as const satisfies Record<LineKind, Layer>;
/** A switched-off module: its outline and hatching, on a layer of its own. */
export function hatched(p: Pen, b: Rect) {
  const c = corners(b), at = (i: number, f: number) => ({ x: c[i].x + (c[(i + 1) % 4].x - c[i].x) * f, y: c[i].y + (c[(i + 1) % 4].y - c[i].y) * f });
  p.mLine("MODUL_MATI", c, true);
  for (const f of [0.25, 0.5, 0.75]) { p.mLine("MODUL_MATI", [at(0, f), at(3, 1 - f)]); p.mLine("MODUL_MATI", [at(1, f), at(2, 1 - f)]); }
  p.mLine("MODUL_MATI", [c[1], c[3]]);
}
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
  for (const m of p.off ?? []) hatched(o, m);
  for (const k of p.obstacles.filter(shown)) { obstacleShape(o, "PENGHALANG", k); o.text(k.x, k.y - 150, `${k.label || "Penghalang"}${k.heightM ? `, tinggi ${k.heightM} m` : ""}`, { h: 300, l: "PENGHALANG" }); }
  for (const w of p.walkways.filter(shown)) { o.mBox("JALUR_JALAN", w); o.text(w.x, w.y - 150, w.label || "Jalur jalan", { h: 300, l: "JALUR_JALAN" }); }
  for (const l of p.lines ?? []) { o.mLine(KIT_LAYER[l.kind], l.points); o.text(l.points[0].x, l.points[0].y - 150, `${LINE_KINDS[l.kind].label} ${lengthM(l).toFixed(1)} m${l.proposed ? ", usulan" : ""}`, { h: 300, l: KIT_LAYER[l.kind] }); }
  // 1:1 in millimetres, so paper sizes are taken at 1:100 like the labels above.
  if (p.draw) emitCad(o, p.draw, undefined, 100);
  const all = [...p.modules, ...p.obstacles, ...p.walkways, ...[...(p.site ?? []), ...(p.lines ?? []).flatMap((l) => l.points), ...p.areas.flatMap((a) => a.pts)].map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))];
  // Not every program reads the unit setting, so the drawing says it itself.
  if (all.length) { const b = around(all); o.text(b.x, b.y + b.h + 1500, "Satuan: 1 unit = 1 mm. Skala 1:1.", { h: 600 }); }
  return toDxf(o.ents, PAPER_VIEW, 100);
}
