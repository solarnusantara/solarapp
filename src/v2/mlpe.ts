// Module level electronics. With optimisers the string inverter stays, but its string voltage is no longer the sum
// of the modules, so those checks are replaced. With microinverters there is no DC string at all.
// Every limit is typed from the datasheet; a check without its figures says so and never passes.
import { BREAKERS_A, IEC_AC_CABLES, acFactors, type ElectricalDesignConfig, type ElectricalSolution, type IecCableOption } from "../electricalEngine";
import { cablePath, type Route } from "../pv/cableRoute";
import { num } from "./format";
import { MICRO, OPT, MICRO_GROUP, OPT_GROUP } from "./mlpeSite";
import type { InverterRow, ServiceCable } from "./electrical";
import type { Gap, SiteData, SiteKey } from "./siteData";

export * from "./mlpeSite";
export type Verdict = ElectricalSolution["validations"][number];

const missingOf = (site: SiteData, group: typeof OPT_GROUP, skip: string[] = []): Gap[] => group.fields.filter((f) => !skip.includes(f.key) && (site[f.key as SiteKey] === undefined || site[f.key as SiteKey] === "")).map((f) => ({ key: f.key as SiteKey, text: `${f.label}, dari ${group.from}` }));
/** A check that needs figures: names the missing ones, otherwise passes or fails. */
function judge(id: string, title: string, need: Array<[unknown, string]>, from: string, bad: () => string[], good: () => string): Verdict {
  const gone = need.filter(([v]) => v === undefined || v === null).map(([, t]) => t);
  if (gone.length) return { id, status: "warn", label: `${title} belum bisa diperiksa`, detail: `Isi ${gone.join(", ")}, dari ${from}.` };
  const wrong = bad();
  return wrong.length ? { id, status: "fail", label: `${title} tidak lolos`, detail: `${wrong.join(". ")}.` } : { id, status: "pass", label: title, detail: good() };
}

export interface Optimised { model: string | null; per: number | null; units: number | null; iOut: number | null; vString: number | null; checks: Verdict[]; missing: Gap[] }
/** Modules a string of optimisers may hold, from the datasheet; null until the three figures are typed. */
export const optLengths = (site: SiteData): { min: number; max: number } | null => (site.optPer && site.optMin && site.optMax ? { min: (site.optMin - 1) * site.optPer + 1, max: site.optMax * site.optPer } : null);
/** Modules of one roof plane can be divided when some length takes all of them, the last string being long enough too. */
export function divides(count: number, l: { min: number; max: number }): boolean {
  for (let n = l.min; n <= Math.min(l.max, count); n++) if (count % n === 0 || count % n >= l.min) return true;
  return false;
}
/** For every roof plane that cannot: what is left over, and the nearest counts that would work. */
function undivided(s: ElectricalSolution, l: { min: number; max: number }): string[] {
  return s.stringGroups.flatMap((g) => (g.sides ?? []).flatMap((count, side) => {
    if (!count || divides(count, l)) return [];
    let down = count - 1, up = count + 1;
    while (down > 0 && !divides(down, l)) down--;
    while (!divides(up, l) && up < count + 2 * l.max) up++;
    return [`${g.inverterLabel}${g.sides!.filter(Boolean).length > 1 ? `, bidang atap ${side + 1}` : ""}: ${num(count)} modul tidak bisa dibagi menjadi string ${num(l.min)} sampai ${num(l.max)} modul. Yang bisa: ${down > 0 ? `${num(down)} atau ` : ""}${num(up)} modul`];
  }));
}

