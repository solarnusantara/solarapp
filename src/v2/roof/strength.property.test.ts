// Random clamped and ballasted rectangular roofs, judged twice: by strength() and by a plain implementation of the
// formulas written here, which shares no code with it.
import { describe, expect, it } from "vitest";
import { AUTHENTIC_PV_MODULES } from "../../pvDatabase";
import { deriveDesign } from "../design";
import { strength } from "./strength";
import { roof } from "./strength.fixture";

const G = 9.80665, W = 1134, H = 2382, GAP = 20;
const KG = AUTHENTIC_PV_MODULES.find((m) => m.weightKg)!.weightKg!;
const ZONES = ["interior", "edge", "corner"] as const;
type Zone = (typeof ZONES)[number];
let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const between = (a: number, b: number) => a + rand() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const worst = (a: Zone, b: Zone) => (ZONES.indexOf(b) > ZONES.indexOf(a) ? b : a);

function sample(ballasted: boolean) {
  const cols = 1 + Math.floor(rand() * 10), rows = 1 + Math.floor(rand() * 4), mx = between(100, 2500), my = between(100, 2500);
  const width = mx + cols * W + (cols - 1) * GAP + between(100, 2500), height = my + rows * H + (rows - 1) * GAP + between(100, 2500);
  const lift = between(0.2, 0.8), coef = Object.fromEntries(ZONES.map((z, i) => [z, { uplift: lift * (i + 1), down: between(0.1, 0.9), shear: between(0.05, 0.4) }]));
  // Purlins are a matter of the clamped roofs; a slab has no slope of its own.
  const type = ballasted ? "Dak beton" : pick(["Dak beton", "Genteng", "Metal, bentang lebar"]);
  const v = {
    type, tilt: type === "Dak beton" ? between(0, 15) : between(0, 40), wind: between(25, 50), h: between(3, 30), exposure: pick(["B", "C", "D"] as const), spacing: between(0.6, 2),
    edgeM: between(0.9, 2.5), coef, sds: between(0.05, 1.5), rp: between(1.5, 6), ip: pick([1, 1.5]), basis: pick(["izin", "reduksi"] as const),
    up: between(300, 4000), side: between(80, 1200), capacity: between(0.15, 1.5), railKg: between(0.8, 2.5),
    mu: between(0.4, 0.8), sf: between(1, 2), blockKg: between(10, 40), per: { interior: 1 + Math.floor(rand() * 20), edge: 1 + Math.floor(rand() * 30), corner: 1 + Math.floor(rand() * 40) },
    cols, rows, mx, my, width, height,
  };
  // Half the ballasted roofs are built strong, so that passes occur too.
  if (ballasted && rand() < 0.5) Object.assign(v, { wind: 25, sds: 0.05, capacity: 500, up: 9000, side: 4000, mu: 0.8, sf: 1, blockKg: 40, per: { interior: 60, edge: 80, corner: 120 } });
  const l = roof({
    survey: { capacityKnM2: v.capacity, roofType: v.type },
    mounting: { railKgPerM: v.railKg, supportSpacingM: v.spacing, windMs: v.wind, heightM: v.h, exposure: v.exposure },
    roofZones: { edgeM: v.edgeM, coef: v.coef, coefSource: "uji", windSource: "uji", capacitySource: "uji", clampUpliftN: v.up, clampShearN: v.side, clampSource: "uji", clampBasis: v.basis, capacityScope: "angin", kzt: 1, sds: v.sds, rp: v.rp, ip: v.ip, seismicSource: "uji",
      ...(ballasted && { ballastKg: v.blockKg, friction: v.mu, safety: v.sf, ballastSource: "uji" }) },
    ...(ballasted && { ballast: { per: v.per } }),
  });
  l.segments[0].tilt = v.tilt;
  l.segments[0].polygon = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  l.segments[0].panels = Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: mx + (i % cols) * (W + GAP), y: my + Math.floor(i / cols) * (H + GAP), w: W, h: H }));
  return { l, v };
}

/** Reactions of an evenly loaded continuous rail without overhangs, by plain elimination of the three-moment equations. */
function beam(at: number[]): number[] {
  const n = at.length, L = at.slice(1).map((v, i) => v - at[i]);
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  A[0][0] = 1; A[n - 1][n - 1] = 1;
  for (let i = 1; i < n - 1; i++) { A[i][i - 1] = L[i - 1]; A[i][i] = 2 * (L[i - 1] + L[i]); A[i][i + 1] = L[i]; A[i][n] = -(L[i - 1] ** 3 + L[i] ** 3) / 4; }
  for (let c = 0; c < n; c++) for (let r = 0; r < n; r++) if (r !== c && A[r][c]) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  const M = A.map((row, i) => row[n] / row[i]);
  return at.map((_, i) => (i ? L[i - 1] / 2 + (M[i - 1] - M[i]) / L[i - 1] : 0) + (i < n - 1 ? L[i] / 2 + (M[i + 1] - M[i]) / L[i] : 0));
}

