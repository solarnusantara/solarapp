// The grid study of a design: load flow per operating case, fault currents at every bus and harmonics at the point
// of connection. Pure: everything comes in, nothing is read or saved here.
import type { StudioDesign } from "../design";
import { beside, num } from "../format";
import type { SavedLayout } from "../../engine/layoutStore";
import { loadOf, type LoadChoice } from "../load";
import { STUDY_GROUPS, type Gap, type SiteData, type SiteKey } from "../siteData";
import { faultsOf, inverterFaultA } from "./fault";
import { checkInputs, mvaOf, need, orderSpans, resolve, type Loads, type NetSite, type Resolved, type Span } from "./inputs";
import { stepped, worstOver, type HarmonicIn, type Harmonics, type Order } from "./harmonics";
import { CAP_TOL, C_MAX, C_MAX_MV, LV_XR_HIGH, LV_XR_LOW, MIN_METER_H, MV_CAP_MVA, TDD_MAX_PCT, THDV_MAX_PCT, VH_MAX_PCT, V_MAX_PCT, V_MIN_PCT } from "./limits";
import { loadFlow, type LfNode } from "./loadflow";
import { buildNetwork, networksOf, zTo, type GridNode, type Network } from "./network";
import { gridZ, type ScBus, type Z } from "./short";
import { atMost, fingerprint, within, worstOf, type Basis, type Verdict } from "./verdict";

export type CaseId = "puncak" | "siang" | "sepi" | "normal" | "ekspor";
/** `low`: the source voltage and capacitor shown for the case; every case is judged at all of them. */
export const CASES: Array<{ id: CaseId; label: string; short: string; load: "peakKw" | "dayMinKw" | "dayKw"; pv: boolean; low?: boolean }> = [
  { id: "puncak", label: "PLTS mati, beban puncak", short: "Beban puncak", load: "peakKw", pv: false, low: true },
  { id: "siang", label: "PLTS penuh, beban siang terendah", short: "Siang sepi", load: "dayMinKw", pv: true },
  { id: "sepi", label: "PLTS mati, beban siang terendah", short: "Sepi tanpa PLTS", load: "dayMinKw", pv: false },
  { id: "normal", label: "PLTS penuh, beban normal", short: "Siang normal", load: "dayKw", pv: true },
  { id: "ekspor", label: "Dengan batas ekspor, beban siang terendah", short: "Batas ekspor", load: "dayMinKw", pv: true },
];

/** A source or load beside the inverters on one bus, such as a battery. Positive `pKw` and `qKvar` give to the bus. */
export interface Extra { id: string; label: string; bus: string; pKw: number | Partial<Record<CaseId, number>>; qKvar?: number; faultA?: number; harmonicsA?: Record<number, number> }
export interface StudyInput { design: StudioDesign; site?: SiteData; load?: LoadChoice | null; acCableId?: string; extra?: Extra[] }

export interface BusResult { vPct: number; amps: number; /** Positive: from the source towards this node. */ p: number; q: number; lossKw: number; loadingPct: number | null; busbarPct: number | null }
export interface Flow { buses: Map<string, BusResult>; /** Positive: bought from PLN. */ exchangeKw: number; invKw: number; loadKw: number; lossKw: number; converged: boolean; /** Past the export limit although the inverters are turned down, kW. */ overKw: number }
/** The hardest one node sees in a case, over every reading of the supply and the load, both source voltages and the capacitor off and on. */
export interface Range { vMin: number; vMax: number; loadingPct: number | null; busbarPct: number | null }
export interface CaseResult { id: CaseId; label: string; short: string; flow: Flow | null; range: Map<string, Range> | null; converged: boolean; missing: Gap[] }
export type Check = "vHigh" | "vLow" | "load" | "busbar" | "icu" | "icw" | "ipk" | "cap" | "conv" | "export";
export interface Finding { node: string; check: Check; text: string; bad: boolean; /** The case it is found in; none for a fault. */ when?: CaseId }
/** TDD against each of the two currents, since the regulation does not say which is meant; `worstPct` is the larger
 * of the rows, and `by` says which current and capacitor state give it. */
export interface Tdd { worstPct: number | null; by: string; rows: Array<{ label: string; pct: number | null }> }

