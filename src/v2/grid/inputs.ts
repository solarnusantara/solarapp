// The one reading of what the study was told. `resolve` turns it into ranges and network corners: wherever a quantity
// has two sources, both ends are kept, and the calculation is typed so that it cannot read one of them by itself.
// `checkInputs` collects what is missing or contradicts, and is the only source of the Basis every verdict takes.
import { beside, num } from "../format";
import type { LoadChoice } from "../load";
import { AT_LVMDP, AT_TERMINALS, GROUPS, PERCENT, STUDY_GROUPS, filled, type Gap, type SiteData, type SiteKey } from "../siteData";
import { parseSpectrum, rss } from "./harmonics";
import { LOAD_SLACK_KW, LV_XR_HIGH, LV_XR_LOW, MIN_METER_H, THD_LEAST_PCT, pkBand } from "./limits";
import type { Network } from "./network";
import { kaOf, mvaOf, readSupply, type Supply } from "./supply";
import { shortCircuits } from "./short";
import { basisOf, type Basis } from "./verdict";
import type { Extra } from "./study";

/** How far two sources of one quantity may differ before they count as a contradiction, percent. */
export const AGREE_PCT = 10;
export { kaOf, mvaOf };
export const labelOf = (key: SiteKey): string => GROUPS.flatMap((g) => g.fields).find((f) => f.key === key)!.label;
/** A gap for each of these fields nobody filled. */
export const need = (site: SiteData, ...keys: SiteKey[]): Gap[] => keys.filter((k) => !filled(site, k)).map((k) => ({ text: labelOf(k), key: k }));
const clash = (key: SiteKey, text: string): Gap => ({ key, clash: true, text: `Bertentangan: ${text}` });
const apart = (a: number, b: number) => Math.abs(a - b) > (Math.max(a, b) * AGREE_PCT) / 100;

declare const sealed: unique symbol;
/** A quantity with every source it has: only its two ends exist, and only `resolve` makes one. */
export interface Span { low: number; high: number; lowFrom: string; highFrom: string; readonly [sealed]: true }
const span = (list: Array<[number | undefined, string]>): Span | undefined => {
  const l = list.filter((x): x is [number, string] => x[0] !== undefined).sort((a, b) => a[0] - b[0]);
  return l.length ? ({ low: l[0][0], lowFrom: l[0][1], high: l.at(-1)![0], highFrom: l.at(-1)![1] } as Span) : undefined;
};
/** One way the network upstream can be: a grid strength with the transformer calculation, or PLN's current itself. */
export interface Corner { sk: number | null; lvKa: number | null; /** With PLN's current: the ratio there, and whether it was read at the transformer's terminals. */ xr?: number; terminals?: boolean; from: string; readonly [sealed]: true }
/** What the calculation may read directly. Everything with a second source is left out and arrives as a range. */
export type NetSite = Omit<SiteData, "gridSkMva" | "skMaxMva" | "skMinMva" | "skOne" | "iscKa" | "iscMaxKa" | "iscMinKa" | "iscOne" | "iscKaAt" | "iscKind" | "iscPoint" | "lvXr" | "loadPeakKw" | "loadDayMinKw" | "loadNormalKw">;
export interface Loads { peakKw?: Span; dayMinKw?: Span; dayKw?: Span }
export interface Resolved {
  site: SiteData; supply: Supply; corners: Corner[]; grid?: Span; lvKa?: number; loads: Loads;
  spectrum: { orders: Map<number, number>; zero: Set<number> };
  /** Stored values nothing may be computed from, the load gaps, and the spectrum gaps. */ bad: Gap[]; loadGaps: Gap[]; spectrumGaps: Gap[];
  /** Where PLN's low voltage current was read, when somebody said. */ point?: string;
  /** Whether PLN's low voltage current is judged at more than one X/R. */ xrOpen: boolean;
  /** What had to be assumed about PLN's figure. */ notes: string[];
}

