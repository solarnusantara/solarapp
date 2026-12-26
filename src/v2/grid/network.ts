// The radial network of the design: PLN, transformer, main panel, AC panels, inverters. Impedances are referred to
// the low voltage side. What was not given is left out and said so in `assumed`; what nothing can stand in for is a gap.
import { IEC_AC_CABLES, acFactors, type IecCableOption } from "../../electricalEngine";
import type { StudioDesign } from "../design";
import { incomerOf, inverterRows, mainRouteM, peSizeMm2, serviceFor, serviceText, type InverterRow, type ServiceCable } from "../electrical";
import { num } from "../format";
import type { Gap } from "../siteData";
import type { Corner, NetSite, Resolved } from "./inputs";
import { CABLE_TEMP, C_MAX_MV, X_OHM_PER_M } from "./limits";
import { gridZ, rAt, trafoZ, type Z } from "./short";

/** The medium voltage of the utility connection, only used to quote currents on that side. */
export const MV_VOLTS = 20000;
/** IEC 60076-1 preferred ratings, the series of sheet EL-001. */
export const TRAFO_KVA = [100, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300];

export interface Feed {
  kind: "grid" | "trafo" | "cable" | "link"; name: string; detail: string;
  /** Load flow, ohm per phase. */ r: number; x: number; boost?: number;
  /** Carrying capacity of a cable, A; rating of a transformer, kVA. */ amp?: number; kva?: number; ampNote?: string;
  /** For the largest fault current. */ sc: Z; /** For the smallest single phase one; absent when it cannot be followed past here. */ loop?: Z;
}
export interface GridNode {
  id: string; parent: string | null; kind: "source" | "mv" | "trafo" | "main" | "acdb" | "inverter"; label: string;
  panel?: number; inverter?: number; feed?: Feed;
  busbarA?: number; icuKa?: number; icwKa?: number; ipkKa?: number;
}
export interface Network {
  nodes: GridNode[]; volts: number; /** Node where PLN measures. */ pcc: string; /** Node the customer's load hangs on. */ loadAt: string; many: boolean;
  rows: InverterRow[]; cable: IecCableOption; service: ServiceCable | null;
  /** Gaps that stop the load flow, and the fault currents. */ flowGaps: Gap[]; scGaps: Gap[]; assumed: string[];
  /** Which statement about the supply this network is built on, and the values it was built from. */ corner: Corner; site: NetSite;
}

const c = (r: number, x: number): Z => ({ r, x });
const ZERO = () => c(0, 0);
/** A connection nothing is known about: no impedance, and no fault loop past it. */
const link = (name: string, detail: string): Feed => ({ kind: "link", name, detail, r: 0, x: 0, sc: ZERO() });

/** A run of `runs` equal cables, `m` metres, with its protective conductor. */
export function cableFeed(name: string, cable: IecCableOption, m: number, runs: number, amp: number): Feed {
  const s = cable.sizeMm2, mat = cable.material, t = CABLE_TEMP[mat], ohm = (mm2: number, temp: number) => (rAt(mat, mm2, temp) * m) / 1000 / runs, x = (X_OHM_PER_M * m) / runs;
  return { kind: "cable", name, detail: `${runs > 1 ? `${runs} × ` : ""}${cable.label}, ${num(m, 1)} m`, r: ohm(s, t.run), x, amp, sc: c(ohm(s, 20), x), loop: c(ohm(s, t.fault) + ohm(peSizeMm2(s), t.fault), 2 * x) };
}

/** Every way the network can be, the transformer calculation first. */
export function networksOf(d: StudioDesign, r: Resolved, acCableId?: string): Network[] | null {
  const all = r.corners.flatMap((c) => buildNetwork(d, r.site, c, acCableId) ?? []);
  return all.length ? all : null;
}

