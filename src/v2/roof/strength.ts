// How hard each support and module on a roof is worked: demand over capacity, support by support. The pressures per
// wind zone and the capacities are the engine's; the share of roof each support carries comes from the rail layout.
// The strength map, Beban struktur, the sheets and the fix search all read this, so their numbers cannot differ.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { frameOf, mountingFor, mountingInputs, pointOn, railLayout, railRuns, toPlan, zoneAt, type Zone } from "../mounting";
import { zoneInputs } from "../roofZones.data";
import { moduleKg } from "../sheets";
import { DEFAULT_MEMBER, G, type MemberInputs } from "../structure";
import { surveyOf } from "../survey";
import { purlinPitch } from "./facts";
import { roofSlope } from "../../pv/roofPlanes";
import type { ModuleId } from "../steps";
import { onRoof } from "../../pv/slope";
import type { TurnedBox } from "../../pv/turned";
import { ballastOf, ballastPlan } from "./ballast";
import { roofKind } from "../mountingSite";
import { roofBlocks } from "./blocks";
import { deadLoad } from "./deadLoad";
import { structuralView } from "./view";
import { coefGaps, roofWind } from "./wind";

export type CheckKind = "uplift" | "shear" | "ballast" | "dead" | "down" | "purlin";
export const CHECK_LABEL: Record<CheckKind, string> = { uplift: "Hisap angin per klem", shear: "Geser per klem", ballast: "Pemberat", dead: "Beban mati atap", down: "Beban mati + angin tekan", purlin: "Gording" };
export const ZONE_NAME: Record<Zone, string> = { interior: "tengah", edge: "tepi", corner: "sudut" };
/**
 * The load combinations a clamp capacity can be given against: factor on wind, on the dead load that holds, on the dead
 * load that pushes downhill, and on the sideways earthquake load (no wind acts with it).
 */
export const COMBO = { izin: { wind: 0.6, hold: 0.6, slide: 1, quake: 0.7, name: "0,6D + 0,6W", quakeName: "D + 0,7E" }, reduksi: { wind: 1, hold: 0.9, slide: 1.2, quake: 1, name: "0,9D + 1,0W", quakeName: "1,2D + 1,0E" } };
/**
 * What each support of a continuous rail carries under an even load, as a length of rail: the three-moment equation,
 * overhangs included. Supports are often unevenly spaced, where the textbook factors alone fall short.
 */
function reactions(at: number[], s0: number, s1: number): number[] {
  const n = at.length;
  if (n < 2) return at.map(() => s1 - s0);
  const L = at.slice(1).map((v, i) => v - at[i]), a = at[0] - s0, b = s1 - at[n - 1], M = new Array<number>(n).fill(0);
  M[0] = (-a * a) / 2; M[n - 1] = (-b * b) / 2;
  // Tridiagonal in the moments over the inner supports, solved in one sweep down and one back.
  const c: number[] = [], e: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    const l = L[i - 1], r = L[i], rhs = -(l ** 3 + r ** 3) / 4 - (i === 1 ? l * M[0] : 0) - (i === n - 2 ? r * M[n - 1] : 0);
    const low = i === 1 ? 0 : l, m = 2 * (l + r) - low * (c[i - 1] ?? 0);
    c[i] = i === n - 2 ? 0 : r / m; e[i] = (rhs - low * (e[i - 1] ?? 0)) / m;
  }
  for (let i = n - 2; i >= 1; i--) M[i] = e[i] - c[i] * M[i + 1];
  return at.map((_, i) => (i ? L[i - 1] / 2 + (M[i - 1] - M[i]) / L[i - 1] : a) + (i < n - 1 ? L[i] / 2 + (M[i + 1] - M[i]) / L[i] : b));
}
/** Times its own share of rail that a support is taken to carry: never under the beam's answer or the handbook factor. */
const continuity = (i: number, supports: number, beam: number) => Math.max(beam, supports === 3 && i === 1 ? 1.25 : supports > 3 && (i === 1 || i === supports - 2) ? 1.13 : 1);
/** A total of blocks per roof says nothing about where they lie; this is what the check takes. */
export const EVENLY = "Pemberat diisi sebagai jumlah per atap, jadi dianggap terbagi rata: sama banyak di tiap bagian atap. Kalau sudut dan tepi diberi lebih, isi jumlah blok per dudukan di Layout.";
export const moduleKey = (seg: string, id: number) => `${seg} ${id}`;

