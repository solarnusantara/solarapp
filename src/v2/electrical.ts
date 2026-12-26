// Per-inverter tables derived from the solved design. A value that needs data nobody entered is null,
// and its row says which data is missing.
import { BREAKERS_A, IEC_AC_CABLES, acFactors, calcDcVoltageDropPct, type ElectricalSolution, type IecCableOption, type StringSlot } from "../electricalEngine";
import { cableRun } from "../pv/cableRoute";
import { stringRuns } from "./stringRuns";
import { firstPin } from "./pins";
import type { DesignableInverter } from "../pvDatabase";
import type { StudioDesign } from "./design";
import { num } from "./format";
import { capacityClass } from "./cad/classes";
import { dutyOf, icuText } from "./grid/fault";
import { EARTH_MAX_OHM } from "./earth";
import { lightning } from "./lightning";
import { joinOut } from "./joins";

export { BREAKERS_A };
export type Check = "ok" | "warn" | "error" | "need";

/** Common gPV string fuse ratings, IEC 60269-6. */
export const PV_FUSES_A = [10, 12, 15, 16, 20, 25, 30, 32];
const CONDUCTORS_MM2 = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
const RHO = { Cu: 0.0217, Al: 0.0355 } as const; // ohm mm2/m at 70 C, the solver's own values
const POWER_FACTOR = 0.98;

export const nextUp = (series: number[], min: number): number | null => series.find((x) => x >= min - 1e-9) ?? null;
/** "400 Vac 3-Ph" -> 400 */
export const acVoltage = (label: string | undefined): number | null => { const m = /(\d{3,4})\s*V/i.exec(label ?? ""); return m ? Number(m[1]) : null; };

export interface MpptRow { mppt: number; strings: number; modules: number; /** Modules in its longest and its shortest string. */ longest: number; shortest: number; impA: number; check: Check }
export interface InverterRow {
  index: number; label: string; inverter: DesignableInverter; strings: number; modules: number; dcKwp: number; dcAc: number; unassigned: number;
  /** Its AC panel, counted from 0. */ panel: number; mppt: MpptRow[]; slots: StringSlot[]; dcLengthM: number; /** The string that loses the most: its name, the length of one of its two cables, and its own voltage. A short string loses more of it. */ dcWorst: { name: string; m: number; volts: number } | null; /** Some of its string cables lie in a tray. */ dcTray: boolean; dcDropPct: number; dcCheck: Check; /** The drop leaves out a cable after a join whose length is not typed. */ dcOpen?: boolean;
  vac: number; threePhase: boolean; ibA: number; ibFromDatasheet: boolean; acLengthM: number; acDropPct: number; acCheck: Check;
}

export const unitAt = (s: ElectricalSolution, i: number): DesignableInverter => s.units?.[i] ?? (i < s.inverterCount ? s.inverter : s.secondaryInverter ?? s.inverter);

