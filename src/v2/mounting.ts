import type { SavedLayout } from "../engine/layoutStore";

/** What a person has to supply; anything left empty holds back only the lines that need it. */
export interface MountingInputs {
  railStockM: number;
  wastePct: number;
  supportSpacingM: number | null;
  railKgPerM: number | null;
  windMs: number | null;
  heightM: number | null;
  exposure: "B" | "C" | "D" | null;
  /** Ground systems only. */
  legs: 1 | 2 | null;
  postSpanM: number | null;
  clearanceM: number | null;
  foundation: "pile" | "ram" | "strip" | "anchor" | null;
}
export const DEFAULT_MOUNTING: MountingInputs = { railStockM: 4.2, wastePct: 5, supportSpacingM: null, railKgPerM: null, windMs: null, heightM: null, exposure: null, legs: null, postSpanM: null, clearanceM: null, foundation: null };

export function mountingInputs(layout: SavedLayout | null): MountingInputs {
  return { ...DEFAULT_MOUNTING, ...((layout?.settings as any)?.mounting ?? {}) };
}

export interface Box { x: number; y: number; w: number; h: number }
/** Modules clamped to the same pair of rails. */
export interface Run { along: "x" | "y"; from: number; to: number; at: number; depth: number; panels: Box[] }

/** Modules further apart than this do not share a mid clamp; it is a walkway, an obstacle or another array. */
const MAX_CLAMP_GAP_MM = 60;
const RAILS = 2;

/** Rails cross the long side of the module, unless `fixed` gives their direction. */
export function railRuns(panels: Box[], fixed?: "x" | "y"): Run[] {
  const lines = new Map<string, Box[]>();
  for (const p of panels) {
    const along = fixed ?? (p.w <= p.h ? "x" : "y");
    const key = `${along}${Math.round(along === "x" ? p.y : p.x)}:${Math.round(along === "x" ? p.h : p.w)}`;
    const line = lines.get(key);
    if (line) line.push(p); else lines.set(key, [p]);
  }
  const runs: Run[] = [];
  for (const [key, line] of lines) {
    const along = key[0] as "x" | "y";
    const start = (p: Box) => (along === "x" ? p.x : p.y), end = (p: Box) => (along === "x" ? p.x + p.w : p.y + p.h);
    line.sort((a, b) => start(a) - start(b));
    let run: Run | null = null;
    for (const p of line) {
      if (run && start(p) - run.to <= MAX_CLAMP_GAP_MM) { run.panels.push(p); run.to = end(p); continue; }
      run = { along, from: start(p), to: end(p), at: along === "x" ? p.y : p.x, depth: along === "x" ? p.h : p.w, panels: [p] };
      runs.push(run);
    }
  }
  return runs;
}

export interface Takeoff { modules: number; runs: number; rails: number; railM: number; bars: number; splices: number; midClamps: number; endClamps: number; supports: number | null }

export function takeoff(runs: Run[], i: MountingInputs): Takeoff {
  let railM = 0, splices = 0, mid = 0, supports = 0, modules = 0;
  for (const r of runs) {
    const m = (r.to - r.from) / 1000;
    modules += r.panels.length;
    railM += RAILS * m;
    // The epsilon keeps a rail of exactly n bars from asking for one more.
    splices += RAILS * (Math.ceil(m / i.railStockM - 1e-9) - 1);
    mid += RAILS * (r.panels.length - 1);
    if (i.supportSpacingM) supports += RAILS * (Math.ceil(m / i.supportSpacingM - 1e-9) + 1);
  }
  return {
    modules, runs: runs.length, rails: RAILS * runs.length, railM, splices, midClamps: mid, endClamps: 2 * RAILS * runs.length,
    bars: Math.ceil((railM * (1 + i.wastePct / 100)) / i.railStockM - 1e-9), supports: i.supportSpacingM ? supports : null,
  };
}

const TERRAIN = { B: { alpha: 7, zg: 365.76 }, C: { alpha: 9.5, zg: 274.32 }, D: { alpha: 11.5, zg: 213.36 } };
/** Velocity pressure in kN/m², SNI 1727:2020 26.10: q = 0,613 Kz Kzt Kd Ke V² with Kd 0,85, flat terrain and sea level. */
export function velocityPressure(i: MountingInputs): { q: number; kz: number } | null {
  if (!i.windMs || !i.heightM || !i.exposure) return null;
  const { alpha, zg } = TERRAIN[i.exposure];
  const kz = 2.01 * (Math.max(4.57, i.heightM) / zg) ** (2 / alpha);
  return { q: (0.613 * kz * 0.85 * i.windMs ** 2) / 1000, kz };
}
