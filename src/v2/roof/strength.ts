// How hard each support and module on a roof is worked: demand over capacity, support by support. The pressures per
// wind zone and the capacities are the engine's; the share of roof each support carries comes from the rail layout.
// The strength map, Beban struktur, the sheets and the fix search all read this, so their numbers cannot differ.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { takeoffOf } from "../ground";
import { mountingInputs, pointOn, railLayout, railRuns, toPlan, velocityPressure, zoneAt, type Zone } from "../mounting";
import { zoneInputs } from "../roofZones.data";
import { moduleKg } from "../sheets";
import { DEFAULT_MEMBER, G, roofLoads, type MemberInputs } from "../structure";
import { surveyOf } from "../survey";
import type { ModuleId } from "../steps";
import { onRoof } from "../../pv/slope";
import { ballastOf, ballastPlan } from "./ballast";
import { roofBlocks } from "./blocks";
import { deadLoad } from "./deadLoad";
import { roofWind } from "./wind";

export type CheckKind = "uplift" | "shear" | "ballast" | "dead" | "purlin";
export const CHECK_LABEL: Record<CheckKind, string> = { uplift: "Hisap angin per klem", shear: "Geser per klem", ballast: "Pemberat", dead: "Beban mati atap", purlin: "Gording (beban mati)" };
export const ZONE_NAME: Record<Zone, string> = { interior: "tengah", edge: "tepi", corner: "sudut" };

/** A value nobody gave, and the field that takes it. */
export interface Gap { key: string; text: string; to: ModuleId; at?: string; press?: string[] }
const GAP: Record<string, Omit<Gap, "key">> = {
  place: { text: "Lokasi proyek", to: "location" },
  wind: { text: "Kecepatan angin dasar", to: "mounting", at: "Kecepatan angin dasar" },
  height: { text: "Tinggi atap", to: "mounting", at: "Tinggi atap" },
  exposure: { text: "Kategori eksposur", to: "mounting", at: "Kategori eksposur" },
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
};

/** A support under a rail: where it is on the plan and how much roof it holds down. */
export interface Foot { seg: string; x: number; y: number; zone: Zone; area: number; uplift: number | null; shear: number | null; blocks: number | null; need: number | null }
export interface Item { check: CheckKind; ratio: number; demand: number; limit: number; unit: string; formula: string; zone?: Zone }
/**
 * The one verdict a module can have. "ok" carries a ratio and nothing missing by construction, so a place that
 * prints a pass cannot be handed an unknown.
 */
export type Verdict =
  | { state: "ok"; ratio: number; missing: [] }
  | { state: "over"; ratio: number; missing: string[] }
  | { state: "missing"; ratio: number | null; missing: [string, ...string[]] };
export function verdict(ratios: number[], missing: string[]): Verdict {
  const ratio = ratios.length ? Math.max(...ratios) : null;
  if (ratio !== null && ratio > 1) return { state: "over", ratio, missing };
  if (ratio === null || missing.length) return { state: "missing", ratio, missing: (missing.length ? missing : ["spacing"]) as [string, ...string[]] };
  return { state: "ok", ratio, missing: [] };
}
/** The map of one check alone. A module without a number for it is grey, never a pass. */
export function onlyCheck(s: Strength, check: CheckKind | null): Strength {
  if (!check) return s;
  const modules = s.modules.map((m) => { const it = m.items.find((x) => x.check === check); return { ...m, ...verdict(it ? [it.ratio] : [], it ? [] : [check]) } as ModuleStrength; });
  return { ...s, modules, over: modules.filter((m) => m.state === "over").length, missing: modules.filter((m) => m.state === "missing").length };
}
/** The checks a map can be narrowed to: ballast and purlin only where the design has them. */
export const checksOf = (s: Strength): CheckKind[] => (Object.keys(CHECK_LABEL) as CheckKind[]).filter((k) => (k !== "ballast" && k !== "purlin") || s.modules.some((m) => m.items.some((x) => x.check === k)));
export type ModuleStrength = Verdict & { id: number; seg: string; zone: Zone; items: Item[] };
export interface ZoneRow { seg: string; label: string; zone: Zone; modules: number; over: number; missing: number; worst: Partial<Record<CheckKind, Item>> }
export interface Strength {
  modules: ModuleStrength[]; feet: Foot[]; rows: ZoneRow[]; gaps: Gap[];
  /** Design wind speed; `speed` is what the numbers were worked out at. */
  design: number | null; speed: number | null;
  /** Wind speed at which each support first goes past its clamp capacity, lowest first. */
  critical: number[];
  worst: Partial<Record<CheckKind, Item>>; over: number; missing: number;
}