export function inverterRows(d: StudioDesign): InverterRow[] {
  const s = d.solution;
  if (!s) return [];
  const panelOf = new Map(s.acPanels.flatMap((q, k) => q.units.map((i) => [i, k] as const)));
  // Half of plus and minus together, so that 2 × strings × this is the cable that is really needed.
  const dist = s.stringGroups.map(() => ({ sum: 0, n: 0, tray: 0, drop: 0, worst: null as InverterRow["dcWorst"], open: false }));
  const runs = stringRuns(d), onMppt = (i: number, m: number) => runs.filter((x) => x.inverter === i && x.mppt === m).length;
  for (const x of runs) {
    const one = (x.plus.m + x.minus.m) / 2, to = dist[x.inverter];
    to.sum += one; to.n += 1;
    // With optimisers the current and the voltage are theirs; unknown until typed.
    const o = s.optimiser, volts = o ? o.vString ?? NaN : (s.stringVmpNomV * x.at.length) / s.chosenModulesPerString;
    let drop = o && (o.iOut === null || o.vString === null) ? NaN : calcDcVoltageDropPct(one, o ? o.iOut! : s.moduleSpec.imp, volts, s.stringCable);
    if (s.joins?.[`${x.inverter}/${x.mppt}`] && onMppt(x.inverter, x.mppt) > 1) {
      const after = joinOut(s, x.inverter, x.mppt, onMppt(x.inverter, x.mppt), volts).dropPct;
      if (after === null) to.open = true; else drop = Number((drop + after).toFixed(2));
    }
    if (Number.isNaN(drop)) { to.drop = NaN; to.open = true; }
    else if (drop > to.drop) { to.drop = drop; to.worst = { name: x.name, m: one, volts }; }
    if (x.plus.tray || x.minus.tray) to.tray += 1;
  }
  return s.stringGroups.map((g, i) => {
    const inv = unitAt(s, i), pin = s.inverterPins[i], panel = panelOf.get(i) ?? 0, mdp = s.acPanels[panel];
    const n = Math.max(1, inv.mpptCount), inputs = Math.max(1, Math.round(inv.totalDcInputs / n));
    const own = s.manualStrings?.filter((x) => x.inverter === i);
    const wired = g.slots.reduce((a, x) => a + x.modules, 0);
    // Behind optimisers the inverter gets their string voltage and output current, not the module sums.
    const behind = (mppt: number, strings: number): Check => {
      const o = s.optimiser!;
      if (strings > inputs && !s.joins?.[`${i}/${mppt}`]) return "error";
      if ((o.iOut && strings * o.iOut > inv.maxDcCurrentA / n) || (o.vString && (o.vString > inv.maxDcVoltageV || o.vString < inv.mpptVoltageRangeV[0] || o.vString > inv.mpptVoltageRangeV[1]))) return "error";
      return o.iOut && o.vString ? "ok" : "need";
    };
    const mppt: MpptRow[] = Array.from({ length: n }, (_, k) => {
      if (own && s.optimiser) {
      const lengths = own.filter((x) => x.mppt === k + 1).map((x) => x.modules.length);
      return { mppt: k + 1, strings: lengths.length, modules: lengths.reduce((a, b) => a + b, 0), longest: Math.max(0, ...lengths), shortest: lengths.length ? Math.min(...lengths) : 0, impA: lengths.length * (s.optimiser.iOut ?? NaN), check: behind(k + 1, lengths.length) };
    }
    if (own) {
        const lengths = own.filter((x) => x.mppt === k + 1).map((x) => x.modules.length), longest = Math.max(0, ...lengths), shortest = lengths.length ? Math.min(...lengths) : 0;
        // Strings of different length in parallel hold each other back, and the full calculation refuses them.
        return { mppt: k + 1, strings: lengths.length, modules: lengths.reduce((a, b) => a + b, 0), longest, shortest, impA: lengths.length * s.moduleSpec.imp, check: (lengths.length > inputs && !s.joins?.[`${i}/${k + 1}`]) || longest * s.vocColdPerMod > unitAt(s, i).maxDcVoltageV || (shortest > 0 && shortest * s.vmpHotPerMod < unitAt(s, i).mpptVoltageRangeV[0]) || longest !== shortest ? "error" as const : "ok" as const };
      }
      const here = g.slots.filter((x) => x.mppt === k + 1).map((x) => x.modules);
      return { mppt: k + 1, strings: here.length, modules: here.reduce((a, b) => a + b, 0), longest: Math.max(0, ...here), shortest: here.length ? Math.min(...here) : 0, impA: here.length * (s.optimiser ? s.optimiser.iOut ?? NaN : s.moduleSpec.imp), check: s.optimiser ? behind(k + 1, here.length) : here.length > inputs && !s.joins?.[`${i}/${k + 1}`] ? "error" as const : "ok" as const };
    }).filter((r) => r.strings > 0);
    const dcLengthM = dist[i].n ? dist[i].sum / dist[i].n : 0;
    // The drop of the string that loses the most, not of the average one.
    const { drop: dcDropPct, worst: dcWorst } = dist[i];
    const threePhase = !inv.acVoltage.includes("1-Ph"), vac = acVoltage(inv.acVoltage) ?? (threePhase ? 400 : 230);
    const ibFromDatasheet = !!inv.maxAcCurrentA;
    const ibA = inv.maxAcCurrentA || (inv.ratedPowerKw * 1000) / ((threePhase ? Math.sqrt(3) : 1) * vac * POWER_FACTOR);
    const acLengthM = Math.max(5, cableRun(pin, mdp, s.trays).mm / 1000 + 5);
    const acDropPct = acDrop(acLengthM, ibA, threePhase, vac, s.acCable);
    return {
      index: i, label: g.inverterLabel, inverter: inv, strings: g.stringCount, modules: g.totalModules, dcKwp: g.dcKwp,
      panel, dcAc: inv.ratedPowerKw ? g.dcKwp / inv.ratedPowerKw : 0, unassigned: g.totalModules - wired, mppt, slots: g.slots,
      dcLengthM, dcWorst, dcTray: dist[i].tray > 0, dcDropPct, dcCheck: (s.optimiser ? s.optimiser.iOut ?? 0 : s.moduleSpec.imp) * 1.25 > s.stringCable.ampacityA ? "error" : dcDropPct > 1.5 ? "warn" : dist[i].open ? "need" : "ok",
      ...(dist[i].open ? { dcOpen: true } : {}),
      vac, threePhase, ibA, ibFromDatasheet, acLengthM, acDropPct,
      acCheck: ibA * 1.25 > s.acIzA ? "error" : acDropPct <= 2 ? "ok" : "warn",
    };
  });
}

