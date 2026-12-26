// Shade that drawn obstacles throw on the modules, per roof direction, as the hourly simulation takes it.
// The roof is taken as flat and only obstacles somebody drew are known; rows shading each other are not.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { surveyOf } from "./survey";
import { buildingShade, parapetsOf, rackTables, rowShade } from "./roof/shade";
import { spin } from "../pv/turned";

interface Rect { x: number; y: number; w: number; h: number }
interface Module extends Rect { rot?: number }
export interface Obstacle extends Rect { /** Above the plane of the modules, in metres. */ heightM: number }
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

/** Other things that shade, such as parapets and the row in front: whether a point is dark with the sun at that bearing on the drawing and that height. */
export type Blocker = (bearing: number, tanElevation: number) => ((x: number, y: number) => boolean) | null;

/** Four points spread over a module. */
function samplesOf(p: Module): Array<[number, number]> {
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => { const d = spin({ x: (i * p.w) / 4, y: (j * p.h) / 4 }, p.rot ?? 0); return [p.x + p.w / 2 + d.x, p.y + p.h / 2 + d.y]; });
}

/** Part of a year's direct sun on a flat surface that obstacles keep from each module, 0 to 1, under a clear sky. */
export function moduleShade(panels: Module[], obstacles: Obstacle[], lat: number, northDeg: number, also?: Blocker): Float64Array {
  const lost = new Float64Array(panels.length), high = obstacles.filter((o) => o.heightM > 0);
  if (!high.length && !also) return lost;
  // Four points per module, modules in order of height on the drawing, so a shadow looks only at the rows it reaches.
  const n = panels.length, order = panels.map((_, i) => i).sort((a, b) => panels[a].y + panels[a].h / 2 - panels[b].y - panels[b].h / 2);
  const X = new Float64Array(4 * n), Y = new Float64Array(4 * n), mid = new Float64Array(n), shaded = new Uint8Array(n);
  let reach = 0;
  order.forEach((p, i) => { mid[i] = panels[p].y + panels[p].h / 2; samplesOf(panels[p]).forEach(([x, y], k) => { X[4 * i + k] = x; Y[4 * i + k] = y; reach = Math.max(reach, Math.abs(y - mid[i])); }); });
  let all = 0;
  for (const day of DAYS) for (let h = 0; h < 24; h++) {
    const s = sunAt(lat, day, h + 0.5);
    if (s.cosZenith <= 0.05) continue;
    // Direct sun through clear air (Meinel 1976), on a level surface.
    const light = 0.7 ** (1 / s.cosZenith) ** 0.678 * s.cosZenith, tan = s.cosZenith / Math.sqrt(1 - Math.min(0.999999, s.cosZenith ** 2)), a = (s.azimuth + northDeg) * RAD;
    all += light;
    for (const o of high) {
      const len = (o.heightM * 1000) / tan, dx = len * Math.sin(a), dy = -len * Math.cos(a);
      // Only modules within the shadow's own box can be touched by it.
      const x0 = Math.min(o.x, o.x - dx), x1 = Math.max(o.x + o.w, o.x + o.w - dx), y0 = Math.min(o.y, o.y - dy), y1 = Math.max(o.y + o.h, o.y + o.h - dy);
      let lo = 0;
      for (let hi = n; lo < hi;) { const m = (lo + hi) >> 1; if (mid[m] < y0 - reach) lo = m + 1; else hi = m; }
      for (let i = lo; i < n && mid[i] <= y1 + reach; i++) {
        if (shaded[i] === 15) continue;
        for (let k = 0, j = 4 * i; k < 4; k++, j++) if (X[j] >= x0 && X[j] <= x1 && Y[j] >= y0 && Y[j] <= y1 && hits(X[j], Y[j], dx, dy, o)) shaded[i] |= 1 << k;
      }
    }
    const more = also?.(a, tan);
    if (more) for (let j = 0; j < 4 * n; j++) if (!(shaded[j >> 2] & (1 << (j & 3))) && more(X[j], Y[j])) shaded[j >> 2] |= 1 << (j & 3);
    for (let i = 0; i < n; i++) if (shaded[i]) { lost[order[i]] += light * (BITS[shaded[i]] / 4); shaded[i] = 0; }
  }
  return lost.map((v) => v / all);
}

export function planeShade(panels: Module[], obstacles: Obstacle[], lat: number, northDeg: number, also?: Blocker): PlaneShade {
  // A share of many modules does not need every module.
  const step = Math.max(1, panels.length / SAMPLE), points: Array<[number, number]> = [];
  for (let i = 0; i < panels.length; i += step) {
    const p = panels[Math.floor(i)];
    points.push(...samplesOf(p));
  }
  const high = obstacles.filter((o) => o.heightM > 0);
  const hidden = (azimuth: number, tanElevation: number): number => {
    const a = (azimuth + northDeg) * RAD;
    const rays = high.map((o) => { const len = (o.heightM * 1000) / tanElevation; return { o, dx: len * Math.sin(a), dy: -len * Math.cos(a) }; });
    let n = 0;
    const more = also?.(a, tanElevation);
    for (const [x, y] of points) if (rays.some((r) => hits(x, y, r.dx, r.dy, r.o)) || more?.(x, y)) n++;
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
  return { missing, obstacles: missing.length ? [] : drawn.map((o) => ({ x: +o.x, y: +o.y, w: +o.w, h: +o.h, heightM: Math.max(0, o.heightM - (isTree(o.label) ? roofM ?? 0 : 0)) })) };
}

let last: { key: string; value: Shading } | null = null;

export function shadingOf(layout: SavedLayout | null, d: StudioDesign): Shading {
  const drawn: any[] = Array.isArray(layout?.obstacles) ? (layout!.obstacles as any[]) : [];
  // The hourly simulator only knows the tilt and bearing of a plane, so rows in front of rows are worked out here too.
  const walls = parapetsOf(layout), tables = rackTables(layout, d.ground), rows = rowShade(tables) !== undefined;
  if ((!drawn.length && !walls.length && !rows) || !d.coords || !d.planes.length) return { state: "none" };
  const { missing, obstacles } = shadeSources(layout, d.ground);
  if (missing.length) return { state: "need", missing };
  const north = Number((layout?.site as any)?.rotationDeg) || 0;
  // Every save makes a new document; the answer only changes with what goes into it.
  let sig = 0;
  for (const p of d.planes) for (const m of p.panels) sig = (sig * 31 + m.x * 7 + m.y * 13 + m.w + m.h + (m.rot ?? 0)) % 2147483647;
  const key = JSON.stringify([obstacles, walls, rows && tables, north, d.coords.lat, d.planes.map((p) => p.panels.length), sig]);
  if (last?.key !== key) last = { key, value: { state: "ok", planes: d.planes.map((p) => planeShade(p.panels, obstacles, d.coords!.lat, north, buildingShade(walls, tables))) } };
  return last.value;
}