const n0 = (v: number) => num(v), n1 = (v: number) => num(v, 1), n2 = (v: number) => num(v, 2);
const item = (check: CheckKind, demand: number, limit: number, unit: string, formula: string, zone?: Zone): Item =>
  ({ check, demand, limit, unit, formula, zone, ratio: limit > 0 ? demand / limit : demand > 0 ? Infinity : 0 });
const worse = (a: Item | undefined, b: Item) => (!a || b.ratio > a.ratio ? b : a);
const RANK: Record<Zone, number> = { interior: 0, edge: 1, corner: 2 };

/** `speed` tries another wind speed: pressures follow its square, the dead load stays. */
export function strength(d: StudioDesign, layout: SavedLayout | null, speed?: number): Strength {
  const m = mountingInputs(layout), z = zoneInputs(layout), load = deadLoad(d, layout), kg = moduleKg(layout, d).kg;
  const design = m.windMs ?? null, at = speed ?? design, wind = roofWind(layout, d, at ?? undefined);
  const segs = d.ground ? [] : (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length);
  const gaps = new Set<string>();
  if (!d.coords) gaps.add("place");
  if (!m.windMs) gaps.add("wind"); else if (!z.windSource.trim()) gaps.add("windSource");
  if (!m.heightM) gaps.add("height");
  if (!m.exposure) gaps.add("exposure");
  if (!z.edgeM || !z.coefSource.trim() || (["interior", "edge", "corner"] as const).some((n) => [z.coef[n]?.uplift, z.coef[n]?.down, z.coef[n]?.shear].some((v) => typeof v !== "number"))) gaps.add("coef");
  if (z.clampUpliftN === null || z.clampShearN === null || !z.clampSource.trim()) gaps.add("clamp");
  if (!m.supportSpacingM) gaps.add("spacing");
  if (m.railKgPerM === null) gaps.add("rail");
  if (kg === null) gaps.add("module");
  if (load.capacityKnM2 === null) gaps.add("capacity");

  const plan = ballastOf(layout)?.per, fromPlan = !!plan && Object.keys(plan).length > 0, blocks = load.ballasted ? roofBlocks(layout, d) : null;
  const friction = z.ballastSource.trim() ? z.friction : null, safety = z.ballastSource.trim() ? z.safety : null;
  if (load.ballasted) {
    if (friction === null || safety === null) gaps.add("friction");
    if (!z.ballastKg) gaps.add("blockKg");
  }

  // The gording check of Beban struktur, the same call; it is left out, not missing, while its data are not entered.
  const purlin = purlinItem(d, layout);
  const byId = new Map<number, ModuleStrength>(), feet: Foot[] = [], critical: number[] = [], rows = new Map<string, ZoneRow>();
  for (const s of segs) {
    const part = load.parts.find((p) => p.id === s.id);
    const panels = onRoof(s.panels, s), runs = railRuns(panels), { rails } = railLayout(runs, m);
    const dead = part && load.capacityKnM2 !== null && (part.knM2 !== null || part.over)
      ? item("dead", part.knownKnM2, load.capacityKnM2, "kN/m²", `${n2(part.knownKg)} kg × ${n2(G)} / ${n1(part.areaM2)} m² = ${num(part.knownKnM2, 3)} kN/m²${part.knM2 === null ? " (belum semua berat)" : ""}`) : null;
    const mine = new Map<number, { up?: Item; sh?: Item; bal?: Item; short: Set<string> }>();
    const zoneOfModule = new Map<number, Zone>();
    for (const p of panels) {
      const roof = m.roofs?.get(p.id);
      zoneOfModule.set(p.id, roof ? zoneAt(roof, { x: p.x + p.w / 2, y: p.y + p.h / 2 }) : "interior");
      // A turned block was levelled to lay its rails; its centre is the same point either way.
      mine.set(p.id, { short: new Set() });
    }
    const local: Array<{ foot: Foot; holds: number[] }> = [];
    for (const r of rails) {
      const run = runs[r.run], x = run.along === "x";
      const spots = r.supports ?? [];
      if (!spots.length) { for (const p of run.panels as unknown as Array<{ id: number }>) mine.get(p.id)?.short.add("spacing"); continue; }
      spots.forEach((v, i) => {
        const from = i ? (spots[i - 1] + v) / 2 : r.s0, to = i < spots.length - 1 ? (v + spots[i + 1]) / 2 : r.s1;
        const holds = (run.panels as unknown as Array<{ id: number; x: number; y: number; w: number; h: number }>).filter((p) => (x ? p.x < to && p.x + p.w > from : p.y < to && p.y + p.h > from)).map((p) => p.id);
        let zone: Zone = r.roof ? zoneAt(r.roof, pointOn(r, v)) : "interior";
        // Conservative: a support takes the worst zone of itself and of the modules it holds.
        for (const id of holds) if (RANK[zoneOfModule.get(id)!] > RANK[zone]) zone = zoneOfModule.get(id)!;
        const q = toPlan(r.roof, pointOn(r, v), r.rot ?? 0), area = ((to - from) * (run.depth / 2)) / 1e6;
        local.push({ foot: { seg: s.id, x: q.x, y: q.y, zone, area, uplift: null, shear: null, blocks: null, need: null }, holds });
      });
    }
    const bases = load.ballasted && fromPlan ? ballastPlan(layout, local.map((l) => l.foot))?.bases : undefined;
    // Without a number per base the blocks of the roof share its whole area, as the engine does.
    const count = blocks?.perSeg[s.id] ?? null, area = panels.reduce((n, p) => n + p.w * p.h, 0) / 1e6;
    if (load.ballasted && (fromPlan ? bases?.some((b) => b.blocks === null) : count === null)) gaps.add("blocks");
    const need = (pu: number, ps: number, a: number): number | null => {
      if (friction === null || safety === null) return null;
      const cs = wind.cs ?? 0;
      return friction <= cs ? Infinity : Math.max((pu * a * safety) / G, (ps * a * safety) / (G * (friction - cs)));
    };
    local.forEach(({ foot, holds }, i) => {
      const p = wind.zones?.[foot.zone], { uplift: capUp, shear: capSh } = wind.cap;
      let up: Item | undefined, sh: Item | undefined, bal: Item | undefined;
      const short: string[] = [];
      if (p) {
        const pu = p.uplift, ps = p.shear;
        foot.uplift = pu * foot.area; foot.shear = ps * foot.area;
        const tail = `(zona ${ZONE_NAME[foot.zone]}${at !== design ? `, ${n1(at!)} m/s` : ""})`;
        if (capUp !== null) up = item("uplift", foot.uplift, capUp, "N", `${n0(pu)} Pa × ${n2(foot.area)} m² = ${n0(foot.uplift)} N ${tail}`, foot.zone); else short.push("clamp");
        if (capSh !== null) sh = item("shear", foot.shear, capSh, "N", `${n0(ps)} Pa × ${n2(foot.area)} m² = ${n0(foot.shear)} N ${tail}`, foot.zone); else short.push("clamp");
        // Speed at which this support reaches its clamp: pressure grows with the square of the speed.
        const ratio = Math.max(up?.ratio ?? 0, sh?.ratio ?? 0);
        if (ratio > 0 && at) critical.push(at / Math.sqrt(ratio));
      } else short.push("coef");
      if (load.ballasted) {
        if (fromPlan) {
          const b = bases?.[i]?.blocks ?? null, req = p ? need(p.uplift, p.shear, foot.area) : null;
          foot.blocks = b; foot.need = req;
          if (b !== null && z.ballastKg && req !== null) bal = item("ballast", req, b * z.ballastKg, "kg", `perlu ${n1(req)} kg per alas, ada ${n0(b)} blok × ${n1(z.ballastKg)} kg (zona ${ZONE_NAME[foot.zone]})`, foot.zone);
          else short.push(b === null ? "blocks" : !z.ballastKg ? "blockKg" : "friction");
        } else if (count !== 0) {
          const pz = wind.zones ? Object.values(wind.zones) : [];
          // As the engine: the worst zone of the roof on an even share of its area per block.
          const req = pz.length && count ? need(Math.max(...pz.map((x) => x.uplift)), Math.max(...pz.map((x) => x.shear)), area / count) : null;
          if (req !== null && z.ballastKg) bal = item("ballast", req, z.ballastKg, "kg", `perlu ${n1(req)} kg per blok (tekanan terberat × ${n2(area / count!)} m² per blok), ada ${n1(z.ballastKg)} kg`);
          else short.push(count === null ? "blocks" : !z.ballastKg ? "blockKg" : "friction");
        }
      }
      feet.push(foot);
      for (const id of holds) {
        const t = mine.get(id);
        if (!t) continue;
        if (up) t.up = worse(t.up, up);
        if (sh) t.sh = worse(t.sh, sh);
        if (bal) t.bal = worse(t.bal, bal);
        for (const w of short) t.short.add(w);
      }
    });
    for (const p of panels) {
      const t = mine.get(p.id)!, zone = zoneOfModule.get(p.id)!;
      if (!t.up && !t.sh && !t.short.size) t.short.add("spacing");
      if (!dead) t.short.add(load.capacityKnM2 === null ? "capacity" : part?.ballast && part.ballast.kg === null ? "blocks" : kg === null ? "module" : "rail");
      const items = [t.up, t.sh, t.bal, dead, purlin].filter((x): x is Item => !!x);
      // A required input that is absent never gives a pass.
      const v = verdict(items.map((x) => x.ratio), [...new Set([...t.short, ...[...gaps].filter((g) => g !== "place")])]);
      byId.set(p.id, { ...v, id: p.id, seg: s.id, zone, items: items.sort((a, b) => b.ratio - a.ratio) });
      const key = `${s.id} ${zone}`;
      const row = rows.get(key) ?? rows.set(key, { seg: s.id, label: part?.label ?? s.name, zone, modules: 0, over: 0, missing: 0, worst: {} }).get(key)!;
      row.modules++; if (v.state === "over") row.over++; if (v.state === "missing") row.missing++;
      for (const it of items) row.worst[it.check] = worse(row.worst[it.check], it);
    }
  }
  const modules = [...byId.values()], worst: Strength["worst"] = {};
  for (const r of rows.values()) for (const it of Object.values(r.worst)) worst[it!.check] = worse(worst[it!.check], it!);
  return {
    modules, feet, rows: [...rows.values()].sort((a, b) => a.label.localeCompare(b.label) || RANK[a.zone] - RANK[b.zone]),
    gaps: [...gaps].map((key) => ({ key, ...GAP[key] })), design, speed: at, critical: critical.sort((a, b) => a - b), worst,
    over: modules.filter((x) => x.state === "over").length, missing: modules.filter((x) => x.state === "missing").length,
  };
}