export interface Study {
  /** The same network with another X/R beside PLN's low voltage current; null when that ratio is known. */ again: (net: Network, xr: number) => Network | null;
  net: Network; /** Every way the supply can be; `net` is the first. */ nets: Network[]; /** The site data with refused values taken out. */ site: SiteData; loads: Loads; cases: CaseResult[]; findings: Finding[];
  /** Which statement gives each node its largest fault current. */ from: Map<string, string>;
  /** Everything still unknown anywhere. While there is any, nothing can be signed. */ open: Gap[];
  /** What this study leaves to others, and what to watch beside its figures. */ notCovered: string[]; warnings: string[];
  /** Short circuit power at the point of connection, the low end, kVA. */ pccKva: number | null;
  sc: Map<string, ScBus> | null; scMissing: Gap[];
  /** Fault currents on the 20 kV side, kA, and the short circuit power there, MVA. */ mvKa: number | null; mvMva: number | null;
  harm: Harmonics | null; harmMissing: Gap[]; /** Only the total distortion is known, which bounds nothing. */ thdOnly: { thdPct: number } | null;
  /** Demand current the harmonics are judged against: the smaller of load and plant, which is the harder. */ ilA: number;
  /** The one result for the total current distortion, which screen and sheet both print. */ tdd: Tdd;
  assumed: string[];
  /** Everything each kind of result still lacks or assumes: no result of that kind is a pass while any is left. */ basis: { flow: Basis; fault: Basis; harm: Basis };
  /** False while the inverters' share of a fault is unknown: the currents are then only a lower bound. */ scComplete: boolean;
  /** What a sign-off covers, the sign-off that still holds, and whether an older one has lapsed. */ key: string; signed: SiteData["engSign"] | null; lapsed: boolean;
}

/** What somebody typed and what the meter file says, both ends of each. */
export const loadsOf = (site: SiteData, load: LoadChoice | null | undefined): Loads => resolve(site, load).loads;
const ends = (s: Span) => [...new Set([s.low, s.high])];
const LOAD_GAP = { peakKw: { text: "Beban puncak pelanggan", key: "loadPeakKw" }, dayMinKw: { text: "Beban siang terendah", key: "loadDayMinKw" }, dayKw: { text: "Beban siang normal", key: "loadNormalKw" } } as const;

const SQ3 = Math.sqrt(3);
const unique = (l: Gap[]) => l.filter((g, i) => l.findIndex((x) => x.text === g.text) === i);

/** A flow, and where X/R is not known also the one at the ratio that moves the voltage furthest: with the size of the
 * impedance fixed, P·R + Q·X is largest where X/R is that of the power itself. */
function hardest(again: Study["again"], net: Network, run: (n: Network) => Flow): Flow[] {
  const first = run(net);
  if (!net.corner.lvKa) return [first];
  const through = net.nodes.filter((n) => n.parent === "mv").map((n) => first.buses.get(n.id)!);
  const at = through.map((b) => b.q / b.p).filter((k) => k > LV_XR_LOW && k < LV_XR_HIGH);
  return [first, ...at.flatMap((xr) => again(net, xr) ?? []).map(run)];
}

/** The impedance up to a node as the largest fault current takes it. */
function faultZ(net: Network, id: string): Z {
  let z = { r: 0, x: 0 };
  for (let n = net.nodes.find((x) => x.id === id); n?.feed; n = net.nodes.find((x) => x.id === n!.parent)) z = { r: z.r + n.feed.sc.r, x: z.x + n.feed.sc.x };
  return z;
}

/** The networks seen for harmonics where a capacitor resonates hardest, over every network from the weakest to the
 * strongest that any figure allows, whatever each came from: every strength (size of the impedance) with every X/R
 * between those of the corners, X/R beside PLN's low voltage current as far as it is open. With several transformers nobody says where the capacitor
 * stands, so it is judged at the 20 kV busbar and at each panel. */
function resonant(nets: Network[], r: Resolved, given: HarmonicIn[], stepsKvar: number[]): Array<{ in: HarmonicIn; from: string }> {
  const net = nets[0], places = [net.loadAt, ...(net.many ? net.nodes.filter((n) => n.kind === "acdb").map((n) => n.id) : [])];
  return places.flatMap((place) => {
    const points = nets.flatMap((n) => {
      const z = zTo(n, place), { lvKa, xr } = n.corner;
      // The calculation also allows what its fault current amounts to, which is the form PLN states a network in and a
      // little stronger than the impedance the load flow takes.
      if (!lvKa) return [z, faultZ(n, place)];
      if (!r.xrOpen || !lvKa || n.many) return [z];
      const own = gridZ(n.volts, { ka: lvKa, xr })!;
      return Array.from({ length: 17 }, (_, i) => {
        const p = gridZ(n.volts, { ka: lvKa, xr: LV_XR_LOW * (LV_XR_HIGH / LV_XR_LOW) ** (i / 16) })!;
        return { r: z.r - own.r + p.r, x: z.x - own.x + p.x };
      });
    });
    const size = points.map((p) => Math.hypot(p.r, p.x)), angle = points.map((p) => Math.atan2(p.x, p.r)), a = Math.min(...angle), b = Math.max(...angle);
    const region = [Math.min(...size), Math.max(...size)].flatMap((z) => Array.from({ length: 33 }, (_, i) => ({ r: z * Math.cos(a + ((b - a) * i) / 32), x: z * Math.sin(a + ((b - a) * i) / 32) })));
    // What stands between the capacitor and the point of connection is the same in every one of them.
    const first = zTo(net, place), pcc = zTo(net, net.pcc), less = { r: first.r - pcc.r, x: first.x - pcc.x }, xs = region.map((p) => p.x);
    return worstOver(region, less, given[0], stepsKvar).map((z) => ({
      from: `jaringan dalam rentang angka yang diketahui (X ${num(z.x * 1000, 2)} mΩ, X/R ${z.r > 0 ? num(z.x / z.r, 1) : "tak terhingga"})${net.many && place !== net.loadAt ? `, kapasitor di ${net.nodes.find((n) => n.id === place)!.label}` : ""}`,
      in: { ...given[0], z: { r: z.r - less.r, x: z.x - less.x }, capZ: z, xs: [Math.min(...xs), Math.max(...xs)] },
    }));
  });
}
/** `resolve` has refused any power factor outside its field. */
export const tanOf = (pf: number) => Math.tan(Math.acos(pf));