/** A value nobody gave, and the field that takes it. */
export interface Gap { key: string; text: string; to: ModuleId; at?: string; press?: string[] }
const GAP: Record<string, Omit<Gap, "key">> = {
  place: { text: "Lokasi proyek", to: "location" },
  wind: { text: "Kecepatan angin dasar", to: "mounting", at: "Kecepatan angin dasar" },
  height: { text: "Tinggi atap", to: "mounting", at: "Tinggi atap" },
  exposure: { text: "Kategori eksposur", to: "mounting", at: "Kategori eksposur" },
  slope: { text: "Jenis atap (menentukan atapnya datar atau miring)", to: "survey", at: "Jenis atap" },
  purlinPitch: { text: "Jarak antar gording tersimpan dua kali dan berbeda, pilih satu", to: "structure", at: "Jarak antar gording" },
  coef: { text: "Koefisien angin per zona, lebar tepi dan sumbernya", to: "structure", press: ["Isi data"], at: "Sumber koefisien" },
  windSource: { text: "Sumber kecepatan angin", to: "structure", press: ["Isi data"], at: "Sumber kecepatan angin" },
  clamp: { text: "Kapasitas klem dan sumbernya", to: "structure", press: ["Isi data"], at: "Kapasitas hisap klem" },
  spacing: { text: "Jarak dudukan", to: "mounting", at: "Jarak dudukan" },
  rail: { text: "Berat rel", to: "mounting", at: "Berat rel" },
  module: { text: "Berat modul (pilih tipe modul yang punya berat di katalog)", to: "layout", at: "Modul" },
  capacity: { text: "Kapasitas beban atap", to: "survey", at: "Kapasitas beban" },
  friction: { text: "Koefisien gesek, faktor aman dan sumber data ballast", to: "structure", press: ["Isi data"], at: "Koefisien gesek" },
  blockKg: { text: "Berat per blok pemberat", to: "structure", press: ["Isi data"], at: "Berat per blok" },
  blocks: { text: "Jumlah blok pemberat", to: "layout", press: ["Perlengkapan"], at: "Pemberat (atap datar)" },
  kzt: { text: "Faktor topografi Kzt (1,0 untuk tanah datar, pastikan dulu)", to: "structure", press: ["Isi data"], at: "Faktor topografi" },
  coefOrder: { text: "Semua koefisien harus lebih dari nol, hisap sudut >= tepi >= tengah", to: "structure", press: ["Isi data"], at: "Sumber koefisien" },
  edgeSmall: { text: "Lebar zona tepi paling kecil 0,9 m (ASCE 7-16)", to: "structure", press: ["Isi data"], at: "Lebar zona tepi" },
  clampBasis: { text: "Jenis kapasitas klem: izin atau kekuatan tereduksi", to: "structure", press: ["Isi data"], at: "Jenis kapasitas klem" },
  capScope: { text: "Kapasitas atap itu untuk beban mati saja atau termasuk angin", to: "structure", press: ["Isi data"], at: "Isi kapasitas atap" },
  windDown: { text: "Kapasitas atap termasuk angin tekan (angka sekarang untuk beban mati saja)", to: "structure", press: ["Isi data"], at: "Isi kapasitas atap" },
  capSource: { text: "Sumber kapasitas atap", to: "structure", press: ["Isi data"], at: "Sumber kapasitas atap" },
  seismic: { text: "Data gempa (SDS, Rp, Ip dan sumbernya)", to: "structure", press: ["Isi data"], at: "SDS" },
  purlin: { text: "Data gording (jarak, bentang, W, I, batas lentur)", to: "structure", at: "Jarak antar gording" },
};

/** A support under a rail: where it is on the plan, how much roof lies between it and its neighbours, and the share it carries. */
export interface Foot { seg: string; x: number; y: number; zone: Zone; area: number; share: number; uplift: number | null; shear: number | null; blocks: number | null; need: number | null }
export interface Item { check: CheckKind; ratio: number; demand: number; limit: number; unit: string; formula: string; zone?: Zone }
/** One check of one module: not for this kind of roof, or a number and what is still unknown about it. */
export type Check = "na" | { item: Item | null; need: string[] };
/** Every kind of check, each one answered. A new kind does not compile until every module has an answer for it. */
export type Checks = Record<CheckKind, Check>;
/**
 * The one verdict a module can have, made only from a complete list of checks. "ok" has a number for every check
 * that applies and nothing unknown, so a place that prints a pass cannot be handed an unknown.
 */
