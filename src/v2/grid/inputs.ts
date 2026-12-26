// The one check of everything the study was told: what is missing and what contradicts something else. Its result is
// the Basis every verdict takes, so nothing that rests on an open point can be worded as a pass.
import { beside, num } from "../format";
import { GROUPS, ISC_LV, ISC_MV, filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import { parseSpectrum, rss } from "./harmonics";
import { gridMva, mvaOf, type Network } from "./network";
import { shortCircuits } from "./short";
import { basisOf, type Basis } from "./verdict";
import type { Extra, Loads } from "./study";

/** How far two sources of one quantity may differ before they count as a contradiction, percent. */
export const AGREE_PCT = 10;
export const labelOf = (key: SiteKey): string => GROUPS.flatMap((g) => g.fields).find((f) => f.key === key)!.label;
/** A gap for each of these fields nobody filled. */
export const need = (site: SiteData, ...keys: SiteKey[]): Gap[] => keys.filter((k) => !filled(site, k)).map((k) => ({ text: labelOf(k), key: k }));
const clash = (key: SiteKey, text: string): Gap => ({ key, clash: true, text: `Bertentangan: ${text}` });
const apart = (a: number, b: number) => Math.abs(a - b) > (Math.max(a, b) * AGREE_PCT) / 100;

/** What the impedances rest on: left out, any of them is an assumption. */
export function impedanceNeeds(net: Network, site: SiteData): Gap[] {
  // A supply without a transformer of its own is described by the utility's current alone.
  if (!net.many && !net.nodes.some((n) => n.feed?.kind === "trafo")) return need(site, "gridXr");
  const strength: Gap[] = gridMva(site) ? [] : [{ text: "Daya hubung singkat jaringan, atau arus hubung singkat PLN di 20 kV", key: "gridSkMva" }];
  return [...strength, ...need(site, "gridXr", ...(net.many ? ["trafoKva" as const] : []), "trafoUkPct", "trafoPkKw", "trafoTapPct", "trafoCableMm2", "trafoCableRuns", net.many ? "trafoLvM" : "trafoCableM")];
}

/** Two statements about the network itself that cannot both be true. */
function networkClashes(net: Network, site: SiteData): Gap[] {
  const out: Gap[] = [];
  if (site.iscKa && !site.iscKaAt) out.push({ text: "Level tegangan arus hubung singkat dari PLN", key: "iscKaAt" });
  if (site.gridSkMva && site.iscKa && site.iscKaAt === ISC_MV && apart(site.gridSkMva, mvaOf(site.iscKa))) out.push(clash("gridSkMva", `daya hubung singkat ${num(site.gridSkMva, 0)} MVA dan arus PLN ${num(site.iscKa, 1)} kA di 20 kV (${num(mvaOf(site.iscKa), 0)} MVA), selisih lebih dari ${AGREE_PCT} %`));
  // PLN's current on the low voltage side against what transformer, grid and cable give between them.
  if (site.iscKa && site.iscKaAt === ISC_LV && site.trafoUkPct && net.nodes.some((n) => n.feed?.kind === "trafo")) {
    const sc = shortCircuits(net.nodes.map((n) => ({ id: n.id, parent: n.parent, max: n.feed?.sc })), net.volts);
    const at = (kinds: string[]) => net.nodes.filter((n) => kinds.includes(n.kind)).flatMap((n) => sc.get(n.id)!.grid ?? []);
    const most = Math.max(...at(["trafo"])), least = Math.min(...at(["main", "acdb"]));
    // Without the grid strength the transformer figure is only the upper end.
    if (site.iscKa > most * (1 + AGREE_PCT / 100) || (gridMva(site) && site.iscKa < least * (1 - AGREE_PCT / 100)))
      out.push(clash("iscKa", `arus PLN ${num(site.iscKa, 1)} kA di tegangan rendah, sedangkan trafo, jaringan dan kabel memberi ${num(least, 1)} sampai ${num(most, 1)} kA`));
  }
  return out;
}

const spans = (orders: number[]) => orders.reduce<number[][]>((a, h) => { const last = a.at(-1); if (last && h === last[1] + 1) last[1] = h; else a.push([h, h]); return a; }, []).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");

/** Every order from 2 to 50 has a limit: each is given, or declared zero or not measurable. */
function spectrumGaps(site: SiteData): Gap[] {
  const { orders, zero, bad } = parseSpectrum(site.harmSpectrum ?? ""), gap = (text: string): Gap => ({ text, key: "harmSpectrum" });
  if (bad.length) return [gap(`Spektrum tidak terbaca: ${bad.slice(0, 3).join(", ")}`)];
  if (!orders.size) return [gap("Spektrum arus harmonisa inverter")];
  const out: Gap[] = [], left = Array.from({ length: 49 }, (_, i) => i + 2).filter((h) => !orders.has(h) && !zero.has(h)), sum = rss([...orders.values()]), thd = site.invThdPct;
  if (left.length) out.push(gap(`Spektrum belum memuat orde ${spans(left)} (tulis nilainya, atau mis. 14-50=0 kalau laporan uji menyatakan nol)`));
  if (!sum) out.push(gap("Spektrum seluruhnya nol"));
  else if (thd !== undefined && Math.abs(sum - thd) > Math.max(0.1, (thd * AGREE_PCT) / 100)) out.push(clash("harmSpectrum", `jumlah spektrum ${beside(sum, 2, thd)} % ${sum < thd ? "di bawah" : "di atas"} THDi ${num(thd, 2)} %`));
  if (!site.harmSource) out.push({ text: "Sumber spektrum harmonisa", key: "harmSource" });
  return out;
}

export interface Inputs { site: SiteData; loads: Loads; extra?: Extra[]; /** What the calculation itself could not start without. */ flow?: Gap[]; harm?: Gap[] }
export interface Checked { flow: Basis; fault: Basis; harm: Basis; /** Why the harmonics are not complete, for their own list. */ harmMissing: Gap[] }

export function checkInputs(net: Network, { site, loads, extra = [], flow = [], harm = [] }: Inputs): Checked {
  for (const e of extra) if (!net.nodes.some((n) => n.id === e.bus)) throw new Error(`Sumber ${e.label}: busbar ${e.bus} tidak ada di jaringan`);
  const shared = [...networkClashes(net, site), ...impedanceNeeds(net, site)], pf = site.invPf, capStep = site.capKvar ? need(site, "capSteps") : [];
  const order: Gap[] = [];
  const { peakKw, dayKw, dayMinKw } = loads, over = (a?: number, b?: number) => a !== undefined && b !== undefined && a > b * (1 + AGREE_PCT / 100);
  if (over(dayKw, peakKw) || over(dayMinKw, peakKw)) order.push(clash("loadPeakKw", `beban siang lebih besar dari beban puncak ${num(peakKw!, 0)} kW`));
  if (over(dayMinKw, dayKw)) order.push(clash("loadDayMinKw", "beban siang terendah lebih besar dari beban siang normal"));
  const source: Gap[] = site.sourcePct && site.sourceMinPct && site.sourceMinPct > site.sourcePct ? [clash("sourceMinPct", "tegangan sumber terendah di atas yang tertinggi")] : [];
  const rated = net.rows[0].ibA, weak: Gap[] = site.invFaultA && site.invFaultA < rated ? [clash("invFaultA", `arus hubung singkat inverter ${num(site.invFaultA, 1)} A di bawah arus nominalnya ${num(rated, 1)} A`)] : [];
  const harmMissing: Gap[] = [...harm, ...spectrumGaps(site), ...extra.flatMap((e) => {
    const h = e.harmonicsA, full = h && Array.from({ length: 49 }, (_, i) => h[i + 2]).every((v) => v !== undefined && v >= 0) && rss(Object.values(h)) > 0;
    return full ? [] : [{ text: `Spektrum arus ${e.label}, tiap orde 2 sampai 50` }];
  })];
  return {
    harmMissing,
    flow: basisOf([...shared, ...source, ...order, ...flow, ...need(site, "sourcePct", "sourceMinPct", "invPf", ...(pf !== undefined && pf < 1 ? ["invPfMode" as const] : []), "acdbBusA", ...(net.many ? [] : ["lvmdpBusA" as const])), ...capStep]),
    fault: basisOf([...shared, ...weak, ...net.scGaps, ...need(site, "invFaultA"), ...extra.filter((e) => e.faultA === undefined).map((e) => ({ text: `Arus hubung singkat ${e.label}` }))]),
    harm: basisOf([...shared, ...order, ...harmMissing, ...capStep]),
  };
}