function purlinItem(d: StudioDesign, layout: SavedLayout | null): Item | null {
  const m = mountingInputs(layout), member: MemberInputs = { ...DEFAULT_MEMBER, ...((layout?.settings as any)?.member ?? {}) };
  if (d.ground || !d.modules || member.purlinSpacingM === null || member.purlinSpanM === null) return null;
  const load = deadLoad(d, layout), complete = load.parts.every((p) => p.totalKg !== null);
  const r = roofLoads({ modules: d.modules, moduleKg: moduleKg(layout, d).kg, areaM2: d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / 1e6, takeoff: takeoffOf(d.ground, d.roofPanels, m), mounting: m, q: velocityPressure(m)?.q ?? null, member, purlinDead: complete && load.parts.length ? Math.max(...load.parts.map((p) => p.knM2!)) : null });
  const bend = r.stressMpa !== null && member.limitMpa ? item("purlin", r.stressMpa, member.limitMpa, "MPa", `tegangan lentur ${n1(r.stressMpa)} MPa dari batas ${n0(member.limitMpa)} MPa`) : null;
  const sag = r.deflectionMm !== null && r.deflectionLimitMm ? item("purlin", r.deflectionMm, r.deflectionLimitMm, "mm", `lendutan ${n1(r.deflectionMm)} mm dari batas ${n1(r.deflectionLimitMm)} mm`) : null;
  return bend && sag ? worse(bend, sag) : bend ?? sag;
}