function acDrop(lengthM: number, a: number, threePhase: boolean, vac: number, c: IecCableOption): number {
  return (((threePhase ? Math.sqrt(3) : 2) * lengthM * a * RHO[c.material]) / c.sizeMm2 / vac) * 100;
}

/** Protective conductor for a phase conductor, IEC 60364-5-54 table 54.2, rounded up to a made size. */
export function peSizeMm2(phaseMm2: number): number {
  const min = phaseMm2 <= 16 ? phaseMm2 : phaseMm2 <= 35 ? 16 : phaseMm2 / 2;
  return nextUp(CONDUCTORS_MM2, min) ?? phaseMm2;
}

/** Where the AC cables lie, in one line: what the installer has to keep for the size to hold. */
export function layingText(s: ElectricalSolution): string {
  const f = s.acFactors, n = (v: number) => v.toFixed(2).replace(".", ",");
  return `Udara ${f.airC} °C (${n(f.temp)})${f.circuits < 2 ? "" : f.laying === "touching" ? `, ${f.circuits} kabel rapat di tray (${n(f.group)})` : ", jarak antar kabel paling sedikit 2 × diameter"}`;
}

/** The MPPTs whose hand-drawn strings differ in length, in words. */
export function unequalMppts(d: StudioDesign): string[] {
  return (d.solution?.manualStrings && !d.solution.optimiser ? inverterRows(d) : []).flatMap((r) => r.mppt.filter((m) => m.longest !== m.shortest).map((m) => `${r.label} MPPT ${m.mppt} (${m.shortest} dan ${m.longest} modul)`));
}