export type Verdict =
  | { state: "ok"; ratio: number; missing: [] }
  | { state: "over"; ratio: number; missing: string[] }
  | { state: "missing"; ratio: number | null; missing: [string, ...string[]] };
export function verdict(checks: Checks): Verdict {
  const ratios: number[] = [], missing = new Set<string>();
  for (const [kind, c] of Object.entries(checks)) {
    if (c === "na") continue;
    for (const n of c.need) missing.add(n);
    if (c.item) ratios.push(c.item.ratio); else if (!c.need.length) missing.add(kind);
  }
  const ratio = ratios.length ? Math.max(...ratios) : null, open = [...missing];
  if (ratio !== null && ratio > 1) return { state: "over", ratio, missing: open };
  if (ratio === null || open.length) return { state: "missing", ratio, missing: (open.length ? open : ["spacing"]) as [string, ...string[]] };
  return { state: "ok", ratio, missing: [] };
}
const NONE: Checks = { uplift: "na", shear: "na", ballast: "na", dead: "na", down: "na", purlin: "na" };
/** The map of one check alone. A module without a number for it is grey, never a pass. */
export function onlyCheck(s: Strength, check: CheckKind | null): Strength {
  if (!check) return s;
  const modules = s.modules.map((m) => { const c = m.checks[check]; return { ...m, ...verdict({ ...NONE, [check]: c === "na" ? { item: null, need: [] } : c }) } as ModuleStrength; });
  return { ...s, modules, over: modules.filter((m) => m.state === "over").length, missing: modules.filter((m) => m.state === "missing").length };
}
/** The checks a map can be narrowed to: only those that apply to this design. */
export const checksOf = (s: Strength): CheckKind[] => (Object.keys(CHECK_LABEL) as CheckKind[]).filter((k) => s.modules.some((m) => m.checks[k] !== "na"));
/** `id` repeats between roofs; `seg` with it, or the drawn `box`, names one module. */
export type ModuleStrength = Verdict & { id: number; seg: string; box: TurnedBox; zone: Zone; checks: Checks; items: Item[] };
export interface ZoneRow { seg: string; label: string; zone: Zone; modules: number; over: number; missing: number; worst: Partial<Record<CheckKind, Item>> }
export interface Strength {
  modules: ModuleStrength[]; feet: Foot[]; rows: ZoneRow[]; gaps: Gap[];
  /** Design wind speed; `speed` is what the numbers were worked out at. */
  design: number | null; speed: number | null;
  /** Wind speed at which each support first goes past its clamp capacity, lowest first. */
  critical: number[];
  worst: Partial<Record<CheckKind, Item>>; over: number; missing: number;
  /** The hardest worked purlin; null while its data are incomplete or the roof has none. */
  purlin: PurlinResult | null;
  /** What the numbers assume, to be said wherever they are shown. */
  notes: string[];
  /** Rules of the rail layout that are broken: nothing is called passed while this is not empty. */
  rail: string[];
}
export interface PurlinResult { line: number; stress: number; limit: number; sag: number; sagLimit: number; /** Pulled up by suction, not pressed down. */ suction: boolean }

const n0 = (v: number) => num(v), n1 = (v: number) => num(v, 1), n2 = (v: number) => num(v, 2);
// The formula is written out only when someone reads it: a large roof has thousands of items and a few are opened.
const item = (check: CheckKind, demand: number, limit: number, unit: string, formula: () => string, zone?: Zone): Item =>
  ({ check, demand, limit, unit, zone, ratio: limit > 0 ? demand / limit : demand > 0 ? Infinity : 0, get formula() { return formula(); } });
const worse = (a: Item | undefined, b: Item) => (!a || b.ratio > a.ratio ? b : a);
const RANK: Record<Zone, number> = { interior: 0, edge: 1, corner: 2 };

