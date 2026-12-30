// Shade that drawn obstacles throw on the modules, per roof direction, as the hourly simulation takes it.
// Sloping roofs come from pv/roofPlanes; only obstacles somebody drew are known.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { surveyOf } from "./survey";
import { buildingShade, parapetsOf, rackTables, rowShade } from "./roof/shade";
import { heightAt, roofPlanes, slopeGap } from "../pv/roofPlanes";
export const NO_SLOPE = "Kemiringan atap belum diisi";
import { spin } from "../pv/turned";

interface Rect { x: number; y: number; w: number; h: number }
interface Module extends Rect { rot?: number }
export interface Obstacle extends Rect { /** Above the plane of the modules, in metres. */ heightM: number; /** Height of the roof it stands on, m above the eaves; absent on a flat roof. */ baseM?: number }
/** Height of the roof under a point of the plan, m above the eaves. */
export type Surface = (x: number, y: number) => number;
export interface PlaneShade { /** Part of the modules without direct sun, by month and hour of solar time. */ beam: number[][]; /** Part of the sky the obstacles hide. */ diffuse: number }
export type Shading = { state: "none" } | { state: "need"; missing: string[] } | { state: "ok"; planes: PlaneShade[] };

const RAD = Math.PI / 180;
/** The average day of each month (Klein 1977). */
const DAYS = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
const SAMPLE = 800;
const BITS = Array.from({ length: 16 }, (_, i) => (i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1) + (i >> 3));
const isTree = (label: unknown) => /pohon|tree/i.test(String(label ?? ""));

/** Height and azimuth of the sun, clockwise from north. The same formulas as the simulation on the server. */
export function sunAt(latDeg: number, day: number, solarHour: number): { cosZenith: number; azimuth: number } {
  const lat = latDeg * RAD, decl = 23.45 * Math.sin(((360 * (284 + day)) / 365) * RAD) * RAD, w = 15 * (solarHour - 12) * RAD;
  const cosZenith = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(w);
  const sin = Math.max(1e-6, Math.sqrt(1 - Math.min(1, cosZenith * cosZenith)));
  const c = Math.acos(Math.max(-1, Math.min(1, (Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(w)) / sin)));
  return { cosZenith, azimuth: (w < 0 ? c : 2 * Math.PI - c) / RAD };
}

/** Does the line from a point towards (dx, dy), as long as the obstacle's shadow, cross the obstacle? */
function hits(px: number, py: number, dx: number, dy: number, o: Rect): boolean {
  let from = 0, to = 1;
  for (const [p, d, lo, hi] of [[px, dx, o.x, o.x + o.w], [py, dy, o.y, o.y + o.h]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    const a = (lo - p) / d, b = (hi - p) / d;
    from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
    if (from > to) return false;
  }
  return true;
}

/**
 * Other things that shade, such as parapets and the row in front: whether a point is dark with the sun at that bearing on the drawing and that height.
 * `z` is the height of the roof under the point, when the caller has it already. `near`: every point that will be asked about
 * lies in this box, at least `low` metres high, so what cannot reach the box may be left out.
 */
export type Blocker = (bearing: number, tanElevation: number, near?: Near) => ((x: number, y: number, z?: number) => boolean) | null;
export interface Near { x0: number; y0: number; x1: number; y1: number; low: number }

/** Side of the squares a roof is cut into, mm: about the length of a shadow in the morning. */
const TILE_MM = 15000;
/** Points sorted into squares, so that each square looks only at the walls and roofs that can shade it. */
function tilesOf(X: ArrayLike<number>, Y: ArrayLike<number>, Z: ArrayLike<number>): Array<{ near: Near; at: number[] }> {
  const tiles = new Map<string, { near: Near; at: number[] }>();
  for (let j = 0; j < X.length; j++) {
    const key = `${Math.floor(X[j] / TILE_MM)},${Math.floor(Y[j] / TILE_MM)}`, t = tiles.get(key);
    if (!t) { tiles.set(key, { near: { x0: X[j], x1: X[j], y0: Y[j], y1: Y[j], low: Z[j] }, at: [j] }); continue; }
    const n = t.near;
    n.x0 = Math.min(n.x0, X[j]); n.x1 = Math.max(n.x1, X[j]); n.y0 = Math.min(n.y0, Y[j]); n.y1 = Math.max(n.y1, Y[j]); n.low = Math.min(n.low, Z[j]);
    t.at.push(j);
  }
  return [...tiles.values()];
}

/** Four points spread over a module. */
function samplesOf(p: Module): Array<[number, number]> {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => { const d = spin({ x: (i * p.w) / 4, y: (j * p.h) / 4 }, p.rot ?? 0); return [p.x + p.w / 2 + d.x, p.y + p.h / 2 + d.y]; });
}