export function optimised(s: ElectricalSolution, site: SiteData): Optimised {
  const per = site.optPer ?? null, lengths = s.stringGroups.flatMap((g) => g.slots.map((x) => x.modules)), from = "datasheet optimiser";
  const counts = per ? lengths.map((l) => Math.ceil(l / per)) : [], units = per ? counts.reduce((a, b) => a + b, 0) : null;
  const voc = per ? per * s.vocColdPerMod : 0, m = s.moduleSpec, watts = Math.max(0, ...lengths) * m.powerWp;
  const checks: Verdict[] = [
    judge("opt-module", "Modul cocok dengan optimiser", [[per, "modul per optimiser"], [site.optInVmax, "tegangan masuk maks"], [site.optInImax, "arus masuk maks"], [site.optInPmax, "daya masuk maks"]], from,
      () => [...(voc > site.optInVmax! ? [`Voc dingin ${num(voc, 1)} V, batas ${num(site.optInVmax!, 1)} V`] : []), ...(m.isc > site.optInImax! ? [`Isc ${num(m.isc, 1)} A, batas ${num(site.optInImax!, 1)} A`] : []), ...(per! * m.powerWp > site.optInPmax! ? [`Daya ${num(per! * m.powerWp)} W, batas ${num(site.optInPmax!)} W`] : [])],
      () => `${num(voc, 1)} V, ${num(m.isc, 1)} A, ${num(per! * m.powerWp)} W per optimiser`),
    judge("opt-string", "Panjang dan daya string optimiser", [[per, "modul per optimiser"], [site.optMin, "optimiser paling sedikit per string"], [site.optMax, "paling banyak per string"], [site.optStringPmax, "daya maks per string"]], from,
      () => [...(optLengths(site) ? undivided(s, optLengths(site)!) : []), ...(counts.some((c) => c < site.optMin!) ? [`Ada string dengan ${num(Math.min(...counts))} optimiser, paling sedikit ${num(site.optMin!)}`] : []), ...(counts.some((c) => c > site.optMax!) ? [`Ada string dengan ${num(Math.max(...counts))} optimiser, paling banyak ${num(site.optMax!)}`] : []), ...(watts > site.optStringPmax! ? [`String terbesar ${num(watts)} W, batas ${num(site.optStringPmax!)} W`] : [])],
      () => `${num(Math.min(...counts))} sampai ${num(Math.max(...counts))} optimiser per string`),
  ];
  return { model: site.optModel?.trim() || null, per, units, iOut: site.optOutImax ?? null, vString: site.optStringV ?? null, checks, missing: missingOf(site, OPT_GROUP) };
}
/** Checks of the plain string inverter that say nothing true once optimisers are in the strings. */
export const REPLACED = ["voc-cold", "vmp-mppt", "isc-mppt", "vdrop"];

export const overall = (v: Verdict[]): ElectricalSolution["overallStatus"] => (v.some((x) => x.status === "fail") ? "fail" : v.some((x) => x.status === "warn") ? "warn" : "pass");

interface At { x: number; y: number }
export interface MicroUnit { no: number; /** Indexes into the modules of the design. */ modules: number[]; at: At }
export interface MicroBranch {
  no: number; units: MicroUnit[]; currentA: number | null; breakerA: number | null; trunkM: number; trunkDropPct: number | null;
  /** From the first unit to the AC panel; null until the panel has a place. */ runM: number | null; route: Route | null; cable: IecCableOption | null; dropPct: number | null;
}
/** One module as the datasheet gives it, at STC. */
export interface ModuleElectric { wp: number; voc: number; vmp: number; imp: number; isc: number; tempCoeffVoc: number; tempCoeffPmax: number }
/** Everything the energy of a microinverter plant needs; it exists only when nothing of it is unknown. */
export interface MicroPlant { model: string | null; per: number; units: number; unitW: number; effPct: number; vac: number; module: ModuleElectric }

