import { levelled, spin, type TurnedBox } from "../pv/turned";
import { purlinPitch } from "./roof/facts";

import { letter } from "./drawings";
import { buildingOf } from "./roof/building";
import { onRoof, planScale } from "../pv/slope";
import { sideOf, uphill } from "../pv/service";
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
  /** Rail axis from the short side of the module. null: a quarter of the long side. */
  railOffsetMm?: number | null;
  /** Supports of the second rail of a row sit between those of the first. */
  stagger?: boolean;
  /** The maker's rules, from the site page. */
  endOverhangMm?: number | null; cantileverPct?: number | null; maxRailM?: number | null; breakGapMm?: number | null; spliceClearMm?: number | null;
  clampMinMm?: number | null; clampMaxMm?: number | null;
  /** A rail end may be lengthened by up to this to sit on a purlin; set by the fix offered on the screen. */
  reachMm?: number | null;
  /** The roof each module lies on (purlins and wind zones), by roof and module id: ids alone repeat in older drawings. */
  roofs?: Map<string, RoofFrame>;
}
export const DEFAULT_MOUNTING: MountingInputs = { railStockM: 4.2, wastePct: 5, supportSpacingM: null, railKgPerM: null, windMs: null, heightM: null, exposure: null, legs: null, postSpanM: null, clearanceM: null, foundation: null };

export type Zone = "interior" | "edge" | "corner";
type P = { x: number; y: number };
/** One segment in its real size, rows level. */
export interface RoofFrame {
  segment: string; rot: number;
  /** Letter of the roof in the drawings. */
  label: string;
  /** Plan = o + f × (real - o), in the level frame. */
  o: P; f: P;
  /** Uphill, one of the four axes of the level frame. */
  up: P;
  /** Roof edge as seen from above, level frame. Empty without one. */
  plan: P[];
  /** Purlins are the lines `axis` = one of `at`, in real millimetres. */
  purlins: { axis: "x" | "y"; at: number[] } | null;
  zones: { edgeMm: number; spacingM: Record<Zone, number | null> } | null;
}
const pos = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const nonNeg = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

export function mountingInputs(layout: SavedLayout | null): MountingInputs {
  const set = (layout?.settings ?? {}) as any, site = set.siteData ?? {}, m: MountingInputs = { ...DEFAULT_MOUNTING, ...(set.mounting ?? {}) };
  for (const [k, read] of [["endOverhangMm", nonNeg], ["cantileverPct", pos], ["maxRailM", pos], ["breakGapMm", nonNeg], ["spliceClearMm", pos], ["clampMinMm", nonNeg], ["clampMaxMm", pos]] as const) {
    const v = read(site[k]);
    if (v !== null) m[k] = v;
  }
  if (set.system !== "Ground-mounted" && !m.heightM) m.heightM = buildingOf(layout).eaveM ?? null;
  if (set.system !== "Ground-mounted") { const roofs = roofFrames(layout); if (roofs.size) m.roofs = roofs; }
  return m;
}

/** The same inputs with the purlins and zones of one roof only: module ids repeat from roof to roof. */
export const mountingFor = (layout: SavedLayout, seg: unknown): MountingInputs => mountingInputs({ ...layout, segments: [seg] } as SavedLayout);

/** Real (level frame) to the drawing as seen from above. */
export const toPlan = (r: RoofFrame | undefined, q: P, rot = r?.rot ?? 0): P => spin(r ? { x: r.o.x + r.f.x * (q.x - r.o.x), y: r.o.y + r.f.y * (q.y - r.o.y) } : q, rot);
export const toReal = (r: RoofFrame, q: P): P => ({ x: r.o.x + (q.x - r.o.x) / r.f.x, y: r.o.y + (q.y - r.o.y) / r.f.y });