/** AC panel to the main panel along the drawing, when the main panel was given a place. */
export function mainRouteM(d: StudioDesign): number | null {
  const to = d.pins && firstPin(d.pins, "lvmdp"), from = d.solution?.acPanels[0];
  return to && from && d.solution!.acPanels.length === 1 ? Math.max(5, cableRun(from, to, d.solution!.trays).mm / 1000 + 5) : null;
}
export interface ServiceCable { runs: number; cable: IecCableOption; izA: number; lengthM: number; dropPct: number }
export const MAX_RUNS = 8;
/** AC panel to the main panel: the fewest parallel cables, then the thinnest, that carry the incomer and stay within 2 %. */
export function serviceCable(d: StudioDesign, rows: InverterRow[], incomerA: number | null): ServiceCable | null {
  const r = rows[0];
  return r ? serviceFor(d, { m: d.site.lvmdpM ?? mainRouteM(d), amps: rows.reduce((a, x) => a + x.ibA, 0) + (batteryFeeder(d, rows)?.currentA ?? 0), threePhase: r.threePhase, vac: r.vac, incomerA }) : null;
}
export function serviceFor(d: StudioDesign, { m, amps, threePhase, vac, incomerA }: { m: number | null; amps: number; threePhase: boolean; vac: number; incomerA: number | null }): ServiceCable | null {
  if (!m || !incomerA || !d.config) return null;
  for (let runs = 1; runs <= MAX_RUNS; runs++) for (const cable of IEC_AC_CABLES) {
    const izA = runs * cable.ampacityA * acFactors(cable, d.config, runs).total, dropPct = acDrop(m, amps / runs, threePhase, vac, cable);
    if (izA >= incomerA && dropPct <= 2) return { runs, cable, izA, lengthM: m, dropPct };
  }
  return null;
}
export const serviceText = (c: ServiceCable): string => `${c.runs > 1 ? `${c.runs} × ` : ""}${c.cable.label}`;

export interface BatteryFeeder { currentA: number; mccbA: number | null; cable: IecCableOption | null; izA: number | null; lengthM: number | null; dropPct: number | null; threePhase: boolean; vac: number }
/** The AC feeder between an AC coupled battery and the first AC panel; null for a DC coupled one or none. */
export function batteryFeeder(d: StudioDesign, rows: InverterRow[]): BatteryFeeder | null {
  const b = d.battery, s = d.solution, r = rows[0];
  if (!b || b.coupling !== "ac" || !s || !r) return null;
  const threePhase = b.phases === 3, vac = b.acVoltage ?? r.vac;
  const currentA = b.acCurrentA ?? (b.powerKw * 1000) / ((threePhase ? Math.sqrt(3) : 1) * vac * POWER_FACTOR), mccbA = nextUp(BREAKERS_A, 1.25 * currentA);
  const pin = d.pins && firstPin(d.pins, "battery"), at = s.acPanels[0];
  const lengthM = pin && at ? Math.max(5, cableRun(pin, at, s.trays).mm / 1000 + 5) : null;
  const cable = (mccbA && d.config && IEC_AC_CABLES.find((c) => c.ampacityA * acFactors(c, d.config!, 1).total >= mccbA && (lengthM === null || acDrop(lengthM, currentA, threePhase, vac, c) <= 2))) || null;
  return { currentA, mccbA, cable, izA: cable ? cable.ampacityA * acFactors(cable, d.config!, 1).total : null, lengthM, dropPct: cable && lengthM !== null ? acDrop(lengthM, currentA, threePhase, vac, cable) : null, threePhase, vac };
}

export interface ProtectionRow { item: string; rule: string; value: number | null; unit: string; digits: number; picked: string | null; check: Check; source: string }
export interface Protection { dc: ProtectionRow[]; ac: ProtectionRow[]; earth: ProtectionRow[]; mccbA: number | null; incomerA: number | null; spdUc: number | null }

/** Measured resistance when there is one, otherwise the estimate from the soil data. */
function earthRow(d: StudioDesign): ProtectionRow {
  const measured = d.site.earthOhm ?? null, value = measured ?? d.rodOhm ?? null;
  return { item: "Elektroda bumi", rule: "R < 5 Ω", value, unit: "Ω", digits: 1, picked: value === null ? null : measured === null ? "Perkiraan 1 batang" : "Hasil ukur",
    check: value === null ? "need" : value < EARTH_MAX_OHM ? (measured === null ? "warn" : "ok") : "error",
    source: value === null ? "Isi hasil ukur di Data lapangan, atau data tanah di lembar EL-003" : measured === null ? "Hitungan tanah seragam. Buktikan dengan pengukuran" : "PUIL, hasil ukur di lapangan" };
}

/** The voltage DC parts have to stand: the coldest string, or behind optimisers the most the inverter takes. */
export const dcPeakV = (s: ElectricalSolution): number => (s.optimiser ? s.inverter.maxDcVoltageV : s.stringVocColdV);

