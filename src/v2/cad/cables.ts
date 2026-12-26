// Every cable of the project, one by one, and what lies in every stretch of tray. The sheets, the CSV files and
// the screens read this one list.
import type { SavedLayout } from "../../engine/layoutStore";
import { cablePath, type Route } from "../../pv/cableRoute";
import { trayPaths, roofKitOf } from "../roofKit";
import { DC_OD, DC_OD_SOURCE, NYY_OD, NYY_OD_SOURCE } from "../cableData";
import type { StudioDesign } from "../design";
import { batteryFeeder, inverterRows, peSizeMm2, protection, serviceCable, mainRouteM, type InverterRow } from "../electrical";
import { acFactors, calcDcVoltageDropPct } from "../../electricalEngine";
import { firstPin } from "../pins";
import { stringRuns, type StringRun } from "../stringRuns";
import type { Pt } from "../draft";
import { joinList } from "../joins";

export type CableKind = "dc" | "ac" | "main" | "pe" | "earth";
export interface Cable {
  tag: string; kind: CableKind; from: string; to: string; type: string;
  sizeMm2: number | null; cores: number; lengthM: number | null; currentA: number | null; izA: number | null; dropPct: number | null;
  /** Outer diameter; null when no datasheet or person gave one. */ odMm: number | null;
  route: Route | null;
}
export interface CableList { cables: Cable[]; strings: StringRun[] }

const nyy = (cores: 1 | 2 | 3 | 4, mm2: number, material: string) => (material === "Cu" ? NYY_OD[cores][mm2] ?? null : null);