/** Purlins as they are seen from above, cut to the roof edge. */
export function purlinLines(r: RoofFrame): Array<[P, P]> {
  if (!r.purlins) return [];
  const { axis, at } = r.purlins, other = axis === "x" ? "y" : "x", real = r.plan.map((q) => toReal(r, q)), out: Array<[P, P]> = [];
  for (const v of at) {
    // The half-open test counts a corner once; the nudge keeps a purlin on the very edge.
    const lo = Math.min(...real.map((q) => q[axis])), hi = Math.max(...real.map((q) => q[axis])), c = Math.min(Math.max(v, lo + 0.01), hi - 0.01), hit: number[] = [];
    real.forEach((a, i) => { const b = real[(i + 1) % real.length]; if ((a[axis] <= c) !== (b[axis] <= c)) hit.push(a[other] + ((c - a[axis]) / (b[axis] - a[axis])) * (b[other] - a[other])); });
    hit.sort((a, b) => a - b);
    const end = (w: number) => toPlan(r, axis === "x" ? { x: v, y: w } : { x: w, y: v });
    for (let i = 0; i + 1 < hit.length; i += 2) out.push([end(hit[i]), end(hit[i + 1])]);
  }
  return out;
}

/** Purlins and zones per module; only segments that have something of either to say, or a slope to draw on. */
export function roofFrames(layout: SavedLayout | null): Map<string, RoofFrame> {
  const out = new Map<string, RoofFrame>(), ids = new Map<number, string>(), twice = new Set<number>(), set = (layout?.settings ?? {}) as any, site = set.siteData ?? {}, zones = set.roofZones ?? {};
  const north = Number((layout?.site as any)?.rotationDeg) || 0;
  const edge = pos(zones.edgeM);
  let count = 0;
  for (const s of layout?.segments ?? []) {
    if (s.visible === false || !s.panels?.length) continue;
    // Purlins may differ from roof to roof; what a roof does not say for itself comes from the site data.
    const own = (set.purlins?.[s.id] ?? {}) as { dir?: string; pitchMm?: number; firstMm?: number };
    const dir = (own.dir || site.purlinDir) as string | undefined, pitch = pos(own.pitchMm) ?? purlinPitch(layout).mm, first = nonNeg(own.firstMm) ?? nonNeg(site.purlinFirstMm);
    const head = s.panels[0], rot = Number(head.rot) || 0, f = planScale(s), o = spin({ x: head.x, y: head.y }, -rot);
    const up = sideOf(Number(s.tilt) > 0.5 && Number.isFinite(Number(s.azimuth)) ? uphill(Number(s.azimuth), north) : -90, Number(s.tilt) > 0.5 ? rot : 0);
    const plan = (s.polygon?.length ?? 0) > 2 ? s.polygon.map((q) => spin(q, -rot)) : [];
    const frame: RoofFrame = { segment: s.id, label: letter(count++), rot, o, f, up, plan, purlins: null, zones: edge === null ? null : { edgeMm: edge * 1000, spacingM: { interior: null, edge: pos(zones.edgeSpacingM), corner: pos(zones.cornerSpacingM) } } };
    if (plan.length && dir && pitch !== null && first !== null) {
      // "Across" purlins run across the slope, so they differ in the uphill direction; the others differ from left to right.
      const step = dir.startsWith("Searah") ? { x: -up.y, y: up.x } : up, axis = step.x ? "x" : "y", sign = step.x || step.y;
      const real = plan.map((q) => toReal(frame, q)[axis]), lo = Math.min(...real), hi = Math.max(...real), from = sign > 0 ? lo : hi, at: number[] = [];
      for (let d = first; d <= hi - lo + 0.5 && at.length < 2000; d += pitch) at.push(from + sign * d);
      frame.purlins = { axis, at: at.sort((a, b) => a - b) };
    }
    for (const p of s.panels) {
      out.set(`${s.id} ${p.id}`, frame);
      if (ids.has(p.id) && ids.get(p.id) !== s.id) twice.add(p.id); else ids.set(p.id, s.id);
    }
  }
  // A module that does not say its roof is still found while its id is on one roof only.
  for (const [id, seg] of ids) if (!twice.has(id)) out.set(String(id), out.get(`${seg} ${id}`)!);
  return out;
}

