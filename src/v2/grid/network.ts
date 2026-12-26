// The radial network of the design: PLN, transformer, main panel, AC panels, inverters. Impedances are referred to
// the low voltage side. What was not given is left out and said so in `assumed`; what nothing can stand in for is a gap.
import { IEC_AC_CABLES, acFactors, type IecCableOption } from "../../electricalEngine";
import type { StudioDesign } from "../design";
import { inverterRows, mainRouteM, peSizeMm2, protection, serviceFor, serviceText, type InverterRow, type ServiceCable } from "../electrical";
import { num } from "../format";
import type { Gap, SiteData } from "../siteData";
import { X_OHM_PER_M } from "./limits";
import { R20, gridZ, trafoZ, type Z } from "./short";

/** Operating resistance at 70 °C, ohm·mm²/m, the values the voltage drop of the cable screen uses. */
const RHO70 = { Cu: 0.0217, Al: 0.0355 } as const;
/** The medium voltage of the utility connection, only used to quote currents on that side. */
export const MV_VOLTS = 20000;
/** IEC 60076-1 preferred ratings, the series of sheet EL-001. */
export const TRAFO_KVA = [100, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300];

export interface Feed {
  kind: "grid" | "trafo" | "cable" | "link"; name: string; detail: string;
  /** Load flow, ohm per phase. */ r: number; x: number; boost?: number;
  /** Carrying capacity of a cable, A; rating of a transformer, kVA. */ amp?: number; kva?: number; ampNote?: string;
  /** For the fault currents. */ sc: Z; loop?: Z;
}
export interface GridNode {
  id: string; parent: string | null; kind: "source" | "mv" | "trafo" | "main" | "acdb" | "inverter"; label: string;
  panel?: number; inverter?: number; feed?: Feed;
  busbarA?: number; icuKa?: number; icwKa?: number;
}
export interface Network {
  nodes: GridNode[]; volts: number; /** Node where PLN measures. */ pcc: string; /** Node the customer's load hangs on. */ loadAt: string; many: boolean;
  rows: InverterRow[]; cable: IecCableOption; service: ServiceCable | null;
  /** Gaps that stop the load flow, and the fault currents. */ flowGaps: Gap[]; scGaps: Gap[]; assumed: string[];
}

const c = (r: number, x: number): Z => ({ r, x });
const ZERO = () => c(0, 0);
const link = (name: string, detail: string): Feed => ({ kind: "link", name, detail, r: 0, x: 0, sc: ZERO(), loop: ZERO() });

/** A run of `runs` equal cables, `m` metres, with its protective conductor. */
export function cableFeed(name: string, cable: IecCableOption, m: number, runs: number, amp: number): Feed {
  const s = cable.sizeMm2, mat = cable.material, pe = peSizeMm2(s);
  const r = (RHO70[mat] * m) / s / runs, x = (X_OHM_PER_M * m) / runs, rpe = (RHO70[mat] * m) / pe / runs;
  return { kind: "cable", name, detail: `${runs > 1 ? `${runs} × ` : ""}${cable.label}, ${num(m, 1)} m`, r, x, amp, sc: c(((R20[mat][s] ?? (RHO70[mat] * 1000) / s) * m) / 1000 / runs, x), loop: c(r + rpe, 2 * x) };
}