// The panel, the sheets and the server request ask in one go; the design is derived anew for every change.
const seen = new WeakMap<StudioDesign, { layout: SavedLayout | null; result: Strength }>();
/** `speed` tries another wind speed: pressures follow its square, the dead load stays. */
export function strength(d: StudioDesign, layout: SavedLayout | null, speed?: number): Strength {
  if (speed !== undefined) return work(d, layout, speed);
  const had = seen.get(d);
  if (had?.layout === layout) return had.result;
  const result = work(d, layout);
  seen.set(d, { layout, result });
  return result;
}
function work(d: StudioDesign, layout: SavedLayout | null, speed?: number): Strength {
  // Only the structural view of the document is read, the same object the sign-off key is made from.
  const view = structuralView(layout);
  const m = mountingInputs(view), z = zoneInputs(view), load = deadLoad(d, view), kg = moduleKg(view, d).kg;
  const design = m.windMs ?? null, at = speed ?? design, wind = roofWind(view, d, at ?? undefined);
  const segs = d.ground ? [] : (view?.segments ?? []).filter((s) => s.panels?.length);
  const member: MemberInputs = { ...DEFAULT_MEMBER, ...((view?.settings as any)?.member ?? {}) };
  const spanM = member.purlinSpanM, purlinsApply = roofKind(surveyOf(view).roofType) !== "concrete";
  const memberGiven = !!(spanM && member.wCm3 && member.iCm4 && member.limitMpa && member.eMpa && member.deflection);
  const pitch = purlinPitch(view), ownPitch = ((view?.settings as any)?.purlins ?? {}) as Record<string, { pitchMm?: number }>;
  const combo = z.clampBasis ? COMBO[z.clampBasis] : null;
  const plan = ballastOf(view)?.per, fromPlan = !!plan && Object.keys(plan).length > 0, blocks = load.ballasted ? roofBlocks(view, d) : null;
  const friction = z.ballastSource.trim() ? z.friction : null, safety = z.ballastSource.trim() ? z.safety : null;
  const capacity = z.capacitySource.trim() ? load.capacityKnM2 : null;

  // What the whole project has not been told; each check takes the ones it rests on.
  const no = {
    wind: [
      ...(!m.windMs ? ["wind"] : !z.windSource.trim() ? ["windSource"] : []), ...(!m.heightM ? ["height"] : []), ...(!m.exposure ? ["exposure"] : []),
      ...(z.kzt === null || !(z.kzt >= 1) ? ["kzt"] : []), ...coefGaps(z),
    ],
    clamp: [...(z.clampUpliftN === null || z.clampShearN === null || !z.clampSource.trim() ? ["clamp"] : []), ...(combo ? [] : ["clampBasis"])],
    weight: [...(!m.supportSpacingM ? ["spacing"] : []), ...(m.railKgPerM === null ? ["rail"] : []), ...(kg === null ? ["module"] : [])],
    blocks: [...(z.ballastKg ? [] : ["blockKg"])],
    capacity: load.capacityKnM2 === null ? ["capacity"] : capacity === null ? ["capSource"] : [],
  };

  const byId = new Map<string, ModuleStrength>(), feet: Foot[] = [], critical: number[] = [], rows = new Map<string, ZoneRow>(), gaps = new Set<string>(d.coords ? [] : ["place"]), rail: string[] = [];
  let purlin: PurlinResult | null = null, purlinRatio = -1, evenly = false;
  for (const s of segs) {
    const part = load.parts.find((p) => p.id === s.id);
    // Purlins and zones of this roof alone: module ids repeat from roof to roof.
    const ms = mountingFor(view!, s), panels = onRoof(s.panels, s), runs = railRuns(panels), { rails, issues } = railLayout(runs, ms);
    for (const x of issues) if (x.level === "fail") rail.push(`Blok ${part?.label ?? s.name}: ${x.text}`);
    // A pitched roof: part of the weight pushes down the slope, and less of it presses on the roof. An unknown slope is
    // worked as flat, so that only what is over either way is called over, and the module is data kurang.
    const slope = roofSlope(view, s), theta = ((slope ?? 0) * Math.PI) / 180, cos = Math.cos(theta), sin = Math.sin(theta);
    const own = ownPitch[s.id]?.pitchMm, pitchMm = own && own > 0 ? own : pitch.mm, purlinGiven = memberGiven && pitchMm !== null;
    const unsure = [...(slope === null ? ["slope"] : []), ...(!(own && own > 0) && pitch.conflict ? ["purlinPitch"] : [])];
    // Weight of the array itself per m² of module, without ballast, N/m². A part never given counts as nothing, and is said.
    const arrayPa = part && part.areaM2 ? ((part.knownKg - (part.ballast?.kg ?? 0)) * G) / part.areaM2 : 0;
    const blocksShort = part?.ballast && part.ballast.kg === null ? [part.ballast.blocks === null ? "blocks" : "blockKg"] : [];
    const deadShort = [...no.weight.filter((x) => x !== "spacing"), ...blocksShort];
    const average = part ? item("dead", part.knownKnM2, capacity ?? 0, "kN/m²", () => `${n2(part.knownKg)} kg × ${n2(G)} / ${n1(part.areaM2)} m² = ${num(part.knownKnM2, 3)} kN/m²${part.knM2 === null ? " (belum semua berat)" : ""}`) : null;
    const mine = new Map<number, Record<CheckKind, { item: Item | null; need: Set<string> }>>();
    const zoneOfModule = new Map<number, Zone>();
    for (const p of panels) {
      const roof = frameOf(ms, p);
      zoneOfModule.set(p.id, roof ? zoneAt(roof, { x: p.x + p.w / 2, y: p.y + p.h / 2 }) : "interior");
      // A turned block was levelled to lay its rails; its centre is the same point either way.
      mine.set(p.id, Object.fromEntries(Object.keys(CHECK_LABEL).map((k) => [k, { item: null, need: new Set<string>() }])) as never);
    }
    const drawn = new Map(s.panels.map((p) => [p.id, p]));
    const local: Array<{ foot: Foot; holds: number[]; /** Width of roof along the rail this support carries, and across it, mm. */ along: number; across: number; crosses: boolean | null }> = [];
    for (const r of rails) {
      const run = runs[r.run], x = run.along === "x";
      const spots = r.supports ?? [];
      const purlins = r.roof?.purlins, carried = reactions(spots, r.s0, r.s1);
      spots.forEach((v, i) => {
        const from = i ? (spots[i - 1] + v) / 2 : r.s0, to = i < spots.length - 1 ? (v + spots[i + 1]) / 2 : r.s1;
        const holds = (run.panels as unknown as Array<{ id: number; x: number; y: number; w: number; h: number }>).filter((p) => (x ? p.x < to && p.x + p.w > from : p.y < to && p.y + p.h > from)).map((p) => p.id);
        let zone: Zone = r.roof ? zoneAt(r.roof, pointOn(r, v)) : "interior";
        // Conservative: a support takes the worst zone of itself and of the modules it holds.
        for (const id of holds) if (RANK[zoneOfModule.get(id)!] > RANK[zone]) zone = zoneOfModule.get(id)!;
        const q = toPlan(r.roof, pointOn(r, v), r.rot ?? 0), area = ((to - from) * (run.depth / 2)) / 1e6;
        local.push({ foot: { seg: s.id, x: q.x, y: q.y, zone, area, share: area * continuity(i, spots.length, to > from ? carried[i] / (to - from) : 1), uplift: null, shear: null, blocks: null, need: null }, holds, along: to - from, across: run.depth / 2, crosses: purlins ? purlins.axis === run.along : null });
      });
    }
    const bases = load.ballasted && fromPlan ? ballastPlan(view, local.map((l) => l.foot))?.bases : undefined;
    // Without a number per base the blocks of the roof share its whole area, as the engine does.
    const count = blocks?.perSeg[s.id] ?? null, area = panels.reduce((n, p) => n + p.w * p.h, 0) / 1e6;
    // Mass that keeps a base of `a` m² from lifting and from sliding, as the engine: SF × A × (S + µU) / (g (µ − Cs)),
    // with the weight's pull down a slope taken from the friction.
    const mass = (pu: number, ps: number, a: number): number | null => {
      if (friction === null || safety === null) return null;
      const hold = friction * cos - (wind.cs ?? 0) - safety * sin;
      return hold > 0 ? (safety * a * (ps + friction * pu)) / (G * hold) : Infinity;
    };
    const ballastItem = (pu: number, ps: number, a: number, has: number, zone?: Zone): Item | null => {
      const total = mass(pu, ps, a);
      if (total === null) return null;
      const weighs = (arrayPa * a) / G, need = Math.max(0, total - weighs);
      return item("ballast", need, has, "kg", () => `SF ${n2(safety!)} × ${n2(a)} m² × (${n0(ps)} + µ × ${n0(pu)}) Pa / (g × (µ − Cs${theta ? " − SF sin θ, µ cos θ" : ""})) = ${n1(total)} kg, dikurangi berat array ${n1(weighs)} kg: pemberat perlu ${n1(need)} kg, ada ${n1(has)} kg${zone ? ` (zona ${ZONE_NAME[zone]})` : ""}`, zone);
    };
    local.forEach(({ foot, holds, along, across, crosses }, i) => {
      const p = wind.zones?.[foot.zone], { uplift: capUp, shear: capSh } = wind.cap;
      const found: Partial<Record<CheckKind, Item>> = {};
      const tail = `(zona ${ZONE_NAME[foot.zone]}${at !== design ? `, ${n1(at!)} m/s` : ""})`;
      const b = fromPlan ? bases?.[i]?.blocks ?? null : null;
      // Weight on this support's share of roof, ballast blocks of a plan per base included. What bends the rail (wind
      // off the module, weight) goes by the share; what acts in the plane of the roof, by the area.
      const hung = arrayPa * foot.share, flat = arrayPa * foot.area, held = load.ballasted && b !== null && z.ballastKg ? b * z.ballastKg * G : 0;
      const localPa = load.ballasted && !fromPlan ? (part ? part.knownKnM2 * 1000 : 0) : arrayPa + held / foot.area;
      if (p && combo) {
        // Wind and earthquake push from any side, so across the rail too: in the plane of the roof a support of a
        // continuous rail takes its share just as it does of the suction.
        const lift = p.uplift * foot.share, side = p.shear * foot.share, slide = combo.slide * hung * sin;
        const blown = combo.wind * side + slide, shaken = wind.cs === null ? null : combo.quake * wind.cs * hung + slide;
        foot.uplift = Math.max(0, combo.wind * lift - combo.hold * hung * cos);
        foot.shear = Math.max(blown, shaken ?? 0);
        const more = foot.share > foot.area ? ` (rel menerus, ${n2(foot.share / foot.area)} × bagiannya)` : "";
        if (capUp !== null) found.uplift = item("uplift", foot.uplift, capUp, "N", () => `${num(combo.wind, 1)} × ${n0(p.uplift)} Pa × ${n2(foot.share)} m²${more} − ${num(combo.hold, 1)} × berat array ${n0(hung * cos)} N = ${n0(foot.uplift!)} N, kombinasi ${combo.name} ${tail}`, foot.zone);
        if (capSh !== null) found.shear = item("shear", foot.shear, capSh, "N", () => `${shaken !== null && shaken > blown ? `gempa: ${num(combo.quake, 1)} × Cs ${n2(wind.cs!)} × berat array ${n0(hung)} N${sin ? ` + gaya lereng ${n0(slide)} N` : ""} = ${n0(shaken)} N, kombinasi ${combo.quakeName}` : `angin: ${num(combo.wind, 1)} × ${n0(p.shear)} Pa × ${n2(foot.share)} m²${more}${sin ? ` + gaya lereng ${n0(slide)} N` : ""} = ${n0(blown)} N`} ${tail}`, foot.zone);
        // Speed at which this support reaches its clamp: pressure grows with the square of the speed, weight stays.
        if (at && capUp !== null && capSh !== null) {
          // Over under earthquake alone: over at every wind speed.
          const factor = shaken !== null && shaken > capSh ? 0 : Math.min((capUp + combo.hold * hung * cos) / (combo.wind * lift), Math.max(0, capSh - slide) / (combo.wind * side));
          if (Number.isFinite(factor)) critical.push(at * Math.sqrt(factor));
        }
      }
      if (load.ballasted) {
        if (fromPlan) {
          foot.blocks = b;
          if (p && z.ballastKg && b !== null) {
            const it = ballastItem(p.uplift, p.shear, foot.share, b * z.ballastKg, foot.zone);
            if (it) { found.ballast = it; foot.need = it.demand; }
          }
        } else if (count && wind.zones && z.ballastKg) {
          evenly = true;
          // As the engine: the worst zone of the roof on an even share of its area per block.
          const pz = Object.values(wind.zones), it = ballastItem(Math.max(...pz.map((x) => x.uplift)), Math.max(...pz.map((x) => x.shear)), area / count, z.ballastKg);
          if (it) found.ballast = it;
        }
      }
      // The average over the roof, and the share of this one support: ballast is rarely even.
      if (average && capacity !== null) {
        const here = (localPa * cos) / 1000;
        found.dead = fromPlan && load.ballasted && here > average.demand ? item("dead", here, capacity, "kN/m²", () => `di bawah satu dudukan: (berat array${b ? ` + ${b} blok × ${n1(z.ballastKg ?? 0)} kg` : ""}) / ${n2(foot.area)} m² = ${num(here, 3)} kN/m²`, foot.zone) : average;
      }
      const downPa = p ? localPa * cos + 0.6 * p.down : null;
      if (downPa !== null && capacity !== null && z.capacityScope) {
        const down = item("down", downPa / 1000, capacity, "kN/m²", () => `beban mati ${num((localPa * cos) / 1000, 3)} + 0,6 × angin tekan ${num(p!.down / 1000, 3)} = ${num(downPa / 1000, 3)} kN/m²`, foot.zone);
        // A figure for dead load alone still proves a pass when everything together stays under it.
        if (z.capacityScope === "angin" || down.ratio <= 1) found.down = down;
      }
      if (purlinsApply && purlinGiven && downPa !== null) {
        // Width of roof whose load one purlin takes: never less than the purlin spacing, more where the supports skip
        // purlins. Where the rails cross the purlins (or may), a purlin takes what the rail hands down: its share of rail.
        const handed = along * (foot.share / foot.area);
        const loaded = crosses === null ? Math.max(handed, across) : crosses ? handed : across;
        const width = Math.max(pitchMm!, loaded) / 1000, span = spanM! * 1000;
        // Both ways: pressing down, and pulling up in suction net of the weight that stays (0,6D + 0,6W).
        const pulled = Math.max(0, 0.6 * p!.uplift - 0.6 * arrayPa * cos);
        for (const suction of [false, true]) {
          const w = ((suction ? pulled : downPa) / 1000) * width;
          const stress = ((w * spanM! * spanM!) / 8) * 1000 / member.wCm3!, sag = (5 * w * span ** 4) / (384 * member.eMpa * member.iCm4! * 1e4), sagLimit = span / member.deflection;
          const how = `(${suction ? "hisap angin bersih 0,6W − 0,6D" : "beban mati + angin tekan"}, beban ${num(w, 2)} kN/m)`;
          const bend = item("purlin", stress, member.limitMpa!, "MPa", () => `tegangan lentur ${n1(stress)} MPa dari batas ${n0(member.limitMpa!)} MPa ${how}`, foot.zone);
          const sags = item("purlin", sag, sagLimit, "mm", () => `lendutan ${n1(sag)} mm dari batas ${n1(sagLimit)} mm ${how}`, foot.zone);
          found.purlin = worse(found.purlin, worse(bend, sags));
          const ratio = Math.max(bend.ratio, sags.ratio);
          if (ratio > purlinRatio) { purlinRatio = ratio; purlin = { line: w, stress, limit: member.limitMpa!, sag, sagLimit, suction }; }
        }
      }
      feet.push(foot);
      for (const id of holds) {
        const t = mine.get(id);
        if (t) for (const it of Object.values(found)) t[it!.check].item = worse(t[it!.check].item ?? undefined, it!);
      }
    });
    for (const p of panels) {
      const t = mine.get(p.id)!, zone = zoneOfModule.get(p.id)!;
      const rest = (kind: CheckKind, ...why: string[]) => why.forEach((w) => t[kind].need.add(w));
      for (const kind of Object.keys(CHECK_LABEL) as CheckKind[]) rest(kind, ...unsure);
      rest("uplift", ...no.wind, ...no.clamp, ...no.weight);
      rest("shear", ...no.wind, ...no.clamp, ...no.weight, ...(wind.cs === null ? ["seismic"] : []));
      rest("ballast", ...no.wind, ...no.weight, ...no.blocks, ...(friction === null || safety === null ? ["friction"] : []), ...(wind.cs === null ? ["seismic"] : []), ...((fromPlan ? bases?.some((b) => b.blocks === null) : count === null) ? ["blocks"] : []));
      rest("dead", ...no.capacity, ...deadShort);
      rest("down", ...no.wind, ...no.capacity, ...deadShort, ...(z.capacityScope === "" ? ["capScope"] : z.capacityScope === "mati" && !t.down.item ? ["windDown"] : []));
      rest("purlin", ...no.wind, ...deadShort, ...(purlinGiven ? [] : ["purlin"]));
      // A module no rail or support reaches has no number for anything that hangs on one.
      if (!t.uplift.item && !t.uplift.need.size) rest("uplift", "spacing");
      const applies: Record<CheckKind, boolean> = { uplift: true, shear: true, ballast: load.ballasted && !(count === 0 && !fromPlan), dead: true, down: true, purlin: purlinsApply };
      const checks = Object.fromEntries((Object.keys(CHECK_LABEL) as CheckKind[]).map((k) => [k, applies[k] ? { item: t[k].item, need: [...t[k].need] } : "na"])) as Checks;
      const v = verdict(checks), items = Object.values(checks).flatMap((c) => (c !== "na" && c.item ? [c.item] : []));
      v.missing.forEach((g) => gaps.add(g));
      byId.set(moduleKey(s.id, p.id), { ...v, id: p.id, seg: s.id, box: drawn.get(p.id)!, zone, checks, items: items.sort((a, b) => b.ratio - a.ratio) });
      const key = `${s.id} ${zone}`;
      const row = rows.get(key) ?? rows.set(key, { seg: s.id, label: part?.label ?? s.name, zone, modules: 0, over: 0, missing: 0, worst: {} }).get(key)!;
      row.modules++; if (v.state === "over") row.over++; if (v.state === "missing") row.missing++;
      for (const it of items) row.worst[it.check] = worse(row.worst[it.check], it);
    }
  }
  const notes = segs.length ? [
    `Koefisien angin yang diisi harus sudah mencakup bentuk atap, tinggi ${m.heightM ? `${n1(m.heightM)} m` : "bangunan"}${(m.heightM ?? 0) > 18 ? " (di atas 18 m: kurva tinggi ASCE 7-16 berbeda)" : ""}, ada atau tidaknya parapet, dan modul tepi yang terbuka (ASCE 7-16 29.4.3 dan 29.4.4).`,
    ...(wind.cs === null ? ["Data gempa belum diisi: beban gempa tidak bisa diperiksa."] : []),
    ...(evenly ? [EVENLY] : []),
  ] : [];
  const modules = [...byId.values()], worst: Strength["worst"] = {};
  for (const r of rows.values()) for (const it of Object.values(r.worst)) worst[it!.check] = worse(worst[it!.check], it!);
  return {
    modules, feet, rows: [...rows.values()].sort((a, b) => a.label.localeCompare(b.label) || RANK[a.zone] - RANK[b.zone]),
    gaps: [...gaps].map((key) => ({ key, ...GAP[key] })), design, speed: at, critical: critical.sort((a, b) => a - b), worst, purlin, notes, rail,
    over: modules.filter((x) => x.state === "over").length, missing: modules.filter((x) => x.state === "missing").length,
  };
}