export function cableList(d: StudioDesign, rows: InverterRow[] = inverterRows(d)): CableList {
  const s = d.solution;
  if (!s) return { cables: d.micro ? microCables(d) : [], strings: [] };
  const site = d.site, trays = s.trays, out: Cable[] = [], strings = stringRuns(d), many = s.acPanels.length > 1;
  const acdb = (k: number) => (many ? `ACDB-${k + 1}` : "ACDB");
  const c = s.stringCable, dcOd = site.dcOdMm ?? (c.material === "Cu" ? DC_OD[c.sizeMm2] ?? null : null);
  for (const x of strings) {
    const o = s.optimiser, amps = o ? o.iOut : s.moduleSpec.imp, volts = o ? o.vString : (s.stringVmpNomV * x.at.length) / s.chosenModulesPerString;
    const drop = amps && volts ? calcDcVoltageDropPct((x.plus.m + x.minus.m) / 2, amps, volts, c) : null;
    for (const [sign, run] of [["+", x.plus], ["-", x.minus]] as const)
      out.push({ tag: `WD${x.name}${sign}`, kind: "dc", from: `String ${x.name} (${sign})`, to: `INV-${x.inverter + 1} MPPT ${x.mppt}`, type: c.label, sizeMm2: c.sizeMm2, cores: 1, lengthM: run.m, currentA: amps, izA: c.ampacityA, dropPct: drop, odMm: dcOd, route: run });
  }
  for (const j of joinList(d, rows)) for (const sign of ["+", "-"] as const)
    out.push({ tag: `W${j.tag}${sign}`, kind: "dc", from: `${j.tag} (${sign})`, to: `INV-${j.inverter + 1} MPPT ${j.mppt}`, type: j.out?.label ?? "belum ada", sizeMm2: j.out?.sizeMm2 ?? null, cores: 1, lengthM: j.outM, currentA: s.optimiser ? (s.optimiser.iOut ? j.strings * s.optimiser.iOut : null) : j.strings * s.moduleSpec.imp, izA: j.out?.ampacityA ?? null, dropPct: j.dropPct, odMm: j.out && j.out.material === "Cu" ? DC_OD[j.out.sizeMm2] ?? null : null, route: null });
  // A joined string ends at its box, not at the inverter.
  for (const j of joinList(d, rows)) for (const c of out) if (c.kind === "dc" && c.from.startsWith("String ") && c.to === `INV-${j.inverter + 1} MPPT ${j.mppt}`) c.to = j.tag;
  const ac = s.acCable, pe = peSizeMm2(ac.sizeMm2);
  for (const r of rows) {
    const n = r.index + 1, pin = s.inverterPins[r.index], panel = s.acPanels[r.panel], route = pin && panel ? cablePath(pin, panel, trays) : null, cores = r.threePhase ? 4 : 2;
    out.push({ tag: `WA${n}`, kind: "ac", from: r.label, to: acdb(r.panel), type: ac.label, sizeMm2: ac.sizeMm2, cores, lengthM: r.acLengthM, currentA: r.ibA, izA: s.acIzA, dropPct: r.acDropPct, odMm: site.acOdMm ?? nyy(cores, ac.sizeMm2, ac.material), route });
    out.push({ tag: `PE${n}`, kind: "pe", from: r.label, to: acdb(r.panel), type: "Penghantar PE (Cu)", sizeMm2: pe, cores: 1, lengthM: r.acLengthM, currentA: null, izA: null, dropPct: null, odMm: site.peOdMm ?? nyy(1, pe, "Cu"), route });
  }
  const b = d.battery;
  if (b && rows.length) {
    const f = batteryFeeder(d, rows), pin = d.pins && firstPin(d.pins, "battery"), panel = s.acPanels[0], route = pin && panel ? cablePath(pin, panel, trays) : null;
    // Behind a hybrid inverter the DC cable is the inverter maker's: nothing here gives its size or current.
    if (b.bus === "inverter-dc") out.push({ tag: "WB1", kind: "dc", from: "Baterai BT1", to: "Port baterai INV-1", type: "belum ada", sizeMm2: null, cores: 2, lengthM: null, currentA: null, izA: null, dropPct: null, odMm: null, route: null });
    else if (f) {
      const cores = f.threePhase ? 4 : 2, pe = f.cable ? peSizeMm2(f.cable.sizeMm2) : null;
      out.push({ tag: "WB1", kind: "ac", from: "Baterai BT1", to: acdb(0), type: f.cable?.label ?? "belum ada", sizeMm2: f.cable?.sizeMm2 ?? null, cores, lengthM: f.lengthM, currentA: f.currentA, izA: f.izA, dropPct: f.dropPct, odMm: f.cable ? nyy(cores, f.cable.sizeMm2, f.cable.material) : null, route });
      out.push({ tag: "PEB1", kind: "pe", from: "Baterai BT1", to: acdb(0), type: "Penghantar PE (Cu)", sizeMm2: pe, cores: 1, lengthM: f.lengthM, currentA: null, izA: null, dropPct: null, odMm: pe ? nyy(1, pe, "Cu") : null, route });
    }
  }
  if (!many && rows.length) {
    const service = serviceCable(d, rows, protection(d, rows, 0)?.incomerA ?? null), to = d.pins && firstPin(d.pins, "lvmdp"), route = to ? cablePath(s.acPanels[0], to, trays) : null, cores = rows[0].threePhase ? 4 : 2;
    for (let k = 1; k <= (service?.runs ?? 1); k++)
      out.push({ tag: (service?.runs ?? 1) > 1 ? `WA0.${k}` : "WA0", kind: "main", from: "ACDB", to: "LVMDP", type: service?.cable.label ?? "belum ada", sizeMm2: service?.cable.sizeMm2 ?? null, cores, lengthM: service?.lengthM ?? site.lvmdpM ?? mainRouteM(d), currentA: (rows.reduce((a, r) => a + r.ibA, 0) + (batteryFeeder(d, rows)?.currentA ?? 0)) / (service?.runs ?? 1), izA: service ? service.izA / service.runs : null, dropPct: service?.dropPct ?? null, odMm: service ? site.acOdMm ?? nyy(cores, service.cable.sizeMm2, service.cable.material) : null, route });
  } else for (let k = 0; k < s.acPanels.length && rows.length; k++)
    out.push({ tag: `WA0-${k + 1}`, kind: "main", from: acdb(k), to: `TR${k + 1}`, type: "belum ada", sizeMm2: null, cores: 4, lengthM: null, currentA: s.acPanels[k].amps, izA: null, dropPct: null, odMm: null, route: null });
  const rod = d.pins && firstPin(d.pins, "electrode"), bar = s.acPanels[0];
  if (bar) out.push({ tag: "G1", kind: "earth", from: "Rel PE ACDB", to: rod?.tag ?? "Elektroda bumi", type: "Penghantar pembumian (Cu)", sizeMm2: site.earthMm2 ?? null, cores: 1, lengthM: rod ? Math.max(1, cablePath(bar, rod, trays).mm / 1000) : null, currentA: null, izA: null, dropPct: null, odMm: null, route: rod ? cablePath(bar, rod, trays) : null });
  return { cables: out, strings };
}