/** Incomer of one AC panel: 1,25 times what its inverters give, the next breaker of the series. */
export const incomerOf = (rows: InverterRow[], panel: number): number | null => nextUp(BREAKERS_A, 1.25 * rows.filter((x) => x.panel === panel).reduce((a, x) => a + x.ibA, 0));

export function protection(d: StudioDesign, rows: InverterRow[], index: number): Protection | null {
  const s = d.solution, r = rows[index];
  if (!s || !r) return null;
  const isc = s.moduleSpec.isc, maxFuse = s.moduleSpec.maxSeriesFuse ?? d.site.moduleMaxFuseA ?? null;
  const parallel = Math.max(0, ...r.mppt.map((m) => m.strings));
  const reverse = Math.max(0, parallel - 1) * 1.25 * isc;
  const needsFuse = maxFuse === null ? null : reverse > maxFuse;
  const fuse = maxFuse === null ? null : nextUp(PV_FUSES_A, 1.5 * isc);
  const fuseFits = fuse !== null && maxFuse !== null && fuse <= Math.min(maxFuse, 2.4 * isc);

  const mccbA = nextUp(BREAKERS_A, 1.25 * r.ibA), mates = rows.filter((x) => x.panel === r.panel), bat = batteryFeeder(d, rows), batA = r.panel === 0 ? bat?.currentA ?? 0 : 0, total = mates.reduce((a, x) => a + x.ibA, 0) + batA, incomerA = nextUp(BREAKERS_A, 1.25 * total);
  const u0 = r.threePhase ? r.vac / Math.sqrt(3) : r.vac;
  const spdUc = nextUp([275, 320, 385, 440, 480, 600], 1.1 * u0);
  const cable = `${s.acCable.sizeMm2} mm² ${s.acCable.material}`;
  const spd = lightning(d.site).spd, weakDc = spd === "I+II" && !!d.site.dcSpd && !d.site.dcSpd.includes("I+II");
  const site = d.site, duty = dutyOf(d, r.panel, r.vac), busA = (site.lvmdpMainA ?? 0) + (incomerA ?? 0);
  const dcV = dcPeakV(s), o = s.optimiser;
  return {
    mccbA, incomerA, spdUc,
    dc: [
      o ? { item: "Fuse string", rule: "Menurut pembuat optimiser", value: null, unit: "A", digits: 1, picked: null, check: "need", source: "Tanyakan pembuat optimiser; arus string dibatasi optimiser" } :
      { item: "Fuse string", rule: "(Np − 1) × 1,25 × Isc ≤ fuse maks modul", value: reverse, unit: "A", digits: 1,
        picked: needsFuse === null ? null : needsFuse ? (fuseFits ? `gPV ${fuse} A` : null) : "Tidak perlu",
        check: needsFuse === null ? "need" : !needsFuse || fuseFits ? "ok" : "error",
        source: maxFuse === null ? "IEC 62548; isi fuse maks modul di Data lapangan" : `IEC 62548; fuse maks modul ${maxFuse} A` },
      { item: "Isolator DC", rule: o ? "Ue ≥ tegangan DC maks inverter" : "Ue ≥ Voc maks", value: dcV, unit: "V", digits: 1, picked: site.dcIsolator ?? null, check: site.dcIsolator ? "ok" : "need", source: site.dcIsolator ? "Data lapangan, dari datasheet inverter" : "Isi di Data lapangan, dari datasheet inverter" },
      { item: `SPD DC tipe ${spd}`, rule: o ? "Ucpv ≥ tegangan DC maks inverter" : "Ucpv ≥ Voc maks", value: dcV, unit: "V", digits: 1, picked: site.dcSpd ?? null, check: weakDc ? "warn" : site.dcSpd ? "ok" : "need", source: weakDc ? "Penangkal petir terlalu dekat atau belum terbukti: perlu tipe I+II" : site.dcSpd ? "Data lapangan, dari datasheet inverter" : "Isi di Data lapangan, dari datasheet inverter" },
    ],
    ac: [
      { item: "MCCB per inverter", rule: "In ≥ 1,25 × Ib", value: 1.25 * r.ibA, unit: "A", digits: 1, picked: mccbA ? `${mccbA} A` : null, check: mccbA ? "ok" : "error", source: r.ibFromDatasheet ? "Ib dari datasheet; deret IEC 60947" : "Ib dari daya nominal; deret IEC 60947" },
      { item: "Koordinasi kabel", rule: "In ≤ KHA kabel", value: s.acIzA, unit: "A", digits: 0, picked: cable, check: mccbA && mccbA <= s.acIzA ? "ok" : "error",
        source: mccbA && mccbA <= s.acIzA ? layingText(s) : `KHA kurang dari MCCB. ${layingText(s)}` },
      { item: "Kapasitas putus", rule: "Icu ≥ arus hubung singkat", value: duty?.ka ?? null, unit: "kA", digits: 1, picked: duty ? icuText(duty).replace("Icu ", "") : null, check: duty?.firm ? "ok" : duty && capacityClass(d.dcKwp ?? 0) < 2 ? "warn" : "need", source: !duty ? "Isi di Data lapangan, dari PLN atau pelat nama trafo" : duty.firm ? `${duty.from}; IEC 60909` : `${duty.from}; lengkapi data di Kajian PLN` },
      { item: "Incomer ACDB", rule: "In ≥ 1,25 × ΣIb", value: 1.25 * total, unit: "A", digits: 1, picked: incomerA ? `${incomerA} A` : null, check: incomerA ? "ok" : "error", source: batA ? `${mates.length} inverter dan baterai` : `${mates.length} inverter` },
      ...(bat && r.panel === 0 ? [{ item: "MCCB baterai", rule: "In ≥ 1,25 × arus baterai", value: 1.25 * bat.currentA, unit: "A", digits: 1, picked: bat.mccbA ? `${bat.mccbA} A` : null, check: bat.mccbA && bat.cable ? "ok" as const : "error" as const, source: d.battery!.currentFromDatasheet ? "Arus dari datasheet baterai; deret IEC 60947" : "Arus dari daya lepas; deret IEC 60947" }] : []),
      ...(s.acPanels.length > 1 ? [] : [{ item: "Busbar LVMDP", rule: "In busbar ≥ In utama + In incomer ACDB", value: site.lvmdpMainA && incomerA ? busA : null, unit: "A", digits: 0, picked: site.lvmdpBusA ? `${num(site.lvmdpBusA)} A` : null,
        check: !site.lvmdpMainA || !site.lvmdpBusA || !incomerA ? "need" as const : site.lvmdpBusA >= busA ? "ok" as const : "warn" as const,
        source: !site.lvmdpMainA || !site.lvmdpBusA ? "Isi di Data lapangan, dari survey" : site.lvmdpBusA >= busA ? "Dua sumber bekerja bersama" : "Dua sumber bekerja bersama bisa melebihi busbar. Pindahkan titik sambung atau perkecil pemutus utama" }]),
      { item: `SPD AC tipe ${spd}`, rule: "Uc ≥ 1,1 × U0", value: 1.1 * u0, unit: "V", digits: 0, picked: spdUc ? `${spdUc} V` : null, check: spdUc ? "ok" : "error", source: `U0 ${Math.round(u0)} V` },
    ],
    earth: [
      { item: "Konduktor PE feeder", rule: s.acCable.sizeMm2 > 35 ? "S > 35 mm²: S/2" : s.acCable.sizeMm2 > 16 ? "16 < S ≤ 35 mm²: 16 mm²" : "S ≤ 16 mm²: S", value: s.acCable.sizeMm2 > 35 ? s.acCable.sizeMm2 / 2 : Math.min(16, s.acCable.sizeMm2), unit: "mm²", digits: 1, picked: `${peSizeMm2(s.acCable.sizeMm2)} mm²`, check: "ok", source: "IEC 60364-5-54" },
      { item: "Bonding rangka", rule: "Tembaga minimum", value: 6, unit: "mm²", digits: 0, picked: "6 mm²", check: "ok", source: "IEC 62548" },
      earthRow(d),
    ],
  };
}