export function buildNetwork(d: StudioDesign, site: NetSite, corner: Corner, acCableId?: string): Network | null {
  const s = d.solution, rows = inverterRows(d);
  if (!s || !rows.length || !d.config) return null;
  const many = s.acPanels.length > 1, volts = rows[0].threePhase ? rows[0].vac : Math.round(rows[0].vac * Math.sqrt(3));
  const flowGaps: Gap[] = [], scGaps: Gap[] = [], assumed: string[] = [];
  const nodes: GridNode[] = [{ id: "source", parent: null, kind: "source", label: "Jaringan PLN" }];
  const cable = IEC_AC_CABLES.find((x) => x.id === acCableId) ?? s.acCable;
  const feeders = Math.max(1, ...s.acPanels.map((q) => q.units.length)), iz = cable.ampacityA * acFactors(cable, d.config, feeders).total;
  const mvMeter = !!site.meter?.startsWith("Tegangan menengah");
  // One phase inverters would load the phases unequally, which this balanced study cannot show.
  if (rows.some((r) => !r.threePhase)) for (const list of [flowGaps, scGaps]) list.push({ text: "Inverter 1 fase belum bisa dikaji di sini, serahkan ke ahli", to: "layout" });
  assumed.push("Beban dan inverter seimbang di tiga fase. Reaktansi kabel 0,08 mΩ/m, resistansi IEC 60228 pada suhu kerja kabel (PVC 70 °C, XLPE 90 °C) untuk aliran daya.");

  // The utility side, as far as the medium voltage busbar.
  // With PLN's own current the grid is inside that figure.
  const sk = corner.lvKa ? null : corner.sk, xr = site.gridXr;
  const grid: Feed = { kind: "grid", name: "Jaringan", detail: sk ? `${num(sk, 0)} MVA dari PLN` : "Impedansi belum diisi", r: 0, x: 0, sc: ZERO() };
  if (sk) {
    // The stated power holds with the voltage factor, so the impedance behind it does too.
    const lf = gridZ(volts, { mva: sk, xr, c: C_MAX_MV })!, low = gridZ(volts, { mva: sk, xr, c: 1 })!;
    // Behind a delta winding an earth fault sees the grid twice in three: no zero sequence gets through.
    Object.assign(grid, { r: lf.r, x: lf.x, sc: lf, loop: c((low.r * 2) / 3, (low.x * 2) / 3) });
    if (xr === undefined) assumed.push("X/R jaringan belum diisi: impedansi jaringan dianggap seluruhnya reaktansi.");
  }
  const pk = site.trafoPkKw, uk = site.trafoUkPct, tap = site.trafoTapPct ?? 0;
  const trafoFeed = (kva: number, name: string): Feed => {
    // The load flow takes the nameplate as it is; the correction K_T belongs to the fault current only.
    const z = trafoZ({ kva, ukPct: uk!, pkKw: pk, volts });
    return { kind: "trafo", name, detail: `${num(kva)} kVA, uk ${num(uk!, 2)} %${tap ? `, tap ${tap > 0 ? "+" : ""}${num(tap, 1)} %` : ""}`, r: z.plain.r, x: z.plain.x, boost: 1 + tap / 100, kva, sc: c(z.r, z.x), loop: z.plain };
  };
  /** The transformer replaced by the impedance PLN's current amounts to, keeping its tap and rating. */
  const said = (f: Feed): Feed => {
    if (!corner.lvKa) return f;
    const z = gridZ(volts, { ka: corner.lvKa, xr: corner.xr })!;
    return { ...f, r: z.r, x: z.x, sc: z, loop: undefined };
  };
  const trafoNotes = () => {
    if (!pk) assumed.push("Rugi beban trafo (Pk) belum diisi: resistansi trafo tidak dihitung, uk dianggap seluruhnya reaktansi.");
    assumed.push("Impedansi urutan nol trafo dianggap sama dengan urutan positif (belitan Dyn).");
    if (!sk && !corner.lvKa) assumed.push("Daya hubung singkat jaringan belum diisi: jaringan dianggap tak terbatas, arus hubung singkat lebih besar dari sebenarnya.");
  };

  const acdbBus = { icuKa: site.acdbIcuKa, icwKa: site.acdbIcwKa, ipkKa: site.acdbIpkKa, busbarA: site.acdbBusA };
  const inverters = (panel: number, parent: string) => {
    for (const r of rows.filter((x) => x.panel === panel)) {
      const n = r.index + 1;
      nodes.push({ id: `inv-${r.index}`, parent, kind: "inverter", label: r.label, panel, inverter: r.index, feed: cableFeed(`Kabel WA${n}`, cable, r.acLengthM, 1, iz) });
    }
  };
  const mainBus = { icuKa: site.lvmdpIcuKa, icwKa: site.lvmdpIcwKa, ipkKa: site.lvmdpIpkKa, busbarA: site.lvmdpBusA };
  let service: ServiceCable | null = null, pcc: string, loadAt: string;

  if (many) {
    nodes.push({ id: "mv", parent: "source", kind: "mv", label: "Titik sambung 20 kV", feed: grid });
    pcc = loadAt = "mv";
    // Without uk the loading can still be judged; voltages and fault currents cannot.
    if (!uk) { scGaps.push({ text: "Impedansi trafo (uk)", key: "trafoUkPct" }); assumed.push("Impedansi trafo belum diisi: tegangan dihitung tanpa trafo, hanya bebannya yang bisa dinilai."); }
    else trafoNotes();
    assumed.push("Beban pelanggan ditaruh di sisi 20 kV; kabel 20 kV antar trafo tidak dihitung.");
    if (site.trafoKva) assumed.push(`Semua trafo dianggap sama, ${num(site.trafoKva)} kVA.`);
    s.acPanels.forEach((q, k) => {
      const kva = site.trafoKva ?? TRAFO_KVA.find((x) => x >= (Math.sqrt(3) * volts * q.amps) / 1000) ?? TRAFO_KVA.at(-1)!;
      if (!site.trafoKva && uk) assumed.push(`Trafo TR${k + 1} memakai usulan ${num(kva)} kVA dari EL-001.`);
      nodes.push({ id: `tr-${k}`, parent: "mv", kind: "trafo", label: `Trafo TR${k + 1}`, panel: k, feed: said(uk ? trafoFeed(kva, `Trafo TR${k + 1}`) : { ...link(`Trafo TR${k + 1}`, "Data trafo belum ada"), kind: "trafo", kva }) });
            // The cable somebody picked, otherwise the one the current asks for.
      const own = IEC_AC_CABLES.find((x) => x.label === site.trafoCableMm2), n = site.trafoCableRuns ?? 1;
      const sv = !site.trafoLvM ? null : own ? { cable: own, lengthM: site.trafoLvM, runs: n, izA: n * own.ampacityA * acFactors(own, d.config!, n).total } : serviceFor(d, { m: site.trafoLvM, amps: q.amps, threePhase: rows[0].threePhase, vac: rows[0].vac, incomerA: incomerOf(rows, k) });
      if (site.trafoLvM && !sv && !flowGaps.some((g) => g.key === "trafoCableMm2")) flowGaps.push({ text: "Kabel trafo ke ACDB: arusnya di luar tabel, pilih ukuran dan jumlahnya", key: "trafoCableMm2" });
      nodes.push({ id: `acdb-${k}`, parent: `tr-${k}`, kind: "acdb", label: `ACDB-${k + 1}`, panel: k, ...acdbBus, feed: sv ? cableFeed(`Kabel trafo ke ACDB-${k + 1}`, sv.cable, sv.lengthM, sv.runs, sv.izA) : link("Sambungan trafo", site.trafoLvM ? "Kabel belum dipilih" : "Panjang kabel belum diisi") });
      inverters(k, `acdb-${k}`);
    });
    if (!site.trafoLvM) { flowGaps.push({ text: "Panjang kabel tiap trafo ke ACDB", key: "trafoLvM" }); assumed.push("Panjang kabel trafo ke ACDB belum diisi: arus hubung singkat dihitung tanpa kabel itu."); }
  } else {
    // A current read on the low voltage side is the connection's own; on the 20 kV side it is the grid strength above.
    const trafo = !!(site.trafoKva && uk), lvKa = corner.lvKa ?? undefined, plnOnly = !trafo && !!lvKa;
    nodes.push({ id: "mv", parent: "source", kind: "mv", label: plnOnly ? "Jaringan PLN" : "Sisi 20 kV", feed: lvKa ? link("Jaringan", "") : grid });
    if (trafo) {
      nodes.push({ id: "tr", parent: "mv", kind: "trafo", label: "Sekunder trafo", feed: said(trafoFeed(site.trafoKva!, "Trafo")) });
      trafoNotes();
      const t = IEC_AC_CABLES.find((x) => x.label === site.trafoCableMm2), m = site.trafoCableM, runs = site.trafoCableRuns ?? 1;
      const f = t && m ? cableFeed("Kabel trafo ke LVMDP", t, m, runs, runs * t.ampacityA * acFactors(t, d.config, runs).total) : link("Sambungan trafo", "Kabel belum diisi");
      // Left out, the voltage would look better than it is; the fault current only larger.
      if (!(t && m)) { flowGaps.push({ text: "Kabel trafo ke LVMDP: ukuran dan panjang", key: t ? "trafoCableM" : "trafoCableMm2" }); assumed.push("Kabel trafo ke LVMDP belum diisi: arus hubung singkat dihitung tanpa kabel itu, lebih besar dari sebenarnya."); }
      // PLN's figure is for the main panel, so the cable before it adds no impedance in that reading.
      nodes.push({ id: "main", parent: "tr", kind: "main", label: "LVMDP", ...mainBus, feed: lvKa && !corner.terminals ? { ...f, r: 0, x: 0, sc: ZERO(), loop: undefined } : f });
    } else {
      const z = lvKa ? gridZ(volts, { ka: lvKa, xr: corner.xr })! : ZERO();
      // Read at the terminals, the cable from there to the panel comes on top.
      const t = IEC_AC_CABLES.find((x) => x.label === site.trafoCableMm2), run = corner.terminals && t && site.trafoCableM ? cableFeed("", t, site.trafoCableM, site.trafoCableRuns ?? 1, 0) : null;
      if (corner.terminals && !run) {
        if (site.iscPoint) flowGaps.push({ text: "Kabel trafo ke LVMDP: ukuran dan panjang", key: t ? "trafoCableM" : "trafoCableMm2" });
        else assumed.push("Kabel trafo ke LVMDP belum diisi: arus PLN dianggap berlaku di LVMDP.");
      }
      const lf = { r: z.r + (run?.r ?? 0), x: z.x + (run?.x ?? 0) }, sc = { r: z.r + (run?.sc.r ?? 0), x: z.x + (run?.sc.x ?? 0) };
      // A transformer known by its kVA alone is still judged for loading.
      nodes.push({ id: "main", parent: "mv", kind: "main", label: "LVMDP", ...mainBus, feed: { ...(site.trafoKva ? { kind: "trafo" as const, kva: site.trafoKva, name: "Trafo" } : { kind: "grid" as const, name: "Sambungan PLN" }), detail: lvKa ? `Arus hubung singkat ${num(lvKa, 1)} kA` : "Data belum ada", r: lf.r, x: lf.x, sc } });
      if (plnOnly) assumed.push("Tanpa data trafo: impedansi sumber diambil dari arus hubung singkat PLN.");
      else { const g: Gap = { text: "Data trafo, atau arus hubung singkat dari PLN", key: site.trafoKva ? "trafoUkPct" : "trafoKva" }; flowGaps.push(g); scGaps.push(g); }
    }
    const first = rows[0], m = site.lvmdpM ?? mainRouteM(d);
    service = serviceFor(d, { m, amps: rows.reduce((a, r) => a + r.ibA, 0), threePhase: first.threePhase, vac: first.vac, incomerA: incomerOf(rows, 0) });
    if (!m) flowGaps.push({ text: "Panjang kabel ACDB ke LVMDP", key: "lvmdpM" });
    else if (!service) flowGaps.push({ text: "Kabel ACDB ke LVMDP di luar daftar kabel: perpendek jalur atau bagi panel", key: "lvmdpM" });
    if (!m) scGaps.push({ text: "Panjang kabel ACDB ke LVMDP", key: "lvmdpM" });
    nodes.push({ id: "acdb-0", parent: "main", kind: "acdb", label: "ACDB", panel: 0, ...acdbBus, feed: service ? cableFeed("Kabel ACDB ke LVMDP", service.cable, service.lengthM, service.runs, service.izA) : link("Kabel ACDB ke LVMDP", "Panjang belum diisi") });
    if (service) nodes.at(-1)!.feed!.detail = `${serviceText(service)}, ${num(service.lengthM, 1)} m`;
    inverters(0, "acdb-0");
    pcc = mvMeter && trafo ? "mv" : "main"; loadAt = "main";
  }
  return { nodes, volts, pcc, loadAt, many, rows, cable, service, flowGaps, scGaps, corner, site, assumed: [...new Set(assumed)] };
}

/** Impedance from the source to a node, the way the load flow sees it. */
export function zTo(net: Network, id: string): Z {
  let z = ZERO();
  for (let n = net.nodes.find((x) => x.id === id); n?.feed; n = net.nodes.find((x) => x.id === n!.parent)) z = c(z.r + n.feed.r, z.x + n.feed.x);
  return z;
}