const CHECKED: SiteKey[] = ["trafoKva", "trafoUkPct", "iscMaxKa", "iscMinKa", "lvmdpBusA", "lvmdpM", "exportKw", ...STUDY_GROUPS.flatMap((g) => g.fields.map((f) => f.key))];
/** A stored number outside what its field accepts is taken out and said, never computed with. */
function clean(raw: SiteData): { site: SiteData; bad: Gap[] } {
  const site: Record<string, unknown> = { ...raw }, bad: Gap[] = [];
  const refuse = (key: SiteKey, text: string) => { delete site[key]; bad.push(clash(key, text)); };
  for (const f of GROUPS.flatMap((g) => g.fields)) {
    const v = site[f.key];
    if (f.kind !== "number" || !CHECKED.includes(f.key) || v === undefined || v === null || v === "") continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < (f.min ?? -Infinity) || v > (f.max ?? Infinity)) refuse(f.key, `${f.label} berisi ${String(v)}, yang diterima ${num(f.min ?? 0, 1)} sampai ${num(f.max ?? 0, 0)}`);
  }
  const { trafoPkKw: pk, trafoKva: kva, trafoUkPct: uk } = site as SiteData;
  if (pk && kva) {
    const pct = (pk / kva) * 100, [, low, high] = pkBand(kva);
    if (pct < low || pct > high || (uk && pct >= uk)) refuse("trafoPkKw", `rugi beban ${num(pk, 2)} kW adalah ${beside(pct, 2, low, high)} % dari ${num(kva, 0)} kVA${uk && pct >= uk ? `, tidak mungkin di bawah uk ${num(uk, 2)} %` : `, di luar ${num(low, 2)} sampai ${num(high, 2)} % yang wajar untuk ukuran ini (perkiraan sonus.studio): cek pelat namanya`}`);
  }
  return { site: site as SiteData, bad };
}

const spans = (orders: number[]) => orders.reduce<number[][]>((a, h) => { const last = a.at(-1); if (last && h === last[1] + 1) last[1] = h; else a.push([h, h]); return a; }, []).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
export const orderSpans = (orders: Iterable<number>) => spans([...orders].sort((a, b) => a - b));

/** Every order from 2 to 50 has a limit, so each is given or declared zero; the total is checked against THDi. */
function spectrumOf(site: SiteData): { spectrum: Resolved["spectrum"]; gaps: Gap[] } {
  const { orders, zero, bad } = parseSpectrum(site.harmSpectrum ?? ""), gap = (text: string): Gap => ({ text, key: "harmSpectrum" }), gaps: Gap[] = [];
  if (bad.length) gaps.push(gap(`Spektrum tidak terbaca: ${bad.slice(0, 3).join(", ")}`));
  if (!orders.size) return { spectrum: { orders, zero }, gaps: [...gaps, gap("Spektrum arus harmonisa inverter")] };
  const left = Array.from({ length: 49 }, (_, i) => i + 2).filter((h) => !orders.has(h) && !zero.has(h)), sum = rss([...orders.values()]), thd = site.invThdPct;
  if (left.length) gaps.push(gap(`Spektrum belum memuat orde ${spans(left)} (tulis nilainya, atau mis. 14-50=0 kalau laporan uji menyatakan nol)`));
  if (!sum) gaps.push(gap("Spektrum seluruhnya nol"));
  else if (thd === undefined) gaps.push(...need(site, "invThdPct"));
  else if (Math.max(sum, thd) < THD_LEAST_PCT && site.harmUnit !== PERCENT) gaps.push({ ...clash("harmUnit", `jumlah spektrum ${num(sum, 3)} % dan THDi ${num(thd, 3)} %: sekecil itu mungkin ditulis sebagai pecahan, bukan persen. Kalau memang persen, nyatakan di isian satuan`), key: "harmUnit" });
  // A datasheet THDi is often an upper bound, so only a spectrum above it contradicts it.
  else if (sum - thd > Math.max(0.1, (thd * AGREE_PCT) / 100)) gaps.push(clash("harmSpectrum", `jumlah spektrum ${beside(sum, 2, thd)} % di atas THDi ${num(thd, 2)} %`));
  if (!site.harmSource) gaps.push({ text: "Sumber spektrum harmonisa", key: "harmSource" });
  // The larger of the two totals is the one judged.
  const scale = sum && thd !== undefined && thd > sum ? thd / sum : 1;
  return { spectrum: { orders: new Map([...orders].map(([h, v]) => [h, v * scale])), zero }, gaps };
}