export interface Micro {
  /** null while a figure is missing: then no energy, money or proposal is made. */ plant: MicroPlant | null; energyGaps: Gap[];
  model: string | null; per: number | null; units: MicroUnit[]; branches: MicroBranch[]; acKw: number | null; vac: number | null; threePhase: boolean | null;
  panel: At | null; incomerA: number | null; /** Current of the busiest phase. */ busyA: number; /** Units on a branch as wired, and the most that keeps every branch within the drop when this does not. */ size: number; fit: number | null; /** AC panel to the main panel. */ service: ServiceCable | null; mainRoute: ReturnType<typeof cablePath> | null; /** One module, coldest Voc, as each input sees it. */ module: ModuleElectric & { vocColdV: number }; checks: Verdict[]; missing: Gap[];
}
export function microDesign(c: {
  panels: Array<{ x: number; y: number; w: number; h: number }>; blocks: number[]; site: SiteData; config: ElectricalDesignConfig; vocColdV: number; module: ModuleElectric;
  /** Where the AC panel stands, when somebody marked it. */ panel: At | null; trays: At[][];
}): Micro {
  const s = c.site, from = "datasheet mikroinverter", per = s.microPer ?? null, max = s.microBranchMax ?? null, { isc, wp } = c.module;
  const units: MicroUnit[] = [], ends: number[] = [];
  let at = 0;
  // Modules of one segment only share a unit and a branch: a trunk cable does not jump between roofs.
  // Row by row, to and fro, so neighbours in the list are neighbours on the roof and a trunk never crosses back.
  if (per) for (const count of c.blocks) {
    const order = serpentine(c.panels, at, count);
    for (let k = 0; k < count; k += per) {
      const mine = order.slice(k, k + per), mid = mine.map((i) => c.panels[i]);
      units.push({ no: units.length + 1, modules: mine, at: { x: mid.reduce((a, p) => a + p.x + p.w / 2, 0) / mid.length, y: mid.reduce((a, p) => a + p.y + p.h / 2, 0) / mid.length } });
    }
    at += count;
    ends.push(units.length);
  }
  const wired = (size: number) => {
    const out: MicroBranch[] = [];
    let first = 0;
    for (const end of ends) {
      for (let k = first; size && k < end; k += size) {
        const list = units.slice(k, Math.min(end, k + size));
        const currentA = s.microA ? list.length * s.microA : null, breakerA = currentA ? BREAKERS_A.find((x) => x >= 1.25 * currentA - 1e-9) ?? null : null;
        const trunkM = list.slice(1).reduce((a, u, i) => a + Math.hypot(u.at.x - list[i].at.x, u.at.y - list[i].at.y), 0) / 1000;
        const route = c.panel ? cablePath(list[0].at, c.panel, c.trays) : null, runM = route ? Math.max(5, route.mm / 1000 + 5) : null;
        const vac = s.microVac ?? null, drop = (m: number, a: number, mm2: number, rho: number) => (vac ? ((2 * m * a * rho) / mm2 / vac) * 100 : null);
        // Current along the trunk grows unit by unit, so half of it over the whole length.
        const trunkDropPct = currentA && s.microTrunkMm2 ? drop(trunkM, currentA / 2, s.microTrunkMm2, 0.0217) : null;
        const rho = (x: IecCableOption) => (x.material === "Cu" ? 0.0217 : 0.0355);
        const cable = currentA && breakerA && runM && vac ? IEC_AC_CABLES.find((x) => x.ampacityA * acFactors(x, c.config, 1).total >= breakerA && drop(runM, currentA, x.sizeMm2, rho(x))! + (trunkDropPct ?? 0) <= 2) ?? null : null;
        out.push({ no: out.length + 1, units: list, currentA, breakerA, trunkM, trunkDropPct, runM, route, cable, dropPct: cable ? drop(runM!, currentA!, cable.sizeMm2, rho(cable))! + (trunkDropPct ?? 0) : null });
      }
      first = end;
    }
    return out;
  };
  // Fewer units than the maker allows, once somebody chose it for the drop.
  const size = max ? Math.min(max, s.microBranchUse ?? max) : 0, branches = wired(size);
  const solvable = !!(c.panel && s.microA && s.microVac && s.microTrunkMm2), short = (l: MicroBranch[]) => l.some((b) => !b.cable);
  let fit: number | null = null;
  if (solvable && short(branches)) for (let n = size - 1; n > 0 && fit === null; n--) if (!short(wired(n))) fit = n;
  const threePhase = s.microGrid === "3 fasa" ? true : s.microGrid === "1 fasa" ? false : null;
  // Single phase branches on a three phase panel are shared over the phases in turn.
  const phase = [0, 1, 2].map((p) => branches.filter((_, i) => (threePhase ? i % 3 === p : p === 0)).reduce((a, b) => a + (b.currentA ?? 0), 0));
  const busy = Math.max(...phase), incomerA = threePhase !== null && branches.length && branches.every((b) => b.currentA !== null) ? BREAKERS_A.find((x) => x >= 1.25 * busy - 1e-9) ?? null : null;
  const checks: Verdict[] = [
    judge("micro-input", "Modul cocok dengan mikroinverter", [[s.microInVmax, "tegangan masuk maks"], [s.microInImax, "arus masuk maks"], [s.microInPmax, "daya modul maks"]], from,
      () => [...(c.vocColdV > s.microInVmax! ? [`Voc dingin ${num(c.vocColdV, 1)} V, batas ${num(s.microInVmax!, 1)} V`] : []), ...(isc > s.microInImax! ? [`Isc ${num(isc, 1)} A, batas ${num(s.microInImax!, 1)} A`] : []), ...(wp > s.microInPmax! ? [`Daya ${num(wp)} W, batas ${num(s.microInPmax!)} W`] : [])],
      () => `${num(c.vocColdV, 1)} V, ${num(isc, 1)} A, ${num(wp)} W per input`),
    judge("micro-branch", "Cabang AC mikroinverter", [[per, "modul per unit"], [max, "unit paling banyak per cabang"], [s.microA, "arus AC per unit"], [s.microVac, "tegangan AC"]], from,
      () => named(branches.filter((b) => !b.breakerA), "di luar deret pemutus"), () => `${num(branches.length)} cabang, paling banyak ${num(size)} unit`),
    !c.panel ? { id: "micro-drop", status: "warn", label: "Drop cabang AC belum bisa dihitung", detail: "Tandai letak panel AC (LVMDP) di Gambar." }
      : judge("micro-drop", "Drop tegangan cabang AC", [[s.microTrunkMm2, "penampang kabel trunk"], [s.microVac, "tegangan AC"], [s.microA, "arus AC per unit"], [per, "modul per unit"], [max, "unit per cabang"]], from,
        () => named(branches.filter((b) => !b.cable), "tidak punya kabel di daftar yang menahan drop 2 %"), () => `Paling besar ${num(Math.max(0, ...branches.map((b) => b.dropPct ?? 0)), 2)} %, batas 2 %`),
  ];
  const acKw = per && s.microW ? (units.length * s.microW) / 1000 : null;
  const need: Array<[SiteKey, unknown, string]> = [["microPer", per, "modul per unit"], ["microW", s.microW, "daya AC per unit"], ["microEff", s.microEff, "efisiensi"], ["microVac", s.microVac, "tegangan AC"]];
  const energyGaps = need.filter(([, v]) => !v).map(([key, , t]) => ({ key, text: `${t}, dari ${from}` }));
  const plant: MicroPlant | null = !energyGaps.length && units.length ? { model: s.microModel?.trim() || null, per: per!, units: units.length, unitW: s.microW!, effPct: s.microEff!, vac: s.microVac!, module: c.module } : null;
  return { plant, energyGaps, model: s.microModel?.trim() || null, per, units, branches, acKw, vac: s.microVac ?? null, threePhase, size, fit, service: null, mainRoute: null, panel: c.panel, incomerA, busyA: busy, module: { ...c.module, vocColdV: c.vocColdV }, checks,
    missing: [...missingOf(s, MICRO_GROUP), ...(c.panel ? [] : [{ text: "Letak panel AC (LVMDP), tandai di Gambar", to: "cad" as const }])] };
}
export const isMicro = (s: SiteData) => s.mlpe === MICRO;
export const isOptimiser = (s: SiteData) => s.mlpe === OPT;

