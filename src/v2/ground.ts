// Ground mounting worked out from the drawn modules: tables, frames, posts and the side view of one table.
// Post spacing, clearance and foundation come from a structural engineer; without them those lines stay empty.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { mountingInputs, railRuns, takeoff, type Box, type MountingInputs, type Run, type Takeoff } from "./mounting";
import { sunAt } from "./shading";
import { spin } from "../pv/turned";

const RAD = Math.PI / 180;
/** Rows closer together than this stand on the same frames. */
const SAME_TABLE_MM = 60;
export const FOUNDATIONS = { pile: "Bored pile", ram: "Tiang pancang baja", strip: "Fondasi menerus", anchor: "Angkur di pelat beton" } as const;

/** Rows of modules on the same frames. `top` and `bottom` are along the slope, in mm of the drawing turned back by `rot`. */
export interface GroundTable { rot?: number; from: number; to: number; top: number; bottom: number; runs: Run[] }

/** Purlins always run along the table, also under landscape modules. */
export const runsOf = (ground: boolean, panels: Box[]): Run[] => railRuns(panels, ground ? "x" : undefined);

export function groundTables(runs: Run[]): GroundTable[] {
  const tables: GroundTable[] = [];
  for (const r of [...runs].sort((a, b) => a.at - b.at || a.from - b.from)) {
    const hit = tables.find((t) => {
      const gap = r.at - t.bottom, shared = Math.min(t.to, r.to) - Math.max(t.from, r.from);
      return t.rot === r.rot && gap > -1 && gap <= SAME_TABLE_MM && shared > Math.min(t.to - t.from, r.to - r.from) / 2;
    });
    if (hit) { hit.from = Math.min(hit.from, r.from); hit.to = Math.max(hit.to, r.to); hit.bottom = r.at + r.depth; hit.runs.push(r); }
    else tables.push({ rot: r.rot, from: r.from, to: r.to, top: r.at, bottom: r.at + r.depth, runs: [r] });
  }
  return tables;
}

const framesOf = (t: GroundTable, spanM: number) => Math.max(1, Math.ceil((t.to - t.from) / 1000 / spanM - 1e-9)) + 1;

export interface GroundTakeoff { tables: number; mostRows: number; frames: number | null; posts: number | null; foundations: number | null }
export function groundTakeoff(tables: GroundTable[], i: MountingInputs): GroundTakeoff {
  const span = i.postSpanM, frames = span ? tables.reduce((n, t) => n + framesOf(t, span), 0) : null;
  const posts = frames !== null && i.legs ? frames * i.legs : null;
  return { tables: tables.length, mostRows: tables.reduce((n, t) => Math.max(n, t.runs.length), 0), frames, posts, foundations: !i.foundation ? null : i.foundation === "strip" ? frames : posts };
}

/** Rails and clamps for either kind of mounting; what carries them is a roof support or a post. */
export function takeoffOf(ground: boolean, panels: Box[], i: MountingInputs): Takeoff {
  const runs = runsOf(ground, panels), t = takeoff(runs, i);
  return ground ? { ...t, supports: groundTakeoff(groundTables(runs), i).posts } : t;
}

/** Where the posts stand along the slope, as a share of it. Drawn, not calculated. */
const POST_AT = { 1: [0.5], 2: [0.25, 0.75] } as const;
export function postPoints(tables: GroundTable[], i: MountingInputs): Array<{ x: number; y: number }> {
  const span = i.postSpanM, legs = i.legs;
  if (!span || !legs) return [];
  return tables.flatMap((t) => {
    const n = framesOf(t, span);
    return Array.from({ length: n }, (_, k) => POST_AT[legs].map((f) => spin({ x: t.from + ((t.to - t.from) * k) / (n - 1), y: t.top + (t.bottom - t.top) * f }, t.rot ?? 0))).flat();
  });
}

export interface TableSection {
  slopeM: number; tilt: number; depthM: number; riseM: number; rows: number; rowM: number;
  clearanceM: number; rearM: number; legs: 1 | 2 | null; foundation: MountingInputs["foundation"];
  /** Free ground between this table and the next one, or null when there is no next one. */
  gapM: number | null;
}
export interface GroundPart { id: string; name: string; tilt: number; azimuth: number; tables: GroundTable[]; slopeM: number; depthM: number; riseM: number; gapM: number | null }