/** Part of a year's direct sun on a flat surface that obstacles keep from each module, 0 to 1, under a clear sky. */
export function moduleShade(panels: Module[], obstacles: Obstacle[], lat: number, northDeg: number, also?: Blocker, surface?: Surface): Float64Array {
  const lost = new Float64Array(panels.length), high = obstacles.filter((o) => o.heightM > 0);
  if (!high.length && !also) return lost;
  // Four points per module, modules in order of height on the drawing, so a shadow looks only at the rows it reaches.
  const n = panels.length, order = panels.map((_, i) => i).sort((a, b) => panels[a].y + panels[a].h / 2 - panels[b].y - panels[b].h / 2);
  const X = new Float64Array(4 * n), Y = new Float64Array(4 * n), mid = new Float64Array(n), shaded = new Uint8Array(n);
  const Z = new Float64Array(4 * n);
  let reach = 0, floor = 0;
  order.forEach((p, i) => { mid[i] = panels[p].y + panels[p].h / 2; samplesOf(panels[p]).forEach(([x, y], k) => { X[4 * i + k] = x; Y[4 * i + k] = y; reach = Math.max(reach, Math.abs(y - mid[i])); }); });
  if (surface) { for (let j = 0; j < 4 * n; j++) Z[j] = surface(X[j], Y[j]); floor = Z.reduce((a, b) => Math.min(a, b), Infinity); if (!n) floor = 0; }
  let all = 0;
  const tiles = also ? tilesOf(X, Y, Z) : [];
  for (const day of DAYS) for (let h = 0; h < 24; h++) {
    const s = sunAt(lat, day, h + 0.5);
    if (s.cosZenith <= 0.05) continue;
    // Direct sun through clear air (Meinel 1976), on a level surface.
    const light = 0.7 ** (1 / s.cosZenith) ** 0.678 * s.cosZenith, tan = s.cosZenith / Math.sqrt(1 - Math.min(0.999999, s.cosZenith ** 2)), a = (s.azimuth + northDeg) * RAD;
    all += light;
    for (const o of high) {
      // How far the top reaches above the lowest module; on a flat roof that is its own height.
      const top = (o.baseM ?? 0) + o.heightM;
      if (top <= floor) continue;
      const len = ((top - floor) * 1000) / tan, dx = len * Math.sin(a), dy = -len * Math.cos(a);
      // Only modules within the shadow's own box can be touched by it.
      const x0 = Math.min(o.x, o.x - dx), x1 = Math.max(o.x + o.w, o.x + o.w - dx), y0 = Math.min(o.y, o.y - dy), y1 = Math.max(o.y + o.h, o.y + o.h - dy);
      let lo = 0;
      for (let hi = n; lo < hi;) { const m = (lo + hi) >> 1; if (mid[m] < y0 - reach) lo = m + 1; else hi = m; }
      for (let i = lo; i < n && mid[i] <= y1 + reach; i++) {
        if (shaded[i] === 15) continue;
        for (let k = 0, j = 4 * i; k < 4; k++, j++) if (X[j] >= x0 && X[j] <= x1 && Y[j] >= y0 && Y[j] <= y1) {
          // A higher point needs less of the ray to clear the top.
          const part = Z[j] === floor ? 1 : (top - Z[j]) / (top - floor);
          if (part > 0 && hits(X[j], Y[j], dx * part, dy * part, o)) shaded[i] |= 1 << k;
        }
      }
    }
    for (const t of tiles) {
      const more = also!(a, tan, t.near);
      if (more) for (const j of t.at) if (!(shaded[j >> 2] & (1 << (j & 3))) && more(X[j], Y[j], Z[j])) shaded[j >> 2] |= 1 << (j & 3);
    }
    for (let i = 0; i < n; i++) if (shaded[i]) { lost[order[i]] += light * (BITS[shaded[i]] / 4); shaded[i] = 0; }
  }
  return lost.map((v) => v / all);
}

export function planeShade(panels: Module[], obstacles: Obstacle[], lat: number, northDeg: number, also?: Blocker, surface?: Surface): PlaneShade {
  // A share of many modules does not need every module.
  const step = Math.max(1, panels.length / SAMPLE), points: Array<[number, number]> = [];
  for (let i = 0; i < panels.length; i += step) {
    const p = panels[Math.floor(i)];
    points.push(...samplesOf(p));
  }
  const high = obstacles.filter((o) => o.heightM > 0), z = points.map(([x, y]) => surface?.(x, y) ?? 0);
  const tiles = tilesOf(points.map((q) => q[0]), points.map((q) => q[1]), z);
  const hidden = (azimuth: number, tanElevation: number): number => {
    const a = (azimuth + northDeg) * RAD;
    const rays = high.map((o) => { const top = (o.baseM ?? 0) + o.heightM, len = 1000 / tanElevation; return { o, top, dx: len * Math.sin(a), dy: -len * Math.cos(a) }; });
    let n = 0;
    for (const t of tiles) {
      const more = also?.(a, tanElevation, t.near);
      if (!more && !rays.length) continue;
      for (const i of t.at) { const [x, y] = points[i]; if (rays.some((r) => r.top > z[i] && hits(x, y, r.dx * (r.top - z[i]), r.dy * (r.top - z[i]), r.o)) || more?.(x, y, z[i])) n++; }
    }
    return points.length ? n / points.length : 0;
  };
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  const beam = DAYS.map((day) => Array.from({ length: 24 }, (_, h) => {
    const s = sunAt(lat, day, h + 0.5);
    return s.cosZenith <= 0.05 ? 0 : round(hidden(s.azimuth, s.cosZenith / Math.sqrt(1 - Math.min(0.999999, s.cosZenith ** 2))));
  }));
  // Even sky: every ring counts by the light it brings to a flat surface.
  let sum = 0, all = 0;
  for (let e = 5; e < 90; e += 10) for (let az = 0; az < 360; az += 22.5) {
    const weight = Math.sin(e * RAD) * Math.cos(e * RAD);
    all += weight; sum += weight * hidden(az, Math.tan(e * RAD));
  }
  return { beam, diffuse: round(sum / all) };
}