function microCables(d: StudioDesign): Cable[] {
  const m = d.micro!, site = d.site, out: Cable[] = [];
  for (const b of m.branches) {
    const at = `Cabang QB${b.no}`, last = `MI${b.units.at(-1)!.no}`;
    if (b.units.length > 1) out.push({ tag: `WT${b.no}`, kind: "ac", from: `MI${b.units[0].no} sampai ${last}`, to: at, type: "Kabel trunk mikroinverter", sizeMm2: site.microTrunkMm2 ?? null, cores: 3, lengthM: b.trunkM, currentA: b.currentA, izA: null, dropPct: b.trunkDropPct, odMm: null, route: null });
    out.push({ tag: `WA${b.no}`, kind: "ac", from: at, to: "ACDB", type: b.cable?.label ?? "belum ada", sizeMm2: b.cable?.sizeMm2 ?? null, cores: 3, lengthM: b.runM, currentA: b.currentA, izA: b.cable ? b.cable.ampacityA * acFactors(b.cable, d.config!, 1).total : null, dropPct: b.dropPct, odMm: b.cable ? site.acOdMm ?? nyy(3, b.cable.sizeMm2, b.cable.material) : null, route: b.route });
  }
  if (m.branches.length) { const v = m.service; out.push({ tag: "WA0", kind: "main", from: "ACDB", to: "LVMDP", type: v ? `${v.runs > 1 ? `${v.runs} × ` : ""}${v.cable.label}` : "belum ada", sizeMm2: v?.cable.sizeMm2 ?? null, cores: m.threePhase ? 4 : 2, lengthM: v?.lengthM ?? site.lvmdpM ?? null, currentA: m.busyA || null, izA: v?.izA ?? null, dropPct: v?.dropPct ?? null, odMm: null, route: m.mainRoute }); }
  const rod = d.pins && firstPin(d.pins, "electrode"), bar = m.panel;
  if (bar) out.push({ tag: "G1", kind: "earth", from: "Rel PE ACDB", to: rod?.tag ?? "Elektroda bumi", type: "Penghantar pembumian (Cu)", sizeMm2: site.earthMm2 ?? null, cores: 1, lengthM: rod ? Math.max(1, cablePath(bar, rod, []).mm / 1000) : null, currentA: null, izA: null, dropPct: null, odMm: null, route: null });
  return out;
}

export interface TrayLeg {
  /** T1.2: tray 1, second straight stretch. */ name: string; a: Pt; b: Pt; lengthM: number; dc: number; ac: number; pe: number;
  /** Sum of the circles of its cables, mm², and of their diameters, mm. null when a diameter is unknown. */
  areaMm2: number | null; widthSumMm: number | null; widthMm: number | null; heightMm: number | null; fillPct: number | null;
  check: "ok" | "warn" | "error" | "need";
  /** Narrowest tray of this height that stays within the limit. */ needWidthMm: number | null;
}
/** What lies in each straight stretch of tray, against the size somebody gave and the fill they allow. */
export function trayLegs(d: StudioDesign, layout: SavedLayout | null, list: CableList): TrayLeg[] {
  const width = d.site.trayWmm ?? roofKitOf(layout).trayMm, height = d.site.trayHmm ?? null, limit = d.site.trayFillPct ?? null;
  return trayPaths(layout).flatMap((t, i) => {
    let at = 0;
    return t.slice(1).map((b, k): TrayLeg => {
      const a = t[k], len = Math.hypot(b.x - a.x, b.y - a.y), from = at, to = (at += len);
      const here = list.cables.filter((x) => x.route?.use?.tray === i && Math.min(to, x.route.use.to) - Math.max(from, x.route.use.from) > 1);
      const known = here.every((x) => x.odMm !== null);
      const areaMm2 = known ? here.reduce((n, x) => n + (Math.PI * x.odMm! ** 2) / 4, 0) : null, widthSumMm = known ? here.reduce((n, x) => n + x.odMm!, 0) : null;
      const fillPct = areaMm2 !== null && width && height ? (areaMm2 / (width * height)) * 100 : null;
      const check = !here.length ? "ok" : fillPct === null ? "need" : fillPct > 100 ? "error" : limit === null ? "need" : fillPct > limit ? "warn" : "ok";
      return { name: `T${i + 1}.${k + 1}`, a, b, lengthM: len / 1000, dc: here.filter((x) => x.kind === "dc").length, ac: here.filter((x) => x.kind === "ac" || x.kind === "main").length, pe: here.filter((x) => x.kind === "pe" || x.kind === "earth").length,
        areaMm2, widthSumMm, widthMm: width ?? null, heightMm: height, fillPct, check, needWidthMm: areaMm2 !== null && height && limit ? Math.ceil(areaMm2 / ((limit / 100) * height)) : null };
    });
  });
}
export const OD_SOURCES = `Diameter luar: ${DC_OD_SOURCE}; ${NYY_OD_SOURCE}.`;

const csvRows = (lines: string[][]) => "\uFEFF" + lines.map((l) => l.map((x) => (/^[=+@]/.test(x) || /^-[^\d]/.test(x) ? `'${x}` : x)).map((x) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(",")).join("\n");
export const toCsv = csvRows;
export function scheduleCsv(list: CableList): string {
  const n = (v: number | null, k = 1) => (v === null ? "" : v.toFixed(k));
  return csvRows([["Tag", "Dari", "Ke", "Jenis", "Penampang (mm²)", "Inti", "Panjang (m)", "Arus (A)", "KHA setelah koreksi (A)", "Drop tegangan (%)", "Diameter luar (mm)", "Jalur"],
    ...list.cables.map((c) => [c.tag, c.from, c.to, c.type, n(c.sizeMm2), String(c.cores), n(c.lengthM), n(c.currentA, 2), n(c.izA, 0), n(c.dropPct, 2), n(c.odMm), c.route ? (c.route.tray ? `Tray T${c.route.use!.tray + 1}` : "Langsung") : ""])]);
}