/**
 * What stands between the DC of the modules and the AC, as far as the energy is concerned. `unknown` means a datasheet
 * figure is missing: nothing that needs energy may be worked out from it.
 */
export type Conversion =
  | { kind: "string" }
  | { kind: "micro"; plant: MicroPlant }
  | { kind: "optimiser"; effPct: number; /** Modules in series on one optimiser; above 1 they still lose to their own mismatch. */ per: number }
  | { kind: "unknown"; missing: Gap[] };
export function conversionOf(d: { site: SiteData; micro?: Micro }): Conversion {
  if (d.micro) return d.micro.plant ? { kind: "micro", plant: d.micro.plant } : { kind: "unknown", missing: d.micro.energyGaps };
  if (!isOptimiser(d.site)) return { kind: "string" };
  const { optEff, optPer } = d.site;
  if (optEff && optPer) return { kind: "optimiser", effPct: optEff, per: optPer };
  const gap = (key: SiteKey, t: string) => ({ key, text: `${t}, dari datasheet optimiser` });
  return { kind: "unknown", missing: [...(optPer ? [] : [gap("optPer", "modul per optimiser")]), ...(optEff ? [] : [gap("optEff", "efisiensi optimiser")])] };
}
/** The losses of the project that the electronics decide instead: a module on an input of its own has no series mismatch, and no string cable runs from it. */
export const decidedByMlpe = (c: Conversion): Array<"mismatchLossPct" | "dcWiringLossPct"> =>
  c.kind === "micro" ? ["mismatchLossPct", "dcWiringLossPct"] : c.kind === "optimiser" && c.per === 1 ? ["mismatchLossPct"] : [];