export const percent = (ratio: number) => {
  if (!Number.isFinite(ratio)) return "> 999%";
  // Just past the limit must not round down to it.
  return ratio > 1 && Math.round(ratio * 100) <= 100 ? `${num(Math.ceil(ratio * 1000 - 1e-6) / 10, 1)}%` : `${num(ratio * 100)}%`;
};

/** The lines a sheet prints about what is over, one per roof and check, worst zone named. */
export function strengthFails(s: Strength): string[] {
  const out: string[] = [], by = new Map<string, { label: string; worst: Item; modules: number }>();
  for (const r of s.rows) for (const it of Object.values(r.worst)) {
    if (!it || it.ratio <= 1 || (it.check === "dead" && !it.zone)) continue;
    const key = `${r.seg} ${it.check}`, had = by.get(key);
    by.set(key, { label: r.label, worst: had ? worse(had.worst, it) : it, modules: (had?.modules ?? 0) + r.modules });
  }
  for (const { label, worst: w } of by.values()) {
    const at = `Blok ${label}`;
    out.push(w.check === "ballast" ? `${at}: pemberat kurang berat, perlu ${n1(w.demand)} kg, ada ${n1(w.limit)} kg${w.zone ? ` (zona ${ZONE_NAME[w.zone]})` : ""}.`
      : w.check === "down" ? `${at}: beban mati ditambah angin tekan ${num(w.demand, 3)} kN/m² melebihi kapasitas atap ${num(w.limit, 3)} kN/m².`
      : w.check === "purlin" ? `${at}: gording lewat batas, ${w.formula}.`
      : w.check === "dead" ? `${at}: beban mati di bawah satu dudukan ${num(w.demand, 3)} kN/m² melebihi kapasitas atap ${num(w.limit, 3)} kN/m².`
      : `${at}: ${w.check === "uplift" ? "hisap angin" : "gaya geser"} per klem ${n0(w.demand)} N melebihi kapasitas ${n0(w.limit)} N (zona ${ZONE_NAME[w.zone!]}).`);
  }
  return [...out, ...s.rail];
}