function loadsFrom(site: SiteData, load: LoadChoice | null | undefined): { loads: Loads; gaps: Gap[] } {
  const long = !!load && load.measured >= MIN_METER_H, meter = long ? load : null, short = long ? null : load, gaps: Gap[] = [];
  const far = (a: number, b: number) => apart(a, b) && Math.abs(a - b) > LOAD_SLACK_KW;
  const one = (key: "loadPeakKw" | "loadDayMinKw" | "loadNormalKw", read: number | undefined) => {
    const typed = site[key];
    if (typed !== undefined && read !== undefined && far(typed, read)) gaps.push(clash(key, `${labelOf(key).toLowerCase()} isian ${num(typed, 0)} kW dan data meter ${num(read, 0)} kW, selisih lebih dari ${AGREE_PCT} %`));
    return span([[typed, "isian"], [read, "data meter"]]);
  };
  let peakKw = one("loadPeakKw", meter?.peakKw), dayMinKw = one("loadDayMinKw", meter?.dayMinKw), dayKw = one("loadNormalKw", meter?.dayKw);
  if (short && [site.loadPeakKw, site.loadDayMinKw, site.loadNormalKw].includes(undefined)) gaps.push({ text: `Data meter baru ${num(short.measured, 0)} jam terukur, paling sedikit ${num(MIN_METER_H, 0)} jam (4 minggu); atau isi bebannya`, key: "loadPeakKw" });
  const over = (a?: Span, b?: Span) => !!a && !!b && a.high > b.high * (1 + AGREE_PCT / 100) && a.high - b.high > LOAD_SLACK_KW;
  if (over(dayKw, peakKw) || over(dayMinKw, peakKw)) gaps.push(clash("loadPeakKw", `beban siang lebih besar dari beban puncak ${num(peakKw!.high, 0)} kW`));
  if (over(dayMinKw, dayKw)) gaps.push(clash("loadDayMinKw", "beban siang terendah lebih besar dari beban siang normal"));
  // A file too short to stand alone only widens what was typed: it never fills an empty field, and it cannot settle a
  // contradiction, so it is added after those were looked for.
  const widen = (s: Span | undefined, read: number | undefined, way: 1 | -1 | 0) => {
    if (!s || read === undefined || (way && (read - (way > 0 ? s.high : s.low)) * way <= 0)) return s;
    return span([[s.low, s.lowFrom], [s.high, s.highFrom], [read, "data meter yang belum 4 minggu"]]);
  };
  peakKw = widen(peakKw, short?.peakKw, 1);
  dayMinKw = widen(dayMinKw, short?.dayMinKw, -1);
  dayKw = widen(dayKw, short?.dayKw, 0);
  // A daytime load above the peak is the peak then.
  const top = Math.max(dayKw?.high ?? 0, dayMinKw?.high ?? 0);
  if (peakKw && top > peakKw.high) peakKw = span([[peakKw.low, peakKw.lowFrom], [top, "beban siang"]]);
  return { loads: { peakKw, dayMinKw, dayKw }, gaps };
}