/** The optimiser strings against what the inverter takes: their working voltage, and the current of those sharing an MPPT. */
export function optLimits(rows: InverterRow[], inverters: ElectricalSolution["inverter"][], site: SiteData): Verdict[] {
  const from = "datasheet optimiser", v = site.optStringV, i = site.optOutImax;
  const each = rows.map((r, k) => ({ r, inv: inverters[k], most: Math.max(0, ...r.mppt.map((m) => m.strings)), limit: inverters[k].maxDcCurrentA / Math.max(1, inverters[k].mpptCount) }));
  return [
    judge("opt-vstring", "Tegangan string optimiser ke inverter", [[v, "tegangan kerja string dengan optimiser"]], from,
      () => each.filter(({ inv }) => v! > inv.maxDcVoltageV || v! < inv.mpptVoltageRangeV[0] || v! > inv.mpptVoltageRangeV[1]).map(({ r, inv }) => `${r.label}: ${num(v!)} V di luar ${num(inv.mpptVoltageRangeV[0])} sampai ${num(inv.mpptVoltageRangeV[1])} V, maks ${num(inv.maxDcVoltageV)} V`),
      () => `${num(v!)} V, di dalam rentang MPPT inverter. Voc modul tidak dijumlahkan: cek juga dengan alat pembuat optimiser.`),
    judge("opt-current", "Arus per MPPT dengan optimiser", [[i, "arus keluaran maks"]], from,
      () => each.filter((x) => x.most * i! > x.limit + 1e-9).map((x) => `${x.r.label}: ${num(x.most)} string × ${num(i!, 1)} A = ${num(x.most * i!, 1)} A, batas ${num(x.limit, 1)} A per MPPT`),
      () => `Paling besar ${num(Math.max(0, ...each.map((x) => x.most * i!)), 1)} A, batas ${num(Math.min(...each.map((x) => x.limit)), 1)} A per MPPT`),
  ];
}

/** Branch numbers with what is wrong with them, said once and not once per branch. */
const named = (l: Array<{ no: number }>, what: string): string[] => (l.length ? [`${num(l.length)} cabang ${what}: ${l.slice(0, 6).map((b) => `QB${b.no}`).join(", ")}${l.length > 6 ? ` dan ${num(l.length - 6)} lain` : ""}`] : []);

/** The modules `from` to `from + count`, row by row, each row the other way. */
function serpentine(panels: Array<{ x: number; y: number; w: number; h: number }>, from: number, count: number): number[] {
  const byY = Array.from({ length: count }, (_, i) => from + i).sort((a, b) => panels[a].y - panels[b].y), rows: number[][] = [];
  for (const i of byY) { const row = rows.at(-1); if (row && panels[i].y - panels[row[0]].y < panels[i].h / 2) row.push(i); else rows.push([i]); }
  return rows.flatMap((r, k) => r.sort((a, b) => (panels[a].x - panels[b].x) * (k % 2 ? -1 : 1)));
}
