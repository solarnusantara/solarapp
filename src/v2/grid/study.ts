// The grid study of a design: load flow per operating case, fault currents at every bus and harmonics at the point
// of connection. Pure: everything comes in, nothing is read or saved here.
import type { StudioDesign } from "../design";
import { num } from "../format";
import type { SavedLayout } from "../../engine/layoutStore";
import { loadOf, type LoadChoice } from "../load";
import type { Gap, SiteData } from "../siteData";
import { harmonics, parseSpectrum, type Harmonics } from "./harmonics";
import { V_MAX_PCT, V_MIN_PCT } from "./limits";
import { loadFlow, type LfNode } from "./loadflow";
import { MV_VOLTS, buildNetwork, zTo, type GridNode, type Network } from "./network";
import { shortCircuits, type ScBus } from "./short";
import { atMost, fingerprint, worstOf, type Verdict } from "./verdict";

export type CaseId = "puncak" | "siang" | "normal" | "ekspor";
export const CASES: Array<{ id: CaseId; label: string; short: string; load: "peakKw" | "dayMinKw" | "dayKw"; pv: boolean }> = [
  { id: "puncak", label: "PLTS mati, beban puncak", short: "Beban puncak", load: "peakKw", pv: false },
  { id: "siang", label: "PLTS penuh, beban siang terendah", short: "Siang sepi", load: "dayMinKw", pv: true },
  { id: "normal", label: "PLTS penuh, beban normal", short: "Siang normal", load: "dayKw", pv: true },
  { id: "ekspor", label: "Dengan batas ekspor, beban siang terendah", short: "Batas ekspor", load: "dayMinKw", pv: true },
];

/** A source or load beside the inverters on one bus, such as a battery. Positive `pKw` and `qKvar` give to the bus. */
export interface Extra { id: string; label: string; bus: string; pKw: number | Partial<Record<CaseId, number>>; qKvar?: number; faultA?: number; harmonicsA?: Record<number, number> }
export interface StudyInput { design: StudioDesign; site?: SiteData; load?: LoadChoice | null; acCableId?: string; extra?: Extra[] }

export interface BusResult { vPct: number; amps: number; /** Positive: from the source towards this node. */ p: number; q: number; lossKw: number; loadingPct: number | null; busbarPct: number | null }
export interface Flow { buses: Map<string, BusResult>; /** Positive: bought from PLN. */ exchangeKw: number; invKw: number; loadKw: number; lossKw: number; converged: boolean }
export interface CaseResult { id: CaseId; label: string; short: string; flow: Flow | null; missing: Gap[] }
export interface Finding { node: string; text: string; bad: boolean }
export interface Study {
  net: Network; cases: CaseResult[]; findings: Finding[];
  sc: Map<string, ScBus> | null; scMissing: Gap[];
  /** Fault currents on the 20 kV side, kA. */ mvKa: number | null;
  harm: Harmonics | null; harmMissing: Gap[]; /** Only the total distortion is known: the most the TDD can be. */ thdOnly: { thdPct: number; tddMaxPct: number | null } | null; ilA: number | null;
  assumed: string[];
  /** False while the inverters' share of a fault is unknown: the currents are then only a lower bound. */ scComplete: boolean;
  /** What a sign-off covers, the sign-off that still holds, and whether an older one has lapsed. */ key: string; signed: SiteData["engSign"] | null; lapsed: boolean;
}

export interface Loads { peakKw?: number; dayMinKw?: number; dayKw?: number }
/** What somebody typed goes before what the meter file says. */
export const loadsOf = (site: SiteData, load: LoadChoice | null | undefined): Loads => ({ peakKw: site.loadPeakKw ?? load?.peakKw, dayMinKw: site.loadDayMinKw ?? load?.dayMinKw, dayKw: site.loadNormalKw ?? load?.dayKw });
const LOAD_GAP = { peakKw: { text: "Beban puncak pelanggan", key: "loadPeakKw" }, dayMinKw: { text: "Beban siang terendah", key: "loadDayMinKw" }, dayKw: { text: "Beban siang normal", key: "loadNormalKw" } } as const;

const SQ3 = Math.sqrt(3);
export const tanOf = (pf: number) => Math.tan(Math.acos(Math.min(1, Math.max(0.1, pf))));