export function buildNetwork(d: StudioDesign, site: SiteData, acCableId?: string): Network | null {
  const s = d.solution, rows = inverterRows(d);
  if (!s || !rows.length || !d.config) return null;
  const many = s.acPanels.length > 1, volts = rows[0].threePhase ? rows[0].vac : Math.round(rows[0].vac * Math.sqrt(3));
  const flowGaps: Gap[] = [], scGaps: Gap[] = [], assumed: string[] = [];
  const nodes: GridNode[] = [{ id: "source", parent: null, kind: "source", label: "Jaringan PLN" }];
  const cable = IEC_AC_CABLES.find((x) => x.id === acCableId) ?? s.acCable;
  const feeders = Math.max(1, ...s.acPanels.map((q) => q.units.length)), iz = cable.ampacityA * acFactors(cable, d.config, feeders).total;
  const mvMeter = !!site.meter?.startsWith("Tegangan menengah");
  if (!rows[0].threePhase) assumed.push("Inverter 1 fase dianggap terbagi rata di tiga fase.");
  assumed.push("Beban dan inverter seimbang di tiga fase. Reaktansi kabel 0,08 mΩ/m, resistansi 70 °C untuk aliran daya.");

  // The utility side, as far as the medium voltage busbar.
  const sk = site.gridSkMva, xr = site.gridXr;
  const grid: Feed = { kind: "grid", name: "Jaringan", detail: sk ? `${num(sk, 0)} MVA dari PLN` : "Impedansi belum diisi", r: 0, x: 0, sc: ZERO(), loop: ZERO() };
  if (sk) {
    const lf = gridZ(volts, { mva: sk, xr, c: 1 })!, sc = gridZ(volts, { mva: sk, xr })!;
    Object.assign(grid, { r: lf.r, x: lf.x, sc, loop: sc });
    if (xr === undefined) assumed.push("X/R jaringan belum diisi: impedansi jaringan dianggap seluruhnya reaktansi.");
  }
  const pk = site.trafoPkKw, uk = site.trafoUkPct, tap = site.trafoTapPct ?? 0;
  const trafoFeed = (kva: number, name: string): Feed => {
    // The load flow takes the nameplate as it is; the correction K_T belongs to the fault current only.
    const z = ((uk! / 100) * volts ** 2) / (kva * 1000), r = pk ? Math.min(z, (pk * 1000 * volts ** 2) / (kva * 1000) ** 2) : 0, sc = trafoZ({ kva, ukPct: uk!, pkKw: pk, volts });
    return { kind: "trafo", name, detail: `${num(kva)} kVA, uk ${num(uk!, 2)} %${tap ? `, tap ${tap > 0 ? "+" : ""}${num(tap, 1)} %` : ""}`, r, x: Math.sqrt(z * z - r * r), boost: 1 + tap / 100, kva, sc: c(sc.r, sc.x), loop: c(sc.r, sc.x) };
  };
  const trafoNotes = () => {
    if (!pk) assumed.push("Rugi beban trafo (Pk) belum diisi: resistansi trafo tidak dihitung dan faktor koreksi K_T tidak dipakai.");
    assumed.push("Impedansi urutan nol trafo dianggap sama dengan urutan positif (belitan Dyn).");
    if (!sk) assumed.push("Daya hubung singkat jaringan belum diisi: jaringan dianggap tak terbatas, arus hubung singkat lebih besar dari sebenarnya.");
  };

  const bus = (icu: number | undefined, icw: number | undefined, busbar: number | undefined) => ({ icuKa: icu, icwKa: icw, busbarA: busbar });
  const acdbBus = bus(site.acdbIcuKa, site.acdbIcwKa, site.acdbBusA);
  const inverters = (panel: number, parent: string) => {
    for (const r of rows.filter((x) => x.panel === panel)) {
      const n = r.index + 1;
      nodes.push({ id: `inv-${r.index}`, parent, kind: "inverter", label: r.label, panel, inverter: r.index, feed: cableFeed(`Kabel WA${n}`, cable, r.acLengthM, 1, iz) });
    }
  };
  let service: ServiceCable | null = null, pcc: string, loadAt: string;

  if (many) {
    nodes.push({ id: "mv", parent: "source", kind: "mv", label: "Titik sambung 20 kV", feed: grid });
    pcc = loadAt = "mv";
    if (!uk) { flowGaps.push({ text: "Impedansi trafo (uk)", key: "trafoUkPct" }); scGaps.push({ text: "Impedansi trafo (uk)", key: "trafoUkPct" }); }
    else trafoNotes();
    assumed.push("Beban pelanggan ditaruh di sisi 20 kV; kabel 20 kV antar trafo tidak dihitung.");
    if (site.trafoKva) assumed.push(`Semua trafo dianggap sama, ${num(site.trafoKva)} kVA.`);
    s.acPanels.forEach((q, k) => {
      const kva = site.trafoKva ?? TRAFO_KVA.find((x) => x >= (Math.sqrt(3) * volts * q.amps) / 1000) ?? TRAFO_KVA.at(-1)!;
      if (!site.trafoKva && uk) assumed.push(`Trafo TR${k + 1} memakai usulan ${num(kva)} kVA dari EL-001.`);
      nodes.push({ id: `tr-${k}`, parent: "mv", kind: "trafo", label: `Trafo TR${k + 1}`, panel: k, feed: uk ? trafoFeed(kva, `Trafo TR${k + 1}`) : link(`Trafo TR${k + 1}`, "Data trafo belum ada") });
      const first = rows.findIndex((r) => r.panel === k), p = protection(d, rows, first);
      // The cable somebody picked, otherwise the one the current asks for.
      const own = IEC_AC_CABLES.find((x) => x.label === site.trafoCableMm2), n = site.trafoCableRuns ?? 1;
      const sv = !site.trafoLvM ? null : own ? { cable: own, lengthM: site.trafoLvM, runs: n, izA: n * own.ampacityA * acFactors(own, d.config!, n).total } : serviceFor(d, { m: site.trafoLvM, amps: q.amps, threePhase: rows[0].threePhase, vac: rows[0].vac, incomerA: p?.incomerA ?? null });
      if (site.trafoLvM && !sv && !flowGaps.some((g) => g.key === "trafoCableMm2")) flowGaps.push({ text: "Kabel trafo ke ACDB: arusnya di luar tabel, pilih ukuran dan jumlahnya", key: "trafoCableMm2" });
      nodes.push({ id: `acdb-${k}`, parent: `tr-${k}`, kind: "acdb", label: `ACDB-${k + 1}`, panel: k, ...acdbBus, feed: sv ? cableFeed(`Kabel trafo ke ACDB-${k + 1}`, sv.cable, sv.lengthM, sv.runs, sv.izA) : link("Sambungan trafo", site.trafoLvM ? "Kabel belum dipilih" : "Panjang kabel belum diisi") });
      inverters(k, `acdb-${k}`);
    });
    if (!site.trafoLvM) { flowGaps.push({ text: "Panjang kabel tiap trafo ke ACDB", key: "trafoLvM" }); assumed.push("Panjang kabel trafo ke ACDB belum diisi: arus hubung singkat dihitung tanpa kabel itu."); }
  } else {
    const trafo = !!(site.trafoKva && uk), plnOnly = !trafo && !!site.iscKa;
    nodes.push({ id: "mv", parent: "source", kind: "mv", label: plnOnly ? "Jaringan PLN" : "Sisi 20 kV", feed: plnOnly ? link("Jaringan", "") : grid });
    if (trafo) {
      nodes.push({ id: "tr", parent: "mv", kind: "trafo", label: "Sekunder trafo", feed: trafoFeed(site.trafoKva!, "Trafo") });
      trafoNotes();
      const t = IEC_AC_CABLES.find((x) => x.label === site.trafoCableMm2), m = site.trafoCableM, runs = site.trafoCableRuns ?? 1;
      const f = t && m ? cableFeed("Kabel trafo ke LVMDP", t, m, runs, runs * t.ampacityA * acFactors(t, d.config, runs).total) : link("Sambungan trafo", "Kabel belum diisi");
      // Left out, the voltage would look better than it is; the fault current only larger.
      if (!(t && m)) { flowGaps.push({ text: "Kabel trafo ke LVMDP: ukuran dan panjang", key: t ? "trafoCableM" : "trafoCableMm2" }); assumed.push("Kabel trafo ke LVMDP belum diisi: arus hubung singkat dihitung tanpa kabel itu, lebih besar dari sebenarnya."); }
      nodes.push({ id: "main", parent: "tr", kind: "main", label: "LVMDP", ...bus(site.lvmdpIcuKa, site.lvmdpIcwKa, site.lvmdpBusA), feed: f });
    } else {
      const lf = site.iscKa ? gridZ(volts, { ka: site.iscKa, xr, c: 1 })! : ZERO(), sc = site.iscKa ? gridZ(volts, { ka: site.iscKa, xr })! : ZERO();
      nodes.push({ id: "main", parent: "mv", kind: "main", label: "LVMDP", ...bus(site.lvmdpIcuKa, site.lvmdpIcwKa, site.lvmdpBusA), feed: { kind: "grid", name: "Sambungan PLN", detail: site.iscKa ? `Arus hubung singkat ${num(site.iscKa, 1)} kA` : "Data belum ada", r: lf.r, x: lf.x, sc, loop: sc } });
      if (plnOnly) assumed.push(`Tanpa data trafo: impedansi sumber diambil dari arus hubung singkat PLN${xr === undefined ? ", dianggap seluruhnya reaktansi" : ""}.`);
      else { const g: Gap = { text: "Data trafo, atau arus hubung singkat dari PLN", key: site.trafoKva ? "trafoUkPct" : "trafoKva" }; flowGaps.push(g); scGaps.push(g); }
    }
    // What PLN says about the connection point goes before the transformer calculation, as on the protection screen.
    if (trafo && site.iscKa) {
      const sc = gridZ(volts, { ka: site.iscKa, xr })!;
      for (const n of nodes) if (n.feed) n.feed.sc = n.id === "tr" ? sc : n.id === "main" || n.id === "mv" ? ZERO() : n.feed.sc;
      assumed.push("Arus hubung singkat PLN diisi: dipakai sebagai nilai di trafo dan LVMDP, data trafo hanya untuk aliran daya.");
    }
    const first = rows[0], p = protection(d, rows, 0), m = site.lvmdpM ?? mainRouteM(d);
    service = serviceFor(d, { m, amps: rows.reduce((a, r) => a + r.ibA, 0), threePhase: first.threePhase, vac: first.vac, incomerA: p?.incomerA ?? null });
    if (!m) flowGaps.push({ text: "Panjang kabel ACDB ke LVMDP", key: "lvmdpM" });
    else if (!service) flowGaps.push({ text: "Kabel ACDB ke LVMDP di luar daftar kabel: perpendek jalur atau bagi panel", key: "lvmdpM" });
    if (!m) scGaps.push({ text: "Panjang kabel ACDB ke LVMDP", key: "lvmdpM" });
    nodes.push({ id: "acdb-0", parent: "main", kind: "acdb", label: "ACDB", panel: 0, ...acdbBus, feed: service ? cableFeed("Kabel ACDB ke LVMDP", service.cable, service.lengthM, service.runs, service.izA) : link("Kabel ACDB ke LVMDP", "Panjang belum diisi") });
    if (service) nodes.at(-1)!.feed!.detail = `${serviceText(service)}, ${num(service.lengthM, 1)} m`;
    inverters(0, "acdb-0");
    pcc = mvMeter && trafo ? "mv" : "main"; loadAt = "main";
  }
  return { nodes, volts, pcc, loadAt, many, rows, cable, service, flowGaps, scGaps, assumed: [...new Set(assumed)] };
}

/** Impedance from the source to a node, the way the load flow sees it. */
export function zTo(net: Network, id: string): Z {
  let z = ZERO();
  for (let n = net.nodes.find((x) => x.id === id); n?.feed; n = net.nodes.find((x) => x.id === n!.parent)) z = c(z.r + n.feed.r, z.x + n.feed.x);
  return z;
}