export function resolve(raw: SiteData, load?: LoadChoice | null): Resolved {
  const { site, bad } = clean(raw), { loads, gaps: loadGaps } = loadsFrom(site, load), { spectrum, gaps: spectrumGaps } = spectrumOf(site);
  const supply = readSupply(site);
  if (supply.unsidedKa) bad.push({ text: "Level tegangan arus hubung singkat dari PLN", key: "iscKaAt" });
  const grid = span(supply.mv.map((c) => [c.value, c.from])), lvs = [...new Set(supply.lv.map((c) => c.value))], lvKa = lvs.length ? Math.max(...lvs) : undefined;
  const corner = (c: Omit<Corner, typeof sealed>) => c as Corner, plain = (sk: number | null, from: string) => corner({ sk, lvKa: null, from });
  const computed = !grid ? [plain(null, "hitungan trafo tanpa data jaringan")]
    : [plain(grid.low, `hitungan trafo dengan ${grid.lowFrom} ${num(grid.low, 0)} MVA`), ...(grid.high > grid.low ? [plain(grid.high, `hitungan trafo dengan ${grid.highFrom} ${num(grid.high, 0)} MVA`)] : [])];
  // PLN's current with every ratio and every place it may have been read.
  const xrs = site.lvXr ? [site.lvXr] : [LV_XR_LOW, LV_XR_HIGH], places = site.iscPoint ? [site.iscPoint === AT_TERMINALS] : [false, true];
  const said = lvs.flatMap((ka) => places.flatMap((terminals) => xrs.map((xr) => corner({ sk: grid?.low ?? null, lvKa: ka, xr, terminals, from: `arus PLN ${num(ka, 1)} kA ${terminals ? "di terminal trafo" : "di LVMDP"}, X/R ${num(xr, 1)}` }))));
  const notes = !lvKa ? [] : [
    ...(site.lvXr ? [] : [`Rasio X/R di titik tegangan rendah belum diisi: dihitung dengan ${LV_XR_LOW} dan ${LV_XR_HIGH} (anggapan, bukan dari standar).`]),
    ...(site.iscPoint ? [] : ["Tempat ukur arus PLN belum diisi: dihitung sebagai arus di terminal trafo dan di LVMDP."]),
  ];
  notes.push(...supply.single);
  // Without a transformer of its own the connection is only what PLN said about it.
  return { site, supply, point: site.iscPoint, xrOpen: !!lvKa && !site.lvXr, bad, loads, loadGaps, spectrum, spectrumGaps, notes, grid, lvKa, corners: site.trafoUkPct || !said.length ? [...computed, ...said] : said };
}

/** What the impedances rest on: left out, any of them is an assumption. */
export function impedanceNeeds(net: Network, r: Resolved): Gap[] {
  const site = r.site;
  // A supply without a transformer of its own is described by the utility's current alone.
  // Read at the transformer's terminals, the cable from there to the panel is part of the connection.
  if (!net.many && !net.nodes.some((n) => n.feed?.kind === "trafo")) return !r.lvKa ? need(site, "gridXr") : r.corners.some((c) => c.terminals) ? need(site, "trafoCableMm2", "trafoCableM", "trafoCableRuns") : [];
  const strength: Gap[] = r.grid ? [] : [{ text: "Daya hubung singkat jaringan, atau arus hubung singkat PLN di 20 kV", key: "skMaxMva" }];
  return [...strength, ...need(site, "gridXr", ...(net.many ? ["trafoKva" as const] : []), "trafoUkPct", "trafoPkKw", "trafoTapPct", "trafoCableMm2", "trafoCableRuns", net.many ? "trafoLvM" : "trafoCableM")];
}

/** Two statements about the network itself that cannot both be true. */
function networkClashes(nets: Network[], r: Resolved): Gap[] {
  const out: Gap[] = [], g = r.grid;
  // Two figures for one bound that disagree, or a minimum above a maximum. A minimum may rightly lie below.
  for (const [list, unit] of [[r.supply.mv, "MVA"], [r.supply.lv, "kA"]] as const) {
    const found = list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const)).find(([a, b]) => !a.unsaid && !b.unsaid && (((a.max && b.max) || (a.min && b.min)) ? apart(a.value, b.value)
      : (a.min && a.value > b.value * (1 + AGREE_PCT / 100)) || (b.min && b.value > a.value * (1 + AGREE_PCT / 100))));
    if (found) out.push(clash(found[0].key, `${found[0].from} ${num(found[0].value, 1)} ${unit} dan ${found[1].from} ${num(found[1].value, 1)} ${unit} tidak mungkin keduanya`));
  }
  // PLN's current on the low voltage side against what transformer and grid give at the main panel.
  const calc = nets.filter((n) => !n.corner.lvKa && n.site.trafoUkPct), at_ = r.point;
  if (calc.length) for (const figure of r.supply.lv) {
    const ka = figure.value, many = calc[0].many;
    // With the place not said, the figure is held against each of the two, since each is an answer somebody could give.
    const places = many || at_ === AT_TERMINALS ? ["trafo"] : at_ === AT_LVMDP ? ["main"] : ["trafo", "main"];
    const wrong = places.flatMap((kind) => {
      const at = calc.flatMap((n) => {
        const sc = shortCircuits(n.nodes.map((x) => ({ id: x.id, parent: x.parent, max: x.feed?.sc })), n.volts);
        return n.nodes.filter((x) => x.kind === kind).flatMap((x) => sc.get(x.id)!.grid ?? []);
      });
      const least = Math.min(...at), most = Math.max(...at);
      // Without the grid strength the transformer figure is only the upper end.
      // A minimum may rightly lie below what transformer and grid can give.
      return at.length && (ka > most * (1 + AGREE_PCT / 100) || (g && !(figure.min && !figure.max) && ka < least * (1 - AGREE_PCT / 100)))
        ? [`${num(least, 1)}${most - least > 0.05 ? ` sampai ${num(most, 1)}` : ""} kA ${kind === "trafo" ? "di terminal trafo" : "di LVMDP"}`] : [];
    });
    const said = `arus PLN ${num(ka, 1)} kA di tegangan rendah, sedangkan trafo dan jaringan memberi ${wrong.join(" dan ")}`;
    if (wrong.length === places.length) out.push(clash(figure.key, said));
    else if (wrong.length) out.push({ text: `Tempat ukur arus PLN: ${said}`, key: "iscPoint" });
  }
  return out;
}

