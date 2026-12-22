// Shade that drawn obstacles throw on the modules, per roof direction, as the hourly simulation takes it.
// The roof is taken as flat and only obstacles somebody drew are known; rows shading each other are not.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { surveyOf } from "./survey";

interface Rect { x: number; y: number; w: number; h: number }
export interface Obstacle extends Rect { /** Above the plane of the modules, in metres. */ heightM: number }
export interface PlaneShade { /** Part of the modules without direct sun, by month and hour of solar time. */ beam: number[][]; /** Part of the sky the obstacles hide. */ diffuse: number }
export type Shading = { state: "none" } | { state: "need"; missing: string[] } | { state: "ok"; planes: PlaneShade[] };

const RAD = Math.PI / 180;
/** The average day of each month (Klein 1977). */
const DAYS = [17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344];
const SAMPLE = 800;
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

export function planeShade(panels: Rect[], obstacles: Obstacle[], lat: number, northDeg: number): PlaneShade {
  // A share of many modules does not need every module.
  const step = Math.max(1, panels.length / SAMPLE), points: Array<[number, number]> = [];
  for (let i = 0; i < panels.length; i += step) {
    const p = panels[Math.floor(i)];
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) points.push([p.x + p.w * a, p.y + p.h * b]);
  }
  const high = obstacles.filter((o) => o.heightM > 0);
  const hidden = (azimuth: number, tanElevation: number): number => {
    const a = (azimuth + northDeg) * RAD;
    const rays = high.map((o) => { const len = (o.heightM * 1000) / tanElevation; return { o, dx: len * Math.sin(a), dy: -len * Math.cos(a) }; });
    let n = 0;
    for (const [x, y] of points) if (rays.some((r) => hits(x, y, r.dx, r.dy, r.o))) n++;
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

let last: { key: string; value: Shading } | null = null;

export function shadingOf(layout: SavedLayout | null, d: StudioDesign): Shading {
  const drawn: any[] = Array.isArray(layout?.obstacles) ? (layout!.obstacles as any[]) : [];
  if (!drawn.length || !d.coords || !d.planes.length) return { state: "none" };
  const roofM = d.ground ? 0 : surveyOf(layout).heightM;
  const missing = drawn.filter((o) => typeof o.heightM !== "number" || !Number.isFinite(o.heightM)).map((o) => String(o.label || "Penghalang"));
  // A tree stands on the ground, so what reaches above the modules depends on the height of the roof.
  if (roofM === undefined && drawn.some((o) => isTree(o.label))) missing.push("Tinggi atap di Survey");
  if (missing.length) return { state: "need", missing };
  const north = Number((layout?.site as any)?.rotationDeg) || 0;
  const obstacles: Obstacle[] = drawn.map((o) => ({ x: +o.x, y: +o.y, w: +o.w, h: +o.h, heightM: Math.max(0, o.heightM - (isTree(o.label) ? roofM ?? 0 : 0)) }));
  // Every save makes a new document; the answer only changes with what goes into it.
  let sig = 0;
  for (const p of d.planes) for (const m of p.panels) sig = (sig * 31 + m.x * 7 + m.y * 13 + m.w + m.h) % 2147483647;
  const key = JSON.stringify([obstacles, north, d.coords.lat, d.planes.map((p) => p.panels.length), sig]);
  if (last?.key !== key) last = { key, value: { state: "ok", planes: d.planes.map((p) => planeShade(p.panels, obstacles, d.coords!.lat, north)) } };
  return last.value;
}