/** What casts shade, or what is still unknown about it. */
export function shadeSources(layout: SavedLayout | null, ground: boolean): { missing: string[]; obstacles: Obstacle[] } {
  const drawn: any[] = Array.isArray(layout?.obstacles) ? (layout!.obstacles as any[]) : [], roofM = ground ? 0 : surveyOf(layout).heightM;
  const missing = drawn.filter((o) => typeof o.heightM !== "number" || !Number.isFinite(o.heightM)).map((o) => String(o.label || "Penghalang"));
  // A tree stands on the ground, so what reaches above the modules depends on the height of the roof.
  if (roofM === undefined && drawn.some((o) => isTree(o.label))) missing.push("Tinggi atap di Survey");
  if (slopeGap(layout, ground)) missing.push(NO_SLOPE);
  const planes = roofPlanes(layout, ground);
  // What is built on the roof stands on the slope; a tree stands on the ground and is measured from the eaves.
  return { missing, obstacles: missing.length ? [] : drawn.map((o) => {
    const baseM = isTree(o.label) ? 0 : heightAt(planes, +o.x + o.w / 2, +o.y + o.h / 2);
    return { x: +o.x, y: +o.y, w: +o.w, h: +o.h, heightM: Math.max(0, o.heightM - (isTree(o.label) ? roofM ?? 0 : 0)), ...(baseM > 0 && { baseM }) };
  }) };
}

/** Everything `planesOf` needs, as plain data. `key` is the same as long as the answer is. */
export interface PlanesInput { key: string; panels: Module[][]; obstacles: Obstacle[]; walls: ReturnType<typeof parapetsOf>; tables: ReturnType<typeof rackTables>; roof: ReturnType<typeof roofPlanes>; lat: number; north: number }
export const planesOf = (i: PlanesInput): PlaneShade[] =>
  i.panels.map((p) => planeShade(p, i.obstacles, i.lat, i.north, buildingShade(i.walls, i.tables, i.roof), i.roof.length ? (x, y) => heightAt(i.roof, x, y) : undefined));

/** What there is to work out, without the working out. */
export function shadingPlan(layout: SavedLayout | null, d: StudioDesign): Exclude<Shading, { state: "ok" }> | { state: "ready"; input: PlanesInput } {
  const drawn: any[] = Array.isArray(layout?.obstacles) ? (layout!.obstacles as any[]) : [];
  // The hourly simulator only knows the tilt and bearing of a plane, so rows in front of rows are worked out here too.
  const walls = parapetsOf(layout), tables = rackTables(layout, d.ground), rows = rowShade(tables) !== undefined, roof = roofPlanes(layout, d.ground);
  if ((!drawn.length && !walls.length && !rows && roof.length < 2 && !slopeGap(layout, d.ground)) || !d.coords || !d.planes.length) return { state: "none" };
  const { missing, obstacles } = shadeSources(layout, d.ground);
  if (missing.length) return { state: "need", missing };
  const north = Number((layout?.site as any)?.rotationDeg) || 0;
  // Every save makes a new document; the answer only changes with what goes into it.
  let sig = 0;
  for (const p of d.planes) for (const m of p.panels) sig = (sig * 31 + m.x * 7 + m.y * 13 + m.w + m.h + (m.rot ?? 0)) % 2147483647;
  const key = JSON.stringify([obstacles, walls, rows && tables, roof, north, d.coords.lat, d.planes.map((p) => p.panels.length), sig]);
  return { state: "ready", input: { key, panels: d.planes.map((p) => p.panels), obstacles, walls, tables, roof, lat: d.coords.lat, north } };
}

let last: { key: string; value: Shading } | null = null;
export function shadingOf(layout: SavedLayout | null, d: StudioDesign): Shading {
  const plan = shadingPlan(layout, d);
  if (plan.state !== "ready") return plan;
  if (last?.key !== plan.input.key) last = { key: plan.input.key, value: { state: "ok", planes: planesOf(plan.input) } };
  return last.value;
}
