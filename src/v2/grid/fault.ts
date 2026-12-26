// Fault currents of the network and what the breakers of a panel have to break. The study, the protection screen, the
// single line, the calculation sheet and the BoQ all read the duty from here, so there is one figure for it.
import type { StudioDesign } from "../design";
import { num } from "../format";
import { GROUPS, filled, shortCircuit, type Gap, type SiteData, type SiteKey } from "../siteData";
import { MV_VOLTS, buildNetwork, gridMva, type Network } from "./network";
import { shortCircuits, type ScBus } from "./short";

export const labelOf = (key: SiteKey): string => GROUPS.flatMap((g) => g.fields).find((f) => f.key === key)!.label;
/** A gap for each of these fields nobody filled. */
export const need = (site: SiteData, ...keys: SiteKey[]): Gap[] => keys.filter((k) => !filled(site, k)).map((k) => ({ text: labelOf(k), key: k }));

/** What the impedances rest on: left out, any of them is an assumption. */
export function impedanceNeeds(net: Network, site: SiteData): Gap[] {
  // A supply without a transformer of its own is described by the utility's current alone.
  if (!net.many && !net.nodes.some((n) => n.kind === "trafo")) return need(site, "gridXr");
  const strength: Gap[] = gridMva(site) ? [] : [{ text: "Daya hubung singkat jaringan, atau arus hubung singkat PLN di 20 kV", key: "gridSkMva" }];
  return [...strength, ...need(site, "gridXr", ...(net.many ? ["trafoKva" as const] : []), "trafoUkPct", "trafoPkKw", "trafoTapPct", "trafoCableMm2", "trafoCableRuns", net.many ? "trafoLvM" : "trafoCableM")];
}

/** Current of all inverters into a fault, A: what their datasheet says, scaled by rated current where types differ. */
export const inverterFaultA = (net: Network, site: SiteData): number => (site.invFaultA ? net.rows.reduce((a, r) => a + site.invFaultA! * (r.ibA / net.rows[0].ibA), 0) : 0);

/** Fault currents at every node, or null while something stops them; `mvKa` on the 20 kV side. */
export function faultsOf(net: Network, site: SiteData, moreA = 0): { sc: Map<string, ScBus> | null; mvKa: number | null } {
  if (net.scGaps.length) return { sc: null, mvKa: null };
  const sc = shortCircuits(net.nodes.map((n) => ({ id: n.id, parent: n.parent, max: n.feed?.sc, loop: n.feed?.loop })), net.volts, inverterFaultA(net, site) + moreA);
  // The 20 kV bus was worked out as seen from the low voltage side; its currents are given at its own voltage here,
  // and only when the utility said how strong the network is. No fault loop of one phase there.
  const mv = sc.get("mv"), mva = gridMva(site), ratio = net.volts / MV_VOLTS, mvKa = mv && mva ? (mva * 1000) / (Math.sqrt(3) * MV_VOLTS) : null;
  if (mv) Object.assign(mv, { ik1: null, ip: null, inverters: mv.inverters * ratio, grid: mvKa, ik3: mvKa === null ? null : mvKa + mv.inverters * ratio });
  return { sc, mvKa };
}

/** `firm`: computed by the study from complete data. Otherwise an estimate, and never a pass. */
export interface Duty { ka: number; firm: boolean; from: string }
const cache = new WeakMap<StudioDesign, Map<number | undefined, Duty | null>>();

/** What the breakers of one AC panel must be able to break; no panel named: the hardest of all. */
export function dutyOf(d: StudioDesign, panel?: number, volts = 400): Duty | null {
  let by = cache.get(d);
  if (!by) cache.set(d, (by = new Map()));
  if (by.has(panel)) return by.get(panel)!;
  const site = d.site, net = buildNetwork(d, site), sc = net && faultsOf(net, site).sc;
  const all = sc ? net!.nodes.filter((n) => n.kind === "acdb" && (panel === undefined || n.panel === panel)).flatMap((n) => sc.get(n.id)?.ik3 ?? []) : [];
  const rough = shortCircuit(site, net?.volts ?? volts);
  const out: Duty | null = all.length ? { ka: Math.max(...all), firm: ![...impedanceNeeds(net!, site), ...need(site, "invFaultA")].length, from: "Kajian PLN, di busbar ACDB" }
    : rough ? { ka: rough.ka, firm: false, from: rough.from === "PLN" ? "Perkiraan: arus dari PLN" : `Perkiraan di terminal trafo ${num(site.trafoKva)} kVA, uk ${num(site.trafoUkPct, 2)} %` } : null;
  by.set(panel, out);
  return out;
}

/** The rating to buy, in the words every list uses. */
export const icuText = (duty: Duty | null): string => (duty ? `Icu ≥ ${num(Math.ceil(duty.ka * 10 - 1e-9) / 10, 1)} kA${duty.firm ? "" : " (perkiraan)"}` : "Icu menunggu data PLN");