/** The ratios of every module, check by check, from the formulas alone. */
function plain(v: ReturnType<typeof sample>["v"], ballasted: boolean) {
  const zone = (x: number, y: number): Zone => ZONES[Math.min(2, [x, v.width - x, y, v.height - y].filter((d) => d <= v.edgeM * 1000).length)];
  const terrain = { B: [7, 365.76], C: [9.5, 274.32], D: [11.5, 213.36] }[v.exposure];
  const q = 0.613 * 0.85 * v.wind * v.wind * 2.01 * (Math.max(4.6, v.h) / terrain[1]) ** (2 / terrain[0]);
  const theta = v.type === "Dak beton" || v.tilt <= 0.5 ? 0 : (v.tilt * Math.PI) / 180, cos = Math.cos(theta), sin = Math.sin(theta);
  const cs = Math.min(1.6 * v.sds * v.ip, Math.max(0.3 * v.sds * v.ip, (1.2 * v.sds * v.ip) / v.rp));
  // With edge zones the supports step one spacing at a time from the start of the rail; the last span is what is left.
  const length = v.cols * W + (v.cols - 1) * GAP, at = [0];
  while (length - at[at.length - 1] > 1e-3) at.push(length - at[at.length - 1] - v.spacing * 1000 > 1e-3 ? at[at.length - 1] + v.spacing * 1000 : length);
  const n = at.length - 1, held = beam(at);
  const moduleM2 = (W * H) / 1e6, arrayM2 = v.cols * v.rows * moduleM2;
  const arrayKg = v.cols * v.rows * KG + (v.railKg * 2 * v.rows * length) / 1000, arrayPa = (arrayKg * G) / arrayM2;
  const supports = Array.from({ length: v.rows }, (_, row) => [0.25, 0.75].flatMap((down) => at.map((p, i) => {
    const x = v.mx + p, y = v.my + row * (H + GAP) + down * H;
    const from = v.mx + (i ? (at[i - 1] + p) / 2 : 0), to = v.mx + (i < n ? (p + at[i + 1]) / 2 : length);
    const holds = Array.from({ length: v.cols }, (_, c) => c).filter((c) => v.mx + c * (W + GAP) < to - 1e-6 && v.mx + c * (W + GAP) + W > from + 1e-6).map((c) => row * v.cols + c);
    const factor = Math.max(held[i] / (to - from), n === 2 && i === 1 ? 1.25 : n > 2 && (i === 1 || i === n - 1) ? 1.13 : 1), area = ((to - from) * (H / 2)) / 1e6;
    let z = zone(x, y);
    for (const id of holds) z = worst(z, zone(v.mx + (id % v.cols) * (W + GAP) + W / 2, v.my + row * (H + GAP) + H / 2));
    return { holds, z, here: zone(x, y), area, share: area * factor, along: to - from };
  }))).flat();
  const ballastKg = ballasted ? supports.reduce((s, f) => s + v.per[f.here] * v.blockKg, 0) : 0;
  const average = ((arrayKg + ballastKg) * G) / arrayM2 / 1000;
  const out = Array.from({ length: v.cols * v.rows }, () => ({} as Record<string, number>));
  for (const f of supports) {
    const c = v.coef[f.z], pu = q * c.uplift, ps = q * c.shear, down = q * c.down;
    const wind = v.basis === "izin" ? 0.6 : 1, hold = v.basis === "izin" ? 0.6 : 0.9, slide = v.basis === "izin" ? 1 : 1.2, quake = v.basis === "izin" ? 0.7 : 1;
    const got: Record<string, number> = {};
    got.uplift = Math.max(0, wind * pu * f.share - hold * arrayPa * f.share * cos) / v.up;
    got.shear = (Math.max(wind * ps, quake * cs * arrayPa) + slide * arrayPa * sin) * f.share / v.side;
    let localPa = arrayPa;
    if (ballasted) {
      const has = v.per[f.here] * v.blockKg, holds = v.mu * cos - cs - v.sf * sin;
      const need = holds > 0 ? Math.max(0, (v.sf * f.share * (ps + v.mu * pu)) / (G * holds) - (arrayPa * f.share) / G) : Infinity;
      got.ballast = need / has;
      localPa += (has * G) / f.area;
    }
    got.dead = Math.max(average, ballasted ? (localPa * cos) / 1000 : 0) / v.capacity;
    const downKpa = (localPa * cos + 0.6 * down) / 1000;
    got.down = downKpa / v.capacity;
    if (v.type !== "Dak beton") {
      const width = Math.max(1200, (f.along * f.share) / f.area, H / 2) / 1000, suction = Math.max(0, 0.6 * pu - 0.6 * arrayPa * cos) / 1000;
      got.purlin = Math.max(...[downKpa, suction].map((kpa) => Math.max(((kpa * width * 36) / 8) * 1000 / 70 / 160, (5 * kpa * width * 6000 ** 4) / (384 * 200000 * 900e4) / 25)));
    }
    for (const id of f.holds) for (const [k, r] of Object.entries(got)) out[id][k] = Math.max(out[id][k] ?? 0, r);
  }
  return out;
}

describe("strength against the formulas", () => {
  for (const ballasted of [false, true]) it(`${ballasted ? "ballasted" : "clamped"} random roofs`, () => {
    let over = 0, ok = 0;
    for (let n = 0; n < 120; n++) {
      const { l, v } = sample(ballasted), got = strength(deriveDesign(l, null), l), want = plain(v, ballasted);
      expect(got.gaps).toEqual([]);
      expect(got.modules).toHaveLength(want.length);
      for (const m of got.modules) {
        const w = want[m.id - 1], mine = Object.fromEntries(m.items.map((x) => [x.check, x.ratio]));
        const state = Object.values(w).some((r) => r > 1) ? "over" : "ok";
        state === "over" ? over++ : ok++;
        expect(Object.keys(mine).sort(), `roof ${n}`).toEqual(Object.keys(w).sort());
        for (const k of Object.keys(w)) {
          if (Number.isFinite(w[k])) expect(mine[k] / Math.max(1e-9, w[k]), `roof ${n} module ${m.id} ${k}: ${mine[k]} against ${w[k]}`).toBeCloseTo(w[k] ? 1 : 0, 6);
          else expect(mine[k]).toBe(Infinity);
        }
        expect(m.state, `roof ${n}`).toBe(state);
      }
    }
    // Both answers have to occur, or the comparison proves little.
    expect(over).toBeGreaterThan(100);
    expect(ok).toBeGreaterThan(100);
  });
});