/** Active and reactive power of each inverter at full output; reactive positive when it is taken from the grid. */
export function inverterPower(net: Network, site: NetSite): Array<{ node: string; p: number; q: number }> {
  const pf = site.invPf ?? 1, giving = !!site.invPfMode?.startsWith("Memberi");
  return net.rows.map((r) => {
    // An inverter gives at most its own rating, what its modules can deliver, and its datasheet current.
    const rated = Math.min(r.inverter.ratedPowerKw, r.dcKwp), most = r.ibFromDatasheet ? (SQ3 * net.volts * r.ibA) / 1000 : Infinity, p = Math.min(rated, most * pf);
    return { node: `inv-${r.index}`, p, q: (giving ? -1 : 1) * p * tanOf(pf) };
  });
}

export interface SolveIn { id?: CaseId; loadKw: number; loadPf: number; /** What all inverters together give, shared by their size. */ invKw?: number; /** Most that may leave. */ limitKw?: number; /** Capacitor switched in, kvar at nominal voltage. */ capKvar?: number; /** Source voltage, percent. */ sourcePct?: number; extra?: Extra[] }
/** One load flow. */
export function solve(net: Network, site: NetSite, o: SolveIn): Flow {
  // An hour asked for more than the inverters can give gets what they can.
  const units = inverterPower(net, site), full = units.reduce((a, u) => a + u.p, 0), asked = o.invKw === undefined ? full : Math.min(full, Math.max(0, o.invKw));
  const run = (share: number): Flow => {
    const at = new Map<string, { p: number; q: number }>(), put = (id: string, p: number, q: number) => { const x = at.get(id) ?? { p: 0, q: 0 }; at.set(id, { p: x.p + p, q: x.q + q }); };
    put(net.loadAt, o.loadKw, o.loadKw * tanOf(o.loadPf));
    for (const u of units) put(u.node, -u.p * share, u.q * share);
    for (const e of o.extra ?? []) put(e.bus, -(typeof e.pKw === "number" ? e.pKw : (o.id && e.pKw[o.id]) ?? 0), -(e.qKvar ?? 0));
    // A capacitor is a susceptance: what it gives goes with the square of the voltage.
    const nodes: LfNode[] = net.nodes.map((n) => ({ id: n.id, parent: n.parent, feed: n.feed, ...at.get(n.id), ...(o.capKvar && n.id === net.loadAt ? { b: (o.capKvar * 1000) / net.volts ** 2 } : {}) }));
    const r = loadFlow(nodes, net.volts * ((o.sourcePct ?? site.sourcePct ?? 100) / 100));
    const buses = new Map<string, BusResult>();
    for (const n of net.nodes) {
      const b = r.buses.get(n.id)!, f = n.feed;
      // A cable by its carrying capacity, a transformer by its rated current.
      const amp = f?.amp ?? (f?.kva ? (f.kva * 1000) / (SQ3 * net.volts) : 0), loadingPct = amp ? (b.amps / amp) * 100 : null;
      // Everything that flows into the busbar, or out of it, whichever is more.
      let busbarPct: number | null = null;
      if (n.busbarA) {
        const kids = net.nodes.filter((x) => x.parent === n.id).map((x) => ({ p: r.buses.get(x.id)!.p, amps: r.buses.get(x.id)!.amps * (x.feed?.boost ?? 1) })), own = at.get(n.id);
        const ownA = own ? (Math.hypot(own.p, own.q) * 1000) / (SQ3 * b.v) : 0;
        const into = (b.p >= 0 ? b.amps : 0) + kids.filter((x) => x.p < 0).reduce((a, x) => a + x.amps, 0) + (own && own.p < 0 ? ownA : 0);
        const out = (b.p < 0 ? b.amps : 0) + kids.filter((x) => x.p >= 0).reduce((a, x) => a + x.amps, 0) + (own && own.p >= 0 ? ownA : 0);
        busbarPct = (Math.max(into, out) / n.busbarA) * 100;
      }
      buses.set(n.id, { vPct: (b.v / net.volts) * 100, amps: b.amps, p: b.p, q: b.q, lossKw: b.lossKw, loadingPct, busbarPct });
    }
    return { buses, exchangeKw: r.buses.get(net.pcc)!.p, invKw: full * share, loadKw: o.loadKw, lossKw: r.lossKw, converged: r.converged, overKw: 0 };
  };
  let share = full > 0 ? asked / full : 0, flow = run(share);
  // Turn the inverters down until no more than allowed leaves at the point of connection.
  if (o.limitKw !== undefined && -flow.exchangeKw > o.limitKw + 0.01 && share > 0) {
    let lo = 0, hi = share;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (-run(mid).exchangeKw > o.limitKw) hi = mid; else lo = mid; }
    flow = run(lo);
  }
  // Another source beside the inverters counts too.
  // Half a kilowatt is the slack of the limiter's own iteration.
  if (o.limitKw !== undefined) flow.overKw = Math.max(0, -flow.exchangeKw - o.limitKw - 0.5);
  return flow;
}