export function groundParts(layout: SavedLayout | null, d: StudioDesign): GroundPart[] {
  const segs = (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length);
  const from = segs.length ? segs.map((s) => ({ id: s.id, name: s.name, tilt: Number(s.tilt), azimuth: Number(s.azimuth), panels: s.panels as Box[] })) : [{ id: "all", name: "Semua modul", tilt: d.tilt, azimuth: d.azimuth, panels: d.panels as Box[] }];
  return from.map(({ panels, ...p }) => {
    const tables = groundTables(runsOf(true, panels)), tilt = Number.isFinite(p.tilt) ? p.tilt : d.tilt;
    const deep = tables.reduce((a, t) => (t.bottom - t.top > a.bottom - a.top ? t : a), tables[0]);
    const slopeM = (deep.bottom - deep.top) / 1000, depthM = slopeM * Math.cos(tilt * RAD);
    // The drawing shows modules at full size, so the free ground is a little wider than the drawn gap.
    let pitch = Infinity;
    for (const t of tables) for (const n of tables) if (n.rot === t.rot && n.top > t.bottom && Math.min(t.to, n.to) > Math.max(t.from, n.from)) pitch = Math.min(pitch, (n.top - t.bottom) / 1000 + ((t.bottom - t.top) / 1000) * (1 - Math.cos(tilt * RAD)));
    return { ...p, tilt, azimuth: Number.isFinite(p.azimuth) ? p.azimuth : d.azimuth, tables, slopeM, depthM, riseM: slopeM * Math.sin(tilt * RAD), gapM: Number.isFinite(pitch) ? pitch : null };
  });
}

export function sectionOf(p: GroundPart, i: MountingInputs): TableSection | null {
  if (i.clearanceM === null) return null;
  const rows = Math.max(...p.tables.map((t) => t.runs.length));
  return { slopeM: p.slopeM, tilt: p.tilt, depthM: p.depthM, riseM: p.riseM, rows, rowM: p.slopeM / rows, clearanceM: i.clearanceM, rearM: i.clearanceM + p.riseM, legs: i.legs, foundation: i.foundation, gapM: p.gapM };
}

/** Free ground that keeps the row behind in the sun from 09.00 to 15.00 solar time on both solstices. */
export function noShadeGapM(lat: number, azimuth: number, riseM: number): number {
  let need = 0;
  for (const day of [172, 355]) for (const hour of [9, 10.5, 12, 13.5, 15]) {
    const s = sunAt(lat, day, hour);
    if (s.cosZenith <= 0) continue;
    // Length of the shadow away from the side the table faces.
    need = Math.max(need, (riseM * Math.cos((s.azimuth - azimuth) * RAD) * Math.sqrt(1 - s.cosZenith ** 2)) / s.cosZenith);
  }
  return need;
}

