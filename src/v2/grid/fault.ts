// Fault currents of the network and what the breakers of a panel have to break. The study, the protection screen, the
// single line, the calculation sheet and the BoQ all read the duty from here, so there is one figure for it.
import type { StudioDesign } from "../design";
import { num } from "../format";
import { shortCircuit } from "../siteData";
import { checkInputs, kaOf, resolve, type NetSite, type Resolved } from "./inputs";
import { MV_VOLTS, networksOf, type Network } from "./network";
import { shortCircuits, type ScBus } from "./short";

/** Current of all inverters into a fault, A: what their datasheet says, scaled by rated current where types differ. */
export const inverterFaultA = (net: Network, site: NetSite): number => (site.invFaultA ? net.rows.reduce((a, r) => a + site.invFaultA! * (r.ibA / net.rows[0].ibA), 0) : 0);

/** `from`: the statement about the supply that gives each node its largest current. */
export interface Faults { sc: Map<string, ScBus> | null; mvKa: number | null; from: Map<string, string> }
/** Fault currents at every node over every reading of the supply: the largest three phase, the smallest one phase. */
export function faultsOf(nets: Network[], r: Resolved, moreA = 0): Faults {
  const from = new Map<string, string>(), first = nets[0];
  if (first.scGaps.length) return { sc: null, mvKa: null, from };
  const sc = new Map<string, ScBus>();
  for (const net of nets) {
    for (const [id, b] of shortCircuits(net.nodes.map((n) => ({ id: n.id, parent: n.parent, max: n.feed?.sc, loop: n.feed?.loop })), net.volts, inverterFaultA(net, r.site) + moreA)) {
      const was = sc.get(id), larger = !was || (b.ik3 ?? -1) > (was.ik3 ?? -1), top = larger ? b : was;
      const ik1 = [was?.ik1, b.ik1].filter((x): x is number => !!x), ip = [was?.ip, b.ip].filter((x): x is number => x !== null && x !== undefined);
      sc.set(id, { ...top, ik1: ik1.length ? Math.min(...ik1) : null, ip: ip.length ? Math.max(...ip) : null });
      if (larger && b.ik3 !== null) from.set(id, net.corner.from);
    }
  }
  // The 20 kV bus was worked out as seen from the low voltage side; its currents are given at its own voltage here,
  // and only when the utility said how strong the network is. No fault loop of one phase there.
  const mv = sc.get("mv"), mvKa = mv && r.grid ? kaOf(r.grid.high) : null, ratio = first.volts / MV_VOLTS;
  if (mv) Object.assign(mv, { ik1: null, ip: null, inverters: mv.inverters * ratio, grid: mvKa, ik3: mvKa === null ? null : mvKa + mv.inverters * ratio });
  if (mvKa !== null) from.set("mv", r.grid!.highFrom);
  return { sc, mvKa, from };
}

/** `firm`: computed by the study from complete data. Otherwise an estimate, and never a pass. */
export interface Duty { ka: number; firm: boolean; from: string }
const cache = new WeakMap<StudioDesign, Map<number | undefined, Duty | null>>();

/** What the breakers of one AC panel must be able to break, the high end of every source; no panel named: the hardest. */
export function dutyOf(d: StudioDesign, panel?: number, volts = 400): Duty | null {
  let by = cache.get(d);
  if (!by) cache.set(d, (by = new Map()));
  if (by.has(panel)) return by.get(panel)!;
  const r = resolve(d.site), site = r.site, nets = networksOf(d, r), sc = nets && faultsOf(nets, r).sc;
  const all = sc ? nets![0].nodes.filter((n) => n.kind === "acdb" && (panel === undefined || n.panel === panel)).flatMap((n) => sc.get(n.id)?.ik3 ?? []) : [];
  // The estimate without a study takes the larger of PLN's figure and the transformer's.
  const rough = [site, { ...site, iscKa: undefined, iscMaxKa: undefined, iscMinKa: undefined }].flatMap((x) => shortCircuit(x, nets?.[0].volts ?? volts) ?? []).sort((a, b) => b.ka - a.ka)[0], firm = !!nets && !checkInputs(nets, r).fault.gaps.length;
  // A current whose side nobody said may be for this one: it counts if it is the larger.
  const unsaid = r.supply.unsidedKa;
  const out: Duty | null = all.length ? { ka: Math.max(unsaid, ...all), firm, from: "Kajian PLN, di busbar ACDB" }
    : rough ? { ka: rough.ka, firm: false, from: rough.from === "PLN" ? "Perkiraan: arus dari PLN" : `Perkiraan di terminal trafo ${num(site.trafoKva)} kVA, uk ${num(site.trafoUkPct, 2)} %` } : null;
  by.set(panel, out);
  return out;
}

/** The rating to buy, in the words every list uses. */
export const icuText = (duty: Duty | null): string => (duty ? `Icu ≥ ${num(Math.ceil(duty.ka * 10 - 1e-9) / 10, 1)} kA${duty.firm ? "" : " (perkiraan)"}` : "Icu menunggu data PLN");