function distance(p: P, a: P, b: P): number {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
/** The engine's rule: within the edge strip of one side is the edge, of two or more is a corner. Measured as seen from above. */
export function zoneOf(planPoint: P, plan: P[], edgeMm: number): Zone {
  let n = 0;
  if (plan.length > 2) for (let i = 0; i < plan.length && n < 2; i++) if (distance(planPoint, plan[i], plan[(i + 1) % plan.length]) <= edgeMm) n++;
  return n === 0 ? "interior" : n === 1 ? "edge" : "corner";
}
/** Same for a point in real millimetres of the level frame. */
export const zoneAt = (r: RoofFrame, q: P): Zone => (r.zones ? zoneOf({ x: r.o.x + r.f.x * (q.x - r.o.x), y: r.o.y + r.f.y * (q.y - r.o.y) }, r.plan, r.zones.edgeMm) : "interior");

export type Box = TurnedBox;
/** Modules clamped to the same pair of rails. Positions are on a canvas turned back by `rot`, so rows are level. */
export interface Run { rot?: number; along: "x" | "y"; from: number; to: number; at: number; depth: number; panels: Box[] }

/** Modules further apart than this do not share a mid clamp; it is a walkway, an obstacle or another array. */
const MAX_CLAMP_GAP_MM = 60;
const RAILS = 2;

/** Rails cross the long side of the module, unless `fixed` gives their direction. */
export function railRuns(panels: Box[], fixed?: "x" | "y"): Run[] {
  const lines = new Map<string, Box[]>();
  for (const drawn of panels) {
    const p = levelled(drawn), along = fixed ?? (p.w <= p.h ? "x" : "y");
    const key = `${along}${Math.round(along === "x" ? p.y : p.x)}:${Math.round(along === "x" ? p.h : p.w)}:${drawn.rot ?? 0}`;
    // Turning leaves a hair of rounding, which may put one row on both sides of a whole millimetre.
    const near = (d: number) => key.replace(/-?\d+/, (v) => String(Number(v) + d));
    const line = lines.get(key) ?? (drawn.rot ? lines.get(near(1)) ?? lines.get(near(-1)) : undefined);
    if (line) line.push(p); else lines.set(key, [p]);
  }
  const runs: Run[] = [];
  for (const [key, line] of lines) {
    const along = key[0] as "x" | "y", rot = Number(key.split(":")[2]) || undefined;
    const start = (p: Box) => (along === "x" ? p.x : p.y), end = (p: Box) => (along === "x" ? p.x + p.w : p.y + p.h);
    line.sort((a, b) => start(a) - start(b));
    let run: Run | null = null;
    for (const p of line) {
      if (run && start(p) - run.to <= MAX_CLAMP_GAP_MM) { run.panels.push(p); run.to = end(p); continue; }
      run = { rot, along, from: start(p), to: end(p), at: along === "x" ? p.y : p.x, depth: along === "x" ? p.h : p.w, panels: [p] };
      runs.push(run);
    }
  }
  return runs;
}

/** The roof of a module: `seg` names it; without it the id must be on one roof only. */
export const frameOf = (i: MountingInputs, p: unknown): RoofFrame | undefined => {
  const { id, seg } = (p ?? {}) as { id?: number; seg?: string };
  return id === undefined ? undefined : i.roofs?.get(seg === undefined ? String(id) : `${seg} ${id}`);
};

export interface Rail {
  along: "x" | "y"; rot?: number; roof?: RoofFrame;
  /** Axis of the rail, across its own direction, and where it starts and ends along it. */
  at: number; s0: number; s1: number;
  /** null until a support spacing is known. */
  supports: number[] | null;
  splices: number[]; mids: number[]; ends: number[];
  /** Which row of modules, and which of its two rails. */
  run: number; no: 0 | 1;
  /** R1 upward from the eave, or from the left edge, as the setting-out sheet of its roof numbers them. */
  name?: string;
}
export interface Issue {
  code: "clamp" | "spacing" | "purlin-off" | "purlin-few" | "cantilever" | "splice" | "break-gap" | "offset"; level: "fail" | "warn"; text: string;
  /** The rails it is about. */
  rails?: Rail[];
  /** What one click can set to mend it. */
  fix?: { reachMm: number; rails: number };
}
export const pointOn = (r: Pick<Rail, "along" | "at">, v: number): P => (r.along === "x" ? { x: v, y: r.at } : { x: r.at, y: v });

const EPS = 1e-6;
/** A rail end missing its purlin by no more than this is offered to be lengthened. */
const NEARLY_MM = 50;

/** Turns the level frame by quarter turns until the eave is at the bottom. */
export const upright = (up: P) => (p: P): P => (up.y < 0 ? p : up.y > 0 ? { x: -p.x, y: -p.y } : up.x > 0 ? { x: p.y, y: -p.x } : { x: -p.y, y: p.x });

/** Rails of each roof in the order they are named: across the rails first, then along. */
function nameRails(rails: Rail[]) {
  const roofs = new Map<string, Array<{ r: Rail; across: number; start: number }>>();
  for (const r of rails) {
    const turn = upright(r.roof?.up ?? { x: 0, y: -1 }), a = turn(pointOn(r, r.s0)), z = turn(pointOn(r, r.s1)), flat = Math.abs(z.x - a.x) > Math.abs(z.y - a.y);
    const item = { r, across: Math.round(flat ? -a.y : a.x), start: Math.min(flat ? a.x : -a.y, flat ? z.x : -z.y) }, key = r.roof?.segment ?? "";
    roofs.get(key)?.push(item) ?? roofs.set(key, [item]);
  }
  for (const list of roofs.values()) list.sort((a, b) => a.across - b.across || a.start - b.start).forEach((x, n) => (x.r.name = `R${n + 1}`));
}
export const railLabel = (r: Rail) => `${r.roof ? `${r.roof.label}-` : ""}${r.name}`;
const listed = (rails: Rail[]) => (rails.length ? ` Rel: ${rails.slice(0, 8).map(railLabel).join(", ")}${rails.length > 8 ? ` dan ${rails.length - 8} lainnya` : ""}.` : "");

export interface Span { gap: number; asked: number; zone: Zone }
/** Each distance between supports of a rail against the tightest spacing asked anywhere under it, millimetres. */
export function spansOf(r: Rail, i: MountingInputs): Span[] {
  const z = r.roof?.zones, at = r.supports ?? [];
  const ask = (v: number): Omit<Span, "gap"> => { const zone = z ? zoneAt(r.roof!, pointOn(r, v)) : "interior"; return { zone, asked: ((z && z.spacingM[zone]) || i.supportSpacingM || 0) * 1000 }; };
  return at.slice(1).map((b, k) => {
    const a = at[k];
    let best = ask(a);
    for (let v = a + 100; z && v < b; v += 100) { const q = ask(v); if (q.asked < best.asked) best = q; }
    if (z) { const q = ask(b - 1); if (q.asked < best.asked) best = q; }
    return { gap: b - a, ...best };
  });
}

/** A rail this far from a purlin line is not on it: the fixing screw would miss. */
const ON_PURLIN_MM = 25;

/**
 * Every rail of these rows with its clamps, splices and supports. Quantities, plan and setting-out sheet all read this,
 * so they cannot differ. Positions are real millimetres on the roof.
 */
export function railLayout(runs: Run[], i: MountingInputs): { rails: Rail[]; breaks: number; issues: Issue[] } {
  const rails: Rail[] = [], found = new Map<Issue["code"], { n: number; worst: number; rails: Set<Rail> }>(), reach = new Map<Rail, number>();
  const flag = (code: Issue["code"], worst = 0, rail?: Rail) => { const f = found.get(code) ?? { n: 0, worst: 0, rails: new Set<Rail>() }; f.n++; f.worst = Math.max(f.worst, worst); if (rail) f.rails.add(rail); found.set(code, f); };
  const over = i.endOverhangMm ?? 0, stock = i.railStockM * 1000;
  let breaks = 0;
  runs.forEach((run, k) => {
    const roof = frameOf(i, run.panels[0]);
    const x = run.along === "x", lo = (p: Box) => (x ? p.x : p.y), hi = (p: Box) => (x ? p.x + p.w : p.y + p.h);
    // Split where the rail would grow past the maker's longest piece, always in the joint between two modules.
    const parts: Box[][] = [[]];
    let start = run.from - over;
    for (const p of run.panels) {
      const now = parts[parts.length - 1];
      if (i.maxRailM && now.length && hi(p) + over - start > i.maxRailM * 1000 + EPS) {
        start = (hi(now[now.length - 1]) + lo(p)) / 2 + (i.breakGapMm ?? 0) / 2;
        parts.push([p]); breaks += RAILS;
        const joint = lo(p) - hi(now[now.length - 1]);
        if (joint < 2 * over + (i.breakGapMm ?? 0) - EPS) flag("break-gap", joint);
      } else now.push(p);
    }
    const across = x ? "y" : "x", long = x ? run.depth >= (run.panels[0].w) : run.depth >= (run.panels[0].h);
    let offset = i.railOffsetMm && i.railOffsetMm < run.depth / 2 ? i.railOffsetMm : run.depth / 4;
    if (i.railOffsetMm && i.railOffsetMm >= run.depth / 2) flag("offset", i.railOffsetMm);
    const offsets = [run.at + offset, run.at + run.depth - offset];
    const purlins = roof?.purlins ?? null, parallel = purlins?.axis === across;
    // A rail that lies along the purlins needs one under it; it may move inside the clamp zone of the module.
    if (parallel) offsets.forEach((at, no) => {
      const from = (p: number) => (no ? run.at + run.depth - p : p - run.at);
      const ok = purlins!.at.filter((p) => (i.clampMinMm != null && i.clampMaxMm != null ? from(p) >= i.clampMinMm - EPS && from(p) <= i.clampMaxMm + EPS : Math.abs(p - at) <= ON_PURLIN_MM));
      if (ok.length) offsets[no] = ok.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
      else flag("purlin-off", purlins!.at.reduce((a, p) => Math.min(a, Math.abs(p - at)), Infinity));
    });
    if (long && i.clampMinMm != null && i.clampMaxMm != null) offsets.forEach((at, no) => {
      const d = no ? run.at + run.depth - at : at - run.at;
      if (d < i.clampMinMm! - EPS || d > i.clampMaxMm! + EPS) flag("clamp", d);
    });
    offsets.forEach((at, n) => {
      const no = n as 0 | 1;
      parts.forEach((mods, j) => {
        const joint = (a: Box, b: Box) => (hi(a) + lo(b)) / 2, gap = (i.breakGapMm ?? 0) / 2;
        const s0 = j ? joint(parts[j - 1][parts[j - 1].length - 1], mods[0]) + gap : run.from - over;
        const s1 = j < parts.length - 1 ? joint(mods[mods.length - 1], parts[j + 1][0]) - gap : run.to + over;
        const rail: Rail = { along: run.along, rot: run.rot, roof, at, s0, s1, supports: null, splices: [], mids: mods.slice(1).map((p, m) => joint(mods[m], p)), ends: [lo(mods[0]), hi(mods[mods.length - 1])], run: k, no };
        if (purlins && !parallel) {
          // A purlin just past an end is reached when the fix allows it, and counted for the offer when not.
          for (const [end, out] of [["s0", -1], ["s1", 1]] as const) {
            const past = purlins.at.map((p) => (p - rail[end]) * out).filter((d) => d > EPS && d <= NEARLY_MM);
            if (!past.length) continue;
            const need = Math.min(...past);
            if (i.reachMm && need <= i.reachMm + EPS) rail[end] += out * need; else reach.set(rail, Math.max(reach.get(rail) ?? 0, need));
          }
        }
        if (i.supportSpacingM) rail.supports = supportsOf(rail, i, parallel ? null : purlins, (code, v) => flag(code, v, rail));
        let from = rail.s0;
        while (rail.s1 - from > stock + EPS) {
          let cut = from + stock;
          const clear = i.spliceClearMm;
          if (clear) {
            // Cut the bar shorter until the joint is clear of every support.
            for (let hit; (hit = rail.supports?.find((s) => Math.abs(s - cut) < clear - EPS)) !== undefined && hit - clear > from + EPS; ) cut = hit - clear;
            if (rail.supports?.some((s) => Math.abs(s - cut) < clear - EPS)) { flag("splice"); cut = from + stock; }
          }
          rail.splices.push(cut); from = cut;
        }
        rails.push(rail);
      });
    });
  });
  nameRails(rails);
  for (const rail of rails) for (const s of spansOf(rail, i)) if (s.asked && s.gap > s.asked + 1) flag("spacing", s.gap - s.asked, rail);
  const mm = (v: number) => Math.round(v).toLocaleString("id-ID");
  const say: Record<Issue["code"], [Issue["level"], (n: number, worst: number) => string]> = {
    clamp: ["fail", (n, w) => `${n} rel menjepit modul di ${mm(w)} mm dari ujung, di luar zona clamp manual modul (${mm(i.clampMinMm ?? 0)} sampai ${mm(i.clampMaxMm ?? 0)} mm). Geser rel di Struktur.`],
    spacing: ["fail", (_, w) => `Jarak dudukan yang diminta tidak terpenuhi: ada bentang yang lebih panjang sampai ${mm(w)} mm, karena gording terlalu jarang. Tambah gording, pakai rel yang diizinkan berbentang itu, atau tanya ahli struktur.`],
    "purlin-off": ["fail", (n, w) => `${n} rel sejajar gording tidak jatuh di atas gording${Number.isFinite(w) ? ` (meleset sampai ${mm(w)} mm)` : ""}. Geser rel, atau pakai rel melintang gording.`],
    "purlin-few": ["fail", (n) => `${n} rel hanya punya kurang dari 2 gording di bawahnya.`],
    cantilever: ["fail", (n, w) => `${n} ujung rel menggantung sampai ${mm(w)} mm, lebih dari batas kantilever.`],
    splice: ["warn", (n) => `${n} sambungan rel tidak bisa dijauhkan dari dudukan.`],
    "break-gap": ["warn", (n, w) => `${n} sambungan muai jatuh di celah modul ${mm(w)} mm, kurang lebar untuk dua end clamp. Lebarkan celah di situ.`],
    offset: ["warn", (_, w) => `Jarak rel ${mm(w)} mm melewati tengah modul, jadi dipakai seperempat sisi.`],
  };
  const issues = [...found].map(([code, f]): Issue => {
    const own = [...f.rails], short = code === "cantilever" ? own.filter((r) => reach.has(r)) : [];
    return { code, level: say[code][0], text: say[code][1](code === "spacing" ? f.rails.size : f.n, f.worst) + listed(own), ...(own.length && { rails: own }), ...(short.length && { fix: { reachMm: Math.ceil(Math.max(...short.map((r) => reach.get(r)!)) - EPS), rails: short.length } }) };
  });
  return { rails, breaks, issues };
}

function supportsOf(r: Rail, i: MountingInputs, purlins: RoofFrame["purlins"], flag: (c: Issue["code"], v?: number) => void): number[] {
  const zones = r.roof?.zones;
  const spacing = (v: number) => (((zones && zones.spacingM[zoneAt(r.roof!, pointOn(r, v))]) || i.supportSpacingM!) as number) * 1000;
  // The tightest spacing anywhere under the next span decides it.
  const step = (from: number) => {
    let s = spacing(from);
    if (zones) for (let d = 100; d < s + 100; d += 100) s = Math.min(s, spacing(Math.min(r.s1, from + Math.min(d, s))));
    return s;
  };
  const reach = (s: number) => (i.cantileverPct ? (i.cantileverPct / 100) * s : null);
  const L = r.s1 - r.s0;
  if (purlins) {
    const on = purlins.at.filter((p) => p >= r.s0 - EPS && p <= r.s1 + EPS);
    if (on.length < 2) flag("purlin-few");
    if (!on.length) return [];
    const out: number[] = [];
    // The second rail starts one purlin later, when the overhang still allows it.
    let k = i.stagger && r.no === 1 && on.length > 2 && (reach(spacing(on[1])) === null || on[1] - r.s0 <= reach(spacing(on[1]))! + EPS) ? 1 : 0;
    out.push(on[k]);
    while (k < on.length - 1) {
      const s = step(on[k]);
      let next = k + 1;
      while (next + 1 < on.length && on[next + 1] - on[k] <= step(on[k]) + EPS) next++;
      out.push(on[(k = next)]);
    }
    for (const [hang, at] of [[out[0] - r.s0, out[0]], [r.s1 - out[out.length - 1], out[out.length - 1]]]) {
      const max = reach(spacing(at));
      if (max !== null && hang > max + EPS) flag("cantilever", hang);
    }
    return out;
  }
  const hang = (at: number) => { const c = reach(spacing(at)); return c === null ? 0 : Math.min(c, L / 4); };
  const a = r.s0 + hang(r.s0), b = r.s1 - hang(r.s1), shift = i.stagger && r.no === 1;
  const out = [a];
  if (zones) {
    for (let v = a, first = true; b - v > EPS; first = false) { v += step(v) * (shift && first ? 0.5 : 1); if (v > b - EPS) v = b; out.push(v); }
    return out;
  }
  const n = Math.ceil((b - a) / spacing(a) - 1e-9), h = (b - a) / Math.max(1, n);
  if (shift) { for (let k = 0; k < n; k++) out.push(a + h * (k + 0.5)); out.push(b); } else for (let k = 1; k <= n; k++) out.push(a + h * k);
  return out;
}

/** The longest distance between supports anywhere, millimetres. */
export const longestSpan = (t: Pick<Takeoff, "spans">): number => Math.max(t.spans.interior.drawn, t.spans.edge.drawn, t.spans.corner.drawn);

export interface Takeoff {
  modules: number; runs: number; rails: number; railM: number; bars: number; splices: number; midClamps: number; endClamps: number; supports: number | null;
  /** Expansion breaks, over all rails: each adds a rail end pair and a bonding jumper. */
  breaks: number; issues: Issue[];
  /** Longest distance between supports as drawn and the tightest one asked, per zone, millimetres. */
  spans: Record<Zone, { drawn: number; asked: number }>;
  /** Clamps and supports by wind zone, once the edge width is known. */
  zones: Record<Zone, { clamps: number; supports: number; modules: number }> | null;
}

export function takeoff(runs: Run[], i: MountingInputs): Takeoff {
  const { rails, breaks, issues } = railLayout(runs, i);
  let railM = 0, splices = 0, mid = 0, end = 0, supports = 0, modules = 0, zoned = false;
  const zones = { interior: { clamps: 0, supports: 0, modules: 0 }, edge: { clamps: 0, supports: 0, modules: 0 }, corner: { clamps: 0, supports: 0, modules: 0 } };
  const spans = { interior: { drawn: 0, asked: 0 }, edge: { drawn: 0, asked: 0 }, corner: { drawn: 0, asked: 0 } };
  for (const r of runs) modules += r.panels.length;
  for (const r of rails) {
    for (const s of spansOf(r, i)) { const z = spans[s.zone]; z.drawn = Math.max(z.drawn, s.gap); z.asked = z.asked ? Math.min(z.asked, s.asked) : s.asked; }
    railM += (r.s1 - r.s0) / 1000;
    splices += r.splices.length; mid += r.mids.length; end += r.ends.length; supports += r.supports?.length ?? 0;
    if (!r.roof?.zones) continue;
    zoned = true;
    for (const v of [...r.mids, ...r.ends]) zones[zoneAt(r.roof, pointOn(r, v))].clamps++;
    for (const v of r.supports ?? []) zones[zoneAt(r.roof, pointOn(r, v))].supports++;
  }
  if (zoned) for (const r of runs) for (const p of r.panels) { const roof = frameOf(i, p); if (roof?.zones) zones[zoneAt(roof, { x: p.x + p.w / 2, y: p.y + p.h / 2 })].modules++; }
  return {
    modules, runs: runs.length, rails: RAILS * runs.length, railM, splices, midClamps: mid, endClamps: end, breaks, issues, spans, zones: zoned ? zones : null,
    // The epsilon keeps a rail of exactly n bars from asking for one more.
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