export type Layer = "TANAH" | "MODUL" | "RANGKA" | "FONDASI" | "UKURAN";
export interface Shape { layer: Layer; points: Array<[number, number]> }
export interface Label { x: number; y: number; text: string; /** Beside the point instead of centred on it: -1 left, 1 right. */ side?: -1 | 1 }
/** Side view in metres, x to the back and y up from the ground. Shared by the screen, the sheet and the DXF. */
export function sectionShapes(s: TableSection): { shapes: Shape[]; labels: Label[]; box: { x0: number; x1: number; y0: number; y1: number } } {
  const shapes: Shape[] = [], labels: Label[] = [], c = Math.cos(s.tilt * RAD), n = Math.sin(s.tilt * RAD), pitch = s.gapM === null ? null : s.depthM + s.gapM;
  const line = (layer: Layer, ...points: Array<[number, number]>) => shapes.push({ layer, points });
  const text = (x: number, y: number, t: string) => labels.push({ x, y, text: t });
  const f = (v: number) => `${v.toFixed(2).replace(".", ",")} m`;
  const x1 = s.depthM + (pitch ?? 0), below = 0.6;
  for (const x of pitch === null ? [0] : [0, pitch]) {
    // The clearance is to the underside of the modules, which lie 0,12 m above the rafter.
    const on = (along: number, up: number): [number, number] => [x + along * c - (up - 0.12) * n, s.clearanceM + along * n + (up - 0.12) * c];
    for (let r = 0; r < s.rows; r++) line("MODUL", on(r * s.rowM + 0.01, 0.12), on((r + 1) * s.rowM - 0.01, 0.12), on((r + 1) * s.rowM - 0.01, 0.155), on(r * s.rowM + 0.01, 0.155), on(r * s.rowM + 0.01, 0.12));
    for (let r = 0; r < s.rows; r++) for (const k of [0.25, 0.75]) { const a = (r + k) * s.rowM; line("RANGKA", on(a - 0.03, 0.06), on(a + 0.03, 0.06), on(a + 0.03, 0.12), on(a - 0.03, 0.12), on(a - 0.03, 0.06)); }
    if (!s.legs) continue;
    line("RANGKA", on(0.1 * s.slopeM, 0), on(0.9 * s.slopeM, 0), on(0.9 * s.slopeM, 0.06), on(0.1 * s.slopeM, 0.06), on(0.1 * s.slopeM, 0));
    for (const k of POST_AT[s.legs]) {
      const [px, py] = on(k * s.slopeM, 0);
      line("RANGKA", [px - 0.04, 0], [px - 0.04, py], [px + 0.04, py], [px + 0.04, 0]);
      if (!s.foundation) continue;
      const w = { pile: 0.15, ram: 0.04, strip: 0.3, anchor: 0.12 }[s.foundation], h = { pile: below, ram: below, strip: 0.35, anchor: 0.12 }[s.foundation];
      line("FONDASI", [px - w, 0], [px - w, -h], [px + w, -h], [px + w, 0]);
    }
  }
  line("TANAH", [-0.8, 0], [x1 + 0.8, 0]);
  const down = -below - 0.25;
  const across = (a: number, b: number, y: number, t: string) => { line("UKURAN", [a, y], [b, y]); for (const x of [a, b]) line("UKURAN", [x, y - 0.06], [x, y + 0.06]); text((a + b) / 2, y - 0.2, t); };
  const up = (x: number, a: number, b: number, t: string, side: -1 | 1) => { line("UKURAN", [x, a], [x, b]); for (const y of [a, b]) line("UKURAN", [x - 0.06, y], [x + 0.06, y]); labels.push({ x, y: (a + b) / 2, text: t, side }); };
  across(0, s.depthM, down, f(s.depthM));
  if (pitch !== null) across(s.depthM, pitch, down, f(s.gapM!));
  up(-0.35, 0, s.clearanceM, f(s.clearanceM), -1);
  up(s.depthM + 0.25, 0, s.rearM, f(s.rearM), 1);
  text(s.depthM / 2, s.clearanceM + s.riseM / 2 + 0.55, `${String(Number(s.tilt.toFixed(1))).replace(".", ",")}°, ${f(s.slopeM)}`);
  return { shapes, labels, box: { x0: -1.3, x1: Math.max(x1, s.depthM + 0.7) + 0.6, y0: down - 0.35, y1: s.rearM + 0.6 } };
}

/** AutoCAD R12, one unit is one millimetre. */
export function sectionDxf(s: TableSection): string {
  const { shapes, labels } = sectionShapes(s), o: Array<string | number> = [], mm = (v: number) => Number((v * 1000).toFixed(1));
  const layers: Layer[] = ["TANAH", "MODUL", "RANGKA", "FONDASI", "UKURAN"];
  o.push(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 0, "ENDSEC", 0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, layers.length);
  layers.forEach((l, i) => o.push(0, "LAYER", 2, l, 70, 0, 62, i + 1, 6, "CONTINUOUS"));
  o.push(0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
  for (const { layer, points } of shapes) points.slice(1).forEach((p, i) => o.push(0, "LINE", 8, layer, 10, mm(points[i][0]), 20, mm(points[i][1]), 30, 0, 11, mm(p[0]), 21, mm(p[1]), 31, 0));
  for (const l of labels) o.push(0, "TEXT", 8, "UKURAN", 10, mm(l.x) + (l.side ? (l.side < 0 ? -500 : 80) : -250), 20, mm(l.y), 30, 0, 40, 100, 1, l.text.replace("°", "%%d"));
  o.push(0, "ENDSEC", 0, "EOF");
  return o.join("\r\n") + "\r\n";
}