/** Active and reactive power of each inverter at full output; reactive positive when it is taken from the grid. */
export function inverterPower(net: Network, site: SiteData): Array<{ node: string; p: number; q: number }> {
  const pf = site.invPf ?? 1, giving = !!site.invPfMode?.startsWith("Memberi");
  return net.rows.map((r) => {
    const rated = Math.min(r.inverter.ratedPowerKw, r.dcKwp), most = r.ibFromDatasheet ? (SQ3 * net.volts * r.ibA) / 1000 : Infinity, p = Math.min(rated, most * pf);
    return { node: `inv-${r.index}`, p, q: (giving ? -1 : 1) * p * tanOf(pf) };
  });
}

/** One load flow. `invKw`: what all inverters together give, shared by their size; `limitKw`: most that may leave. */
export function solve(net: Network, site: SiteData, o: { id?: CaseId; loadKw: number; loadPf: number; invKw?: number; limitKw?: number; capacitor?: boolean; extra?: Extra[] }): Flow {
  const units = inverterPower(net, site), full = units.reduce((a, u) => a + u.p, 0), asked = o.invKw === undefined ? full : Math.min(full, Math.max(0, o.invKw));
  const run = (share: number): Flow => {
    const at = new Map<string, { p: number; q: number }>(), put = (id: string, p: number, q: number) => { const x = at.get(id) ?? { p: 0, q: 0 }; at.set(id, { p: x.p + p, q: x.q + q }); };
    put(net.loadAt, o.loadKw, o.loadKw * tanOf(o.loadPf));
    // The capacitor bank is switched by its own controller: counted at the peak load only.
    if (o.capacitor && site.capKvar) put(net.loadAt, 0, -site.capKvar);
    for (const u of units) put(u.node, -u.p * share, u.q * share);
    for (const e of o.extra ?? []) put(e.bus, -(typeof e.pKw === "number" ? e.pKw : (o.id && e.pKw[o.id]) ?? 0), -(e.qKvar ?? 0));
    const nodes: LfNode[] = net.nodes.map((n) => ({ id: n.id, parent: n.parent, feed: n.feed, ...at.get(n.id) }));
    const r = loadFlow(nodes, net.volts * ((site.sourcePct ?? 100) / 100));
    const buses = new Map<string, BusResult>();
    for (const n of net.nodes) {
      const b = r.buses.get(n.id)!, f = n.feed;
      const loadingPct = f?.amp ? (b.amps / f.amp) * 100 : f?.kva ? (Math.hypot(b.p, b.q) / f.kva) * 100 : null;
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
    return { buses, exchangeKw: r.buses.get(net.pcc)!.p, invKw: full * share, loadKw: o.loadKw, lossKw: r.lossKw, converged: r.converged };
  };
  let share = full > 0 ? asked / full : 0, flow = run(share);
  // Turn the inverters down until no more than allowed leaves at the point of connection.
  if (o.limitKw !== undefined && -flow.exchangeKw > o.limitKw + 0.01 && share > 0) {
    let lo = 0, hi = share;
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (-run(mid).exchangeKw > o.limitKw) hi = mid; else lo = mid; }
    flow = run(lo);
  }
  return flow;
}

const nameOf = (n: GridNode) => n.label;
/** A panel stands the fault only if its breakers can break it and its busbar carries it, each rating that is given. */
export const faultVerdict = (n: GridNode, ik3: number | null | undefined, complete: boolean): Verdict => worstOf([atMost(ik3, n.icuKa, complete), ...(n.icwKa ? [atMost(ik3, n.icwKa, complete)] : [])]);
/** What in one load flow passes a limit or a rating. */
export function findingsOf(net: Network, flow: Flow, when: string): Finding[] {
  const out: Finding[] = [];
  for (const n of net.nodes) {
    const b = flow.buses.get(n.id)!;
    if (b.vPct > V_MAX_PCT + 1e-9) out.push({ node: n.id, bad: true, text: `Tegangan ${nameOf(n)} ${num(b.vPct, 1)} %, di atas ${V_MAX_PCT} % (${when})` });
    if (b.vPct < V_MIN_PCT - 1e-9) out.push({ node: n.id, bad: true, text: `Tegangan ${nameOf(n)} ${num(b.vPct, 1)} %, di bawah ${V_MIN_PCT} % (${when})` });
    if (b.loadingPct !== null && b.loadingPct > 100) out.push({ node: n.id, bad: true, text: `${n.feed!.name} terbebani ${num(b.loadingPct)} % (${when})` });
    if (b.busbarPct !== null && b.busbarPct > 100) out.push({ node: n.id, bad: true, text: `Busbar ${nameOf(n)} terbebani ${num(b.busbarPct)} % (${when})` });
  }
  if (!flow.converged) out.push({ node: "source", bad: true, text: `Perhitungan tidak konvergen (${when}): periksa beban dan ukuran kabel` });
  return out;
}