export interface Checked { flow: Basis; fault: Basis; harm: Basis; /** Ratings of panels nobody filled. */ rating: Gap[]; /** Why the harmonics are not complete, for their own list. */ harmMissing: Gap[] }

/** `flow` and `harm`: what the calculation itself could not start without. */
export function checkInputs(nets: Network[], r: Resolved, { extra = [], flow = [], harm = [] }: { extra?: Extra[]; flow?: Gap[]; harm?: Gap[] } = {}): Checked {
  const net = nets[0], site = r.site;
  for (const e of extra) if (!net.nodes.some((n) => n.id === e.bus)) throw new Error(`Sumber ${e.label}: busbar ${e.bus} tidak ada di jaringan`);
  const shared = [...r.bad, ...networkClashes(nets, r), ...impedanceNeeds(net, r)], pf = site.invPf, capStep = site.capKvar ? need(site, "capSteps") : [];
  const source: Gap[] = site.sourcePct && site.sourceMinPct && site.sourceMinPct > site.sourcePct ? [clash("sourceMinPct", "tegangan sumber terendah di atas yang tertinggi")] : [];
  const rated = net.rows[0].ibA, weak: Gap[] = site.invFaultA && site.invFaultA < rated ? [clash("invFaultA", `arus hubung singkat inverter ${num(site.invFaultA, 1)} A di bawah arus nominalnya ${num(rated, 1)} A`)] : [];
  const harmMissing: Gap[] = [...harm, ...r.spectrumGaps, ...extra.flatMap((e) => {
    const h = e.harmonicsA, full = h && Array.from({ length: 49 }, (_, i) => h[i + 2]).every((v) => v !== undefined && v >= 0) && rss(Object.values(h)) > 0;
    return full ? [] : [{ text: `Spektrum arus ${e.label}, tiap orde 2 sampai 50` }];
  })];
  const { duty, least } = r.supply, panels = net.nodes.some((n) => n.kind === "main") ? (["lvmdpIcuKa", "lvmdpIcwKa", "lvmdpIpkKa", "acdbIcuKa", "acdbIcwKa", "acdbIpkKa"] as const) : (["acdbIcuKa", "acdbIcwKa", "acdbIpkKa"] as const);
  return {
    harmMissing,
    rating: need(site, ...panels),
    flow: basisOf([...shared, ...(least ? [least] : []), ...need(site, "capKvar"), ...source, ...r.loadGaps, ...flow, ...need(site, "sourcePct", "sourceMinPct", "invPf", ...(pf !== undefined && pf < 1 ? ["invPfMode" as const] : []), "acdbBusA", ...(net.many ? [] : ["lvmdpBusA" as const])), ...capStep]),
    fault: basisOf([...shared, ...weak, ...net.scGaps, ...need(site, "invFaultA"), ...(duty ? [duty] : []), ...extra.filter((e) => e.faultA === undefined).map((e) => ({ text: `Arus hubung singkat ${e.label}` }))]),
    harm: basisOf([...shared, ...(least ? [least] : []), ...need(site, "capKvar"), ...r.loadGaps, ...harmMissing, ...capStep]),
  };
}