const most = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b));
function rangeOf(flows: Flow[]): Map<string, Range> {
  const out = new Map<string, Range>();
  for (const f of flows) for (const [id, b] of f.buses) {
    const r = out.get(id);
    out.set(id, r ? { vMin: Math.min(r.vMin, b.vPct), vMax: Math.max(r.vMax, b.vPct), loadingPct: most(r.loadingPct, b.loadingPct), busbarPct: most(r.busbarPct, b.busbarPct) } : { vMin: b.vPct, vMax: b.vPct, loadingPct: b.loadingPct, busbarPct: b.busbarPct });
  }
  return out;
}

export const voltVerdict = (r: Range | undefined, basis: Basis): Verdict => (r ? worstOf([within(r.vMin, V_MIN_PCT, V_MAX_PCT, basis), within(r.vMax, V_MIN_PCT, V_MAX_PCT, basis)]) : "belum");
/** A case passes when every voltage, cable, transformer and busbar does; a flow that did not settle does not pass. */
export function caseVerdict(c: CaseResult, basis: Basis): Verdict {
  if (!c.range) return "belum";
  if (!c.converged || c.flow!.overKw > 0) return "gagal";
  return worstOf([...c.range.values()].flatMap((r) => [voltVerdict(r, basis), ...(r.loadingPct === null ? [] : [atMost(r.loadingPct, 100, basis)]), ...(r.busbarPct === null ? [] : [atMost(r.busbarPct, 100, basis)])]));
}
/** A panel stands the fault only if its breakers can break it and its busbar carries it, thermally and at the peak. */
export const faultVerdict = (n: GridNode, bus: ScBus | undefined, basis: Basis): Verdict => worstOf([atMost(bus?.ik3, n.icuKa, basis), atMost(bus?.ik3, n.icwKa, basis), atMost(bus?.ip, n.ipkKa, basis)]);
export const orderVerdict = (o: Order, basis: Basis): Verdict => (o.resonant ? "gagal" : worstOf([atMost(o.pct, o.limitPct, basis), atMost(o.vPct, VH_MAX_PCT, basis)]));
/** The two totals of the harmonics. */
export const totalVerdicts = (s: Study): { tdd: Verdict; thdv: Verdict } => (s.harm?.resonant ? { tdd: "gagal", thdv: "gagal" } : { tdd: atMost(s.tdd.worstPct, TDD_MAX_PCT, s.basis.harm), thdv: atMost(s.harm?.thdvPct, THDV_MAX_PCT, s.basis.harm) });