export const percent = (ratio: number) => (Number.isFinite(ratio) ? `${num(ratio * 100)}%` : "> 999%");

/** The lines a sheet prints about what is over, one per roof and check, worst zone named. */
export function strengthFails(s: Strength): string[] {
  const out: string[] = [], by = new Map<string, { label: string; worst: Item; modules: number }>();
  for (const r of s.rows) for (const it of Object.values(r.worst)) {
    if (!it || it.ratio <= 1 || it.check === "dead" || it.check === "purlin") continue;
    const key = `${r.seg} ${it.check}`, had = by.get(key);
    by.set(key, { label: r.label, worst: had ? worse(had.worst, it) : it, modules: (had?.modules ?? 0) + r.modules });
  }
  for (const { label, worst: w } of by.values()) {
    const at = `Blok ${label}`;
    out.push(w.check === "ballast" ? `${at}: pemberat kurang berat, perlu ${n1(w.demand)} kg, ada ${n1(w.limit)} kg${w.zone ? ` (zona ${ZONE_NAME[w.zone]})` : ""}.`
      : `${at}: ${w.check === "uplift" ? "hisap angin" : "gaya geser"} per klem ${n0(w.demand)} N melebihi kapasitas ${n0(w.limit)} N (zona ${ZONE_NAME[w.zone!]}).`);
  }
  return out;
}