export function study(o: StudyInput): Study | null {
  const site = o.site ?? o.design.site, net = buildNetwork(o.design, site, o.acCableId);
  if (!net) return null;
  const loads = loadsOf(site, o.load), pfGap: Gap[] = site.loadPf ? [] : [{ text: "Faktor daya beban", key: "loadPf" }], assumed = [...net.assumed];
  const pf = site.invPf;
  if (pf === undefined) assumed.push("Faktor daya inverter belum diisi: dihitung cos φ 1,00.");
  else if (pf < 1 && !site.invPfMode) assumed.push("Arah daya reaktif inverter belum dipilih: dianggap menyerap.");
  if (!site.sourcePct) assumed.push("Tegangan sumber tanpa beban dianggap 100 % dari nominal.");
  assumed.push("PLTS penuh = daya AC nominal tiap inverter, paling besar sebesar daya DC-nya.");
  if (o.load && (site.loadDayMinKw === undefined || site.loadNormalKw === undefined) && o.load.dayMinKw !== undefined) assumed.push("Beban siang dari data meter: terendah dan rata-rata antara pukul 08.00 dan 16.00.");
  if (site.capKvar) assumed.push("Kapasitor bank dihitung aktif hanya pada kasus beban puncak.");

  const cases: CaseResult[] = [], findings: Finding[] = [];
  for (const k of CASES) {
    const kw = loads[k.load];
    if (k.id === "ekspor" && site.exportKw === undefined) continue;
    const missing: Gap[] = [...net.flowGaps, ...(kw === undefined ? [LOAD_GAP[k.load]] : []), ...pfGap];
    const flow = missing.length ? null : solve(net, site, { id: k.id, loadKw: kw!, loadPf: site.loadPf!, invKw: k.pv ? undefined : 0, limitKw: k.id === "ekspor" ? site.exportKw : undefined, capacitor: k.id === "puncak", extra: o.extra });
    cases.push({ id: k.id, label: k.label, short: k.short, flow, missing });
    if (flow) findings.push(...findingsOf(net, flow, k.short.toLowerCase()));
  }

  // Fault currents. The inverters add what their datasheet says, scaled by rated current where types differ.
  const scMissing = [...net.scGaps];
  const faultA = (site.invFaultA ? net.rows.reduce((a, r) => a + site.invFaultA! * (r.ibA / net.rows[0].ibA), 0) : 0) + (o.extra ?? []).reduce((a, e) => a + (e.faultA ?? 0), 0);
  if (!site.invFaultA) assumed.push("Kontribusi inverter ke arus hubung singkat belum dihitung: isi arus hubung singkat maksimum inverter.");
  else if (new Set(net.rows.map((r) => r.inverter.id)).size > 1) assumed.push("Arus hubung singkat tipe inverter lain diskalakan menurut arus nominalnya.");
  const sc = scMissing.length ? null : shortCircuits(net.nodes.map((n) => ({ id: n.id, parent: n.parent, max: n.feed?.sc, loop: n.feed?.loop })), net.volts, faultA);
  const tn = !!site.earthing?.startsWith("TN");
  if (sc && !tn) { for (const b of sc.values()) b.ik1 = null; assumed.push(site.earthing ? `Sistem ${site.earthing}: arus gangguan satu fase tidak dihitung dari impedansi loop.` : "Sistem pembumian belum diisi: arus gangguan satu fase minimum belum dihitung."); }
  else if (sc) assumed.push("Arus satu fase minimum: loop fase dan PE pada 70 °C, c = 0,95, tanpa kontribusi inverter.");
  // The 20 kV bus was worked out as seen from the low voltage side; its currents are given at its own voltage here,
  // and only when the utility said how strong the network is. No fault loop of one phase there.
  const zMv = sc?.get("mv"), ratio = net.volts / MV_VOLTS, mvKa = zMv?.ik3 && site.gridSkMva ? zMv.ik3 * ratio : null;
  if (zMv) Object.assign(zMv, { ik3: mvKa, ik1: null, grid: zMv.grid === null || mvKa === null ? null : zMv.grid * ratio, inverters: zMv.inverters * ratio });
  if (sc) for (const n of net.nodes) {
    const b = sc.get(n.id)!;
    if (!b.ik3 || !(n.kind === "main" || n.kind === "acdb")) continue;
    if (atMost(b.ik3, n.icuKa) === "gagal") findings.push({ node: n.id, bad: true, text: `Arus hubung singkat ${n.label} ${num(b.ik3, 1)} kA, di atas Icu pemutus ${num(n.icuKa!, 1)} kA` });
    if (atMost(b.ik3, n.icwKa) === "gagal") findings.push({ node: n.id, bad: true, text: `Arus hubung singkat ${n.label} ${num(b.ik3, 1)} kA, di atas ketahanan busbar ${num(n.icwKa!, 1)} kA` });
  }

  // Harmonics. The demand current is the customer's peak, or the plant's own current where that is larger.
  const { orders, bad } = parseSpectrum(site.harmSpectrum ?? ""), ratedA = net.rows.map((r) => r.ibA), plantA = ratedA.reduce((a, b) => a + b, 0);
  const loadA = loads.peakKw !== undefined && site.loadPf ? (loads.peakKw * 1000) / (SQ3 * net.volts * site.loadPf) : null, ilA = loadA === null ? null : Math.max(loadA, plantA);
  const extraH = (o.extra ?? []).flatMap((e) => (e.harmonicsA ? [e.harmonicsA] : []));
  const harmMissing: Gap[] = [];
  if (!orders.size && !extraH.length) harmMissing.push({ text: "Spektrum arus harmonisa inverter", key: "harmSpectrum" });
  if (bad.length) harmMissing.push({ text: `Spektrum tidak terbaca: ${bad.slice(0, 3).join(", ")}`, key: "harmSpectrum" });
  if (orders.size && !site.harmSource) harmMissing.push({ text: "Sumber spektrum harmonisa", key: "harmSource" });
  if (ilA === null) harmMissing.push(loads.peakKw === undefined ? LOAD_GAP.peakKw : pfGap[0]);
  const zPcc = zTo(net, net.pcc), known = !net.scGaps.length && Math.hypot(zPcc.r, zPcc.x) > 0;
  if (!known) harmMissing.push({ text: "Impedansi jaringan di titik sambung", key: net.pcc === "mv" ? "gridSkMva" : net.scGaps[0]?.key ?? "trafoKva" });
  const harm = orders.size || extraH.length ? harmonics({ spectrum: orders, ratedA, extraA: extraH, ilA, volts: net.volts, z: known ? zPcc : null, capKvar: site.capKvar, capZ: site.capKvar && !net.many ? zTo(net, net.loadAt) : null }) : null;
  const thdOnly = !orders.size && site.invThdPct !== undefined ? { thdPct: site.invThdPct, tddMaxPct: ilA ? (site.invThdPct * plantA) / ilA : null } : null;
  if (harm) {
    assumed.push("Arus harmonisa semua inverter dijumlah langsung (keadaan terburuk). Harmonisa beban dan yang sudah ada di jaringan tidak termasuk.");
    assumed.push(`Titik sambung: ${net.pcc === "mv" ? "sisi 20 kV" : "LVMDP"}. IL = arus beban puncak, atau arus nominal PLTS bila lebih besar.`);
  }
  const out = { net, cases, findings, sc, scMissing, mvKa, harm, harmMissing, thdOnly, ilA, assumed: [...new Set(assumed)], scComplete: !!site.invFaultA };
  const key = fingerprint([net.nodes, net.volts, net.pcc, cases.map((c) => c.flow && [c.id, c.flow]), sc, harm, out.assumed, site.harmSource, site.rideThrough, site.uvV, site.ovV, site.ufHz, site.ofHz]), sign = site.engSign;
  return { ...out, key, signed: sign?.key === key ? sign : null, lapsed: !!sign && sign.key !== key };
}

/** The study of a stored project, the one call the screen, the sheets and the document list share. */
export const studyOf = (design: StudioDesign, layout: SavedLayout | null): Study | null => study({ design, load: loadOf(layout) });

/** Twenty-four load flows of one day. `loadKw` and `pvKw` are hour by hour. */
export function day(s: Study, site: SiteData, loadKw: number[], pvKw: number[], extra?: Extra[]): Flow[] | null {
  if (s.net.flowGaps.length || !site.loadPf) return null;
  return loadKw.map((l, h) => solve(s.net, site, { loadKw: l, loadPf: site.loadPf!, invKw: pvKw[h], limitKw: site.exportKw, extra }));
}