/** What in one case passes a limit or a rating. */
export function findingsOf(net: Network, c: CaseResult): Finding[] {
  const out: Finding[] = [], when = c.short.toLowerCase(), add = (node: string, check: Check, text: string) => out.push({ node, check, bad: true, when: c.id, text: `${text} (${when})` });
  for (const n of net.nodes) {
    const r = c.range?.get(n.id);
    if (!r) continue;
    if (r.vMax > V_MAX_PCT + 1e-9) add(n.id, "vHigh", `Tegangan ${n.label} ${beside(r.vMax, 1, V_MAX_PCT)} %, di atas ${V_MAX_PCT} %`);
    if (r.vMin < V_MIN_PCT - 1e-9) add(n.id, "vLow", `Tegangan ${n.label} ${beside(r.vMin, 1, V_MIN_PCT)} %, di bawah ${V_MIN_PCT} %`);
    if (r.loadingPct !== null && r.loadingPct > 100) add(n.id, "load", `${n.feed!.name} terbebani ${beside(r.loadingPct, 0, 100)} %`);
    if (r.busbarPct !== null && r.busbarPct > 100) add(n.id, "busbar", `Busbar ${n.label} terbebani ${beside(r.busbarPct, 0, 100)} %`);
  }
  if (c.flow && c.flow.overKw > 0) add(net.pcc, "export", `Ekspor ${num(-c.flow.exchangeKw, 0)} kW tetap melewati batas walau inverter diturunkan`);
  if (c.range && !c.converged) add("source", "conv", "Perhitungan tidak konvergen, periksa beban dan ukuran kabel");
  return out;
}

/** Every typed value the study reads; a sign-off lapses when any of them changes. */
const keys = (): SiteKey[] => [...STUDY_GROUPS.flatMap((g) => g.fields.map((f) => f.key)), "trafoKva", "trafoUkPct", "iscKa", "gridSkMva", "iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "meter", "lvmdpM", "lvmdpBusA", "earthing", "exportKw", "uvV", "ovV", "ufHz", "ofHz"];

export function study(o: StudyInput): Study | null {
  const raw = o.site ?? o.design.site, r = resolve(raw, o.load), site = r.site, nets = networksOf(o.design, r, o.acCableId);
  if (!nets) return null;
  const net = nets[0], loads = r.loads, assumed = [...nets.flatMap((n) => n.assumed), ...r.notes], pf = site.invPf;
  const flowGaps = unique(nets.flatMap((n) => n.flowGaps)), scGaps = unique(nets.flatMap((n) => n.scGaps));
  const pfGap: Gap[] = need(site, "loadPf");
  if (pf === undefined) assumed.push("Faktor daya inverter belum diisi: dihitung cos φ 1,00.");
  else if (pf < 1 && !site.invPfMode) assumed.push("Arah daya reaktif inverter belum dipilih: dianggap menyerap.");
  if (!site.sourcePct || !site.sourceMinPct) assumed.push("Tegangan sumber yang belum diisi dianggap 100 % dari nominal.");
  assumed.push("Tiap kasus dinilai pada tegangan sumber tertinggi dan terendah.", "PLTS penuh = daya AC nominal tiap inverter, paling besar sebesar daya DC-nya.");
  if (o.load && (raw.loadDayMinKw === undefined || raw.loadNormalKw === undefined) && o.load.dayMinKw !== undefined) assumed.push("Beban siang dari data meter: terendah dan rata-rata antara pukul 08.00 dan 16.00.");
  if (o.load && o.load.measured < MIN_METER_H) assumed.push(`Data meter hanya ${num(o.load.measured, 0)} jam terukur, kurang dari ${num(MIN_METER_H, 0)} jam: hanya dipakai kalau memperberat hasil, tidak mengisi isian kosong.`);
  if (site.capKvar) assumed.push(`Kapasitor bank dinilai mati dan hidup di tiap kasus, ukurannya boleh meleset ${CAP_TOL * 100} % (anggapan, bukan dari standar), sebagai suseptansi tetap.`);
  if (nets.length > 1) assumed.push("Data sumber yang lebih dari satu dihitung semuanya; tiap batas dinilai pada yang paling tidak menguntungkan.");
  for (const [name, s] of [["Beban puncak", loads.peakKw], ["Beban siang terendah", loads.dayMinKw], ["Beban siang normal", loads.dayKw]] as const)
    if (s && s.high > s.low) assumed.push(`${name}: ${num(s.low, 0)} kW (${s.lowFrom}) sampai ${num(s.high, 0)} kW (${s.highFrom}), keduanya dihitung.`);

  const sources = [...new Set([site.sourcePct ?? 100, site.sourceMinPct ?? 100])], caps = site.capKvar ? [0, site.capKvar * (1 + CAP_TOL)] : [0];
  const hi = Math.max(...sources), lo = Math.min(...sources);
  const cases: CaseResult[] = [], findings: Finding[] = [];
  const again: Study["again"] = (n, xr) => (r.xrOpen ? buildNetwork(o.design, site, { ...n.corner, xr }, o.acCableId) : null);
  for (const k of CASES) {
    const kw = loads[k.load];
    if (k.id === "ekspor" && site.exportKw === undefined) continue;
    const missing: Gap[] = [...flowGaps, ...(kw === undefined ? [LOAD_GAP[k.load]] : []), ...pfGap];
    let flow: Flow | null = null, all: Flow[] = [];
    if (!missing.length) {
      const at = (n: Network, loadKw: number, sourcePct: number, capKvar: number) => solve(n, n.site, { id: k.id, loadKw, loadPf: site.loadPf!, invKw: k.pv ? undefined : 0, limitKw: k.id === "ekspor" ? site.exportKw : undefined, capKvar, sourcePct, extra: o.extra });
      // Shown: the reading that is hardest for the point of the case, low load for a rise and high load for a drop.
      flow = at(net, k.pv ? kw!.low : kw!.high, k.low ? lo : hi, k.low ? 0 : site.capKvar ?? 0);
      all = [flow, ...nets.flatMap((n) => ends(kw!).flatMap((l) => sources.flatMap((s) => caps.flatMap((q) => hardest(again, n, (m) => at(m, l, s, q))))))];
    }
    const result: CaseResult = { id: k.id, label: k.label, short: k.short, flow, range: flow ? rangeOf(all) : null, converged: all.every((f) => f.converged), missing };
    if (flow) flow.overKw = Math.max(...all.map((f) => f.overKw));
    cases.push(result);
    findings.push(...findingsOf(net, result));
  }

  // Fault currents.
  const scMissing = [...scGaps], { sc, mvKa, from } = faultsOf(nets, r, (o.extra ?? []).reduce((a, e) => a + (e.faultA ?? 0), 0));
  if (!inverterFaultA(net, site)) assumed.push("Kontribusi inverter ke arus hubung singkat belum dihitung: isi arus hubung singkat maksimum inverter.");
  else if (new Set(net.rows.map((r) => r.inverter.id)).size > 1) assumed.push("Arus hubung singkat tipe inverter lain diskalakan menurut arus nominalnya.");
  const tn = !!site.earthing?.startsWith("TN");
  if (sc && !tn) { for (const b of sc.values()) b.ik1 = null; assumed.push(site.earthing ? `Sistem ${site.earthing}: arus gangguan satu fase tidak dihitung dari impedansi loop.` : "Sistem pembumian belum diisi: arus gangguan satu fase minimum belum dihitung."); }
  else if (sc) assumed.push("Arus satu fase minimum (IEC 60909): c = 0,95, loop fase dan PE pada suhu akhir gangguan (PVC 160 °C, XLPE 250 °C), jaringan di belakang trafo Dyn 2/3 dari Z1, tanpa inverter. Perlu daya hubung singkat jaringan.");
  // The high end of the grid, plus what the plant adds on that side.
  const mvMva = r.grid ? r.grid.high + mvaOf(sc?.get("mv")?.inverters ?? 0) : null;
  if (mvMva !== null && mvMva > MV_CAP_MVA) findings.push({ node: "mv", check: "cap", bad: true, text: `Daya hubung singkat di 20 kV ${beside(mvMva, 0, MV_CAP_MVA)} MVA termasuk kontribusi PLTS, di atas ${MV_CAP_MVA} MVA yang dibolehkan PC 3.2: cocokkan dengan PLN` });
  if (mvMva !== null) assumed.push("Daya hubung singkat di 20 kV sudah termasuk kontribusi arus gangguan PLTS. Studi satu fase ke tanah di simpul distribusi (PC 3.2) tidak dihitung: perlu ahli.");
  if (sc) for (const n of net.nodes) {
    const b = sc.get(n.id)!;
    if (!b.ik3 || !(n.kind === "main" || n.kind === "acdb")) continue;
    const over = (check: Check, value: number | null, limit: number | undefined, what: string) => { if (value !== null && limit && value > limit + 1e-9) findings.push({ node: n.id, check, bad: true, text: `Arus hubung singkat ${n.label} ${beside(value, 1, limit)} kA, di atas ${what} ${num(limit, 1)} kA` }); };
    over("icu", b.ik3, n.icuKa, "Icu pemutus"); over("icw", b.ik3, n.icwKa, "Icw busbar"); over("ipk", b.ip, n.ipkKa, "Ipk busbar (nilai puncak)");
  }

  // Harmonics, against the demand current that makes them look worst.
  const { orders, zero } = r.spectrum, ratedA = net.rows.map((x) => x.ibA), plantA = ratedA.reduce((a, b) => a + b, 0);
  // The lower peak makes the distortion look worst, and so does the smaller of load and plant as the base of TDD.
  const loadA = loads.peakKw !== undefined && site.loadPf ? (loads.peakKw.low * 1000) / (SQ3 * net.volts * site.loadPf) : null, ilA = Math.min(loadA ?? plantA, plantA);
  const extraH = (o.extra ?? []).flatMap((e) => (e.harmonicsA ? [e.harmonicsA] : []));
  // What is left out of the impedance moves a resonance and lowers a voltage distortion.
  const harmStart: Gap[] = [...flowGaps];
  if (loadA === null) harmStart.push(...(loads.peakKw === undefined ? [LOAD_GAP.peakKw] : pfGap));
  const atPcc = nets.map((n) => zTo(n, n.pcc)), known = !scGaps.length && atPcc.every((z) => Math.hypot(z.r, z.x) > 0);
  if (!known) harmStart.push({ text: "Impedansi jaringan di titik sambung", key: net.pcc === "mv" ? "skMaxMva" : scGaps[0]?.key ?? "trafoKva" });
  // Rounded: a bank has a whole number of steps. Zero or negative is refused by `resolve`.
  const n = Math.round(site.capSteps ?? 1), steps = site.capKvar ? Array.from({ length: n }, (_, i) => (site.capKvar! * (i + 1)) / n) : [];
  const given: HarmonicIn[] = nets.map((x, i) => ({ spectrum: orders, ratedA, extraA: extraH, ilA, volts: x.volts, z: known ? atPcc[i] : null, capZ: site.capKvar ? zTo(x, x.loadAt) : null }));
  // With a capacitor, a resonance can be worst between the ends of what is not known exactly.
  const between = known && steps.length ? resonant(nets, r, given, steps) : [];
  const harm = orders.size || extraH.length ? stepped([...given, ...between.map((b) => b.in)], steps) : null;
  const thdOnly = !orders.size && site.invThdPct !== undefined ? { thdPct: site.invThdPct } : null;
  // One worst harmonic current, over every capacitor state, against each of the two currents.
  const amps = harm?.tddPct != null ? (harm.tddPct * ilA) / 100 : null, against = (a: number | null) => (amps !== null && a ? (amps / a) * 100 : null);
  const rows = [{ name: "arus beban puncak", a: loadA }, { name: "arus nominal PLTS", a: plantA }].map((x) => ({ name: x.name, label: `Terhadap ${x.name}${x.a === null ? "" : ` ${num(x.a, 0)} A`}`, pct: against(x.a) }));
  const top = rows.reduce((a, r) => ((r.pct ?? -1) > (a.pct ?? -1) ? r : a)), cap = !site.capKvar ? "" : harm?.tddKvar ? `, kapasitor ${num(harm.tddKvar, 0)} kvar` : ", kapasitor mati";
  const by = !harm ? "" : harm.tddBy >= nets.length ? `, ${between[harm.tddBy - nets.length].from}` : nets.length > 1 ? `, ${nets[harm.tddBy].corner.from}` : "";
  const tdd: Tdd = { worstPct: top.pct, by: harm?.resonant ? "resonansi" : top.pct === null ? "" : `terhadap ${top.name}${cap}${by}`, rows: rows.map(({ label, pct }) => ({ label, pct })) };
  if (harm) {
    assumed.push("Arus harmonisa semua inverter dijumlah langsung (keadaan terburuk). Harmonisa beban dan yang sudah ada di jaringan tidak termasuk.");
    if (site.capKvar && net.many) assumed.push("Dengan beberapa trafo, letak kapasitor bank tidak disebut: harmonisa dihitung dengan kapasitor di sisi 20 kV dan di tiap panel ACDB, diambil yang terburuk.");
    assumed.push(`Titik sambung: ${net.pcc === "mv" ? "sisi 20 kV" : "LVMDP"}. TDD dihitung terhadap arus beban puncak dan arus nominal PLTS, dinilai yang terburuk; aturan tidak menetapkan yang mana.`);
  }

  // What each kind of result rests on.
  const checked = checkInputs(nets, r, { extra: o.extra, flow: cases.flatMap((c) => c.missing), harm: harmStart }), { harmMissing } = checked;
  const basis = { flow: checked.flow, fault: checked.fault, harm: checked.harm };
  // Which statement gave the hardest figure, said wherever there is more than one.
  if (nets.length > 1) for (const n of net.nodes) if ((n.kind === "main" || n.kind === "acdb") && from.has(n.id)) assumed.push(`Arus gangguan terbesar di ${n.label} dari ${from.get(n.id)}.`);
  const notCovered = [
    "Semua inverter dianggap memakai satu spektrum harmonisa.", "Trafo kedua yang paralel tidak dihitung.", "Sumbangan motor ke arus gangguan tidak dihitung.",
    "Arus gangguan satu fase minimum tidak dicocokkan dengan waktu putus pengaman.",
    ...(mvMva === null ? ["Batas 500 MVA di 20 kV tidak dinilai: daya hubung singkat di 20 kV tidak diketahui."] : []),
    ...(net.nodes.some((x) => x.feed?.kind === "trafo") ? [] : ["Beban trafo tidak dinilai: dayanya tidak diisi."]),
  ];
  const warnings = harm?.near.length ? [`Kapasitor bank bisa beresonansi di sekitar orde ${orderSpans(harm.near)}. Harmonisa dari beban pabrik tidak dihitung: minta ahli memeriksanya.`] : [];
  if (zero.size && orders.size) assumed.push(`Orde yang dinyatakan nol atau tidak terukur menurut laporan uji: ${orderSpans([...zero].filter((h) => !orders.has(h)))}.`);

  const low = sc && known ? Math.min(...nets.map((x, i) => { const z = atPcc[i]; return (x.volts ** 2 * C_MAX) / Math.hypot(z.r, z.x) / 1000; })) : null;
  // The short circuit ratio rests on the weakest the network can be, so it needs that figure.
  const pccKva = r.supply.least ? null : net.pcc === "mv" ? (r.grid ? r.grid.low * 1000 : null) : low;
  const base = { again, net, nets, site, loads, from, cases, findings, sc, scMissing, mvKa, mvMva, pccKva, harm, harmMissing, thdOnly, ilA, tdd, basis, notCovered, warnings, assumed: [...new Set(assumed)], scComplete: !!site.invFaultA };
  const key = fingerprint([net.nodes, net.volts, net.pcc, cases.map((c) => [c.id, c.flow, c.range]), sc, harm, base.assumed, keys().map((k) => raw[k] ?? null), loads]);
  const out: Study = { ...base, key, open: [], signed: null, lapsed: false };
  // One rule for signing: nothing anywhere in the study is still unknown.
  const all = [...basis.flow.gaps, ...basis.fault.gaps, ...basis.harm.gaps, ...checked.rating];
  out.open = all.filter((g, i) => all.findIndex((x) => x.text === g.text) === i);
  if (!out.open.length && unknown(out)) out.open = [{ text: "Ada hasil yang belum bisa dihitung" }];
  const sign = raw.engSign;
  return { ...out, signed: !out.open.length && sign?.key === key ? sign : null, lapsed: !!sign && sign.key !== key };
}

/** Whether any result of the study is worded as not yet computable. */
function unknown(s: Study): boolean {
  const total = totalVerdicts(s);
  return [...s.cases.map((c) => caseVerdict(c, s.basis.flow)), ...s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb").map((n) => faultVerdict(n, s.sc?.get(n.id), s.basis.fault)),
    ...(s.mvMva === null ? [] : [atMost(s.mvMva, MV_CAP_MVA, s.basis.fault)]), ...(s.harm?.orders.map((o) => orderVerdict(o, s.basis.harm)) ?? []), total.tdd, total.thdv].includes("belum");
}

/** The study of a stored project, the one call the screen, the sheets and the document list share. */
const seen = new WeakMap<StudioDesign, { layout: SavedLayout | null; study: Study | null }>();
/** The same design is asked by the screen, the sheets and the list of limits; it is worked out once. */
export function studyOf(design: StudioDesign, layout: SavedLayout | null): Study | null {
  const had = seen.get(design);
  if (had && had.layout === layout) return had.study;
  const made = study({ design, load: loadOf(layout) });
  seen.set(design, { layout, study: made });
  return made;
}

/** Twenty-four hours of one day. The flow shown is at the highest source voltage with the capacitor bank on; `range`
 * covers every reading of the supply, both source voltages and the capacitor, as the cases do. */
export function day(s: Study, site: SiteData, loadKw: number[], pvKw: number[], extra?: Extra[]): Array<Flow & { range: Map<string, Range> }> | null {
  if (s.nets.some((n) => n.flowGaps.length) || !site.loadPf) return null;
  const sources = [...new Set([site.sourcePct ?? 100, site.sourceMinPct ?? 100])], caps = site.capKvar ? [0, site.capKvar * (1 + CAP_TOL)] : [0];
  return loadKw.map((l, h) => {
    const at = (net: Network, sourcePct?: number, capKvar?: number) => solve(net, { ...net.site, ...(site as NetSite) }, { loadKw: l, loadPf: site.loadPf!, invKw: pvKw[h], limitKw: site.exportKw, capKvar, sourcePct, extra });
    const shown = at(s.net, undefined, site.capKvar), all = [shown, ...s.nets.flatMap((n) => sources.flatMap((v) => caps.flatMap((q) => hardest(s.again, n, (m) => at(m, v, q)))))];
    return { ...shown, converged: all.every((f) => f.converged), overKw: Math.max(...all.map((f) => f.overKw)), range: rangeOf(all) };
  });
}
