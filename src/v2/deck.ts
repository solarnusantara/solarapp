// The numbers and sentences of the client proposal (16:9 deck), worked out from the project.
// A value nobody filled in stays the dash and is listed in `deckGaps`; the deck never makes one up.
import type { PvSaving } from "./pvSaving";
import type { Project } from "../api";
import type { SavedLayout } from "../engine/layoutStore";
import type { BoqRow } from "./boq";
import { counted } from "./boq";
import { editsOf, type DeckEdits } from "./deckEdits";
import type { StudioDesign } from "./design";
import type { Energy } from "./energy";
import { DASH, isNum, num } from "./format";
import type { ReportMeta } from "./report";
import type { ModuleId } from "./steps";

/** What a person fills in for the deck, kept with the project under `settings.deck`. */
export interface DeckMeta {
  title: string; place: string; grid: string; tariff: string; mounting: string;
  contactName: string; contactPhone: string; contactEmail: string;
  /** Selling price before PPN, typed by hand. */
  value: number | null;
  /** Gross margin as a share of the selling price, the same meaning as in the ERP pricing calculator. */
  marginPct: number | null;
  /** Writes "Tier 1" and "Big 10 Brand" next to the module and inverter. */
  brandClass: boolean;
  picture: string; hidden: string[];
  /** Changes made by hand on the slides. Stored beside `settings`, so each element is saved on its own and two people do not overwrite each other. */
  edits: DeckEdits;
}
const TEXT = ["title", "place", "grid", "tariff", "mounting", "contactName", "contactPhone", "contactEmail", "picture"] as const;
const positive = (v: unknown): number | null => (isNum(v) && v > 0 ? v : null);

export function deckMeta(layout: SavedLayout | null): DeckMeta {
  const r = (layout?.settings as any)?.deck ?? {};
  const text = Object.fromEntries(TEXT.map((k) => [k, typeof r[k] === "string" ? r[k].trim() : ""])) as Record<(typeof TEXT)[number], string>;
  return {
    ...text, value: positive(r.value), marginPct: isNum(r.marginPct) && r.marginPct >= 0 && r.marginPct <= 95 ? r.marginPct : null,
    brandClass: r.brandClass !== false, hidden: Array.isArray(r.hidden) ? r.hidden.filter((x: unknown) => typeof x === "string") : [], edits: editsOf(layout?.deckEdits),
  };
}

export type ValueSource = "manual" | "boq" | "capex";
export interface BoqCost { cost: number; /** Lines without a quantity or a price. */ open: number; lines: number }
export function boqCost(all: BoqRow[]): BoqCost {
  const rows = counted(all);
  const cost = rows.reduce((n, r) => n + (r.quantity ?? 0) * (r.unitPrice || 0) * (1 + (r.riskPct ?? 0) / 100), 0);
  return { cost, open: rows.filter((r) => r.quantity === null || (r.quantity > 0 && !(r.unitPrice > 0))).length, lines: rows.length };
}
/** Typed price first, then a complete BoQ with a margin, then the capex of the Ekonomi screen. A BoQ is cost, so without a margin it is not a price. */
export function projectValue(m: Pick<DeckMeta, "value" | "marginPct">, boq: BoqCost | null, capexIdr: number | null): { idr: number; source: ValueSource } | null {
  if (m.value !== null) return { idr: m.value, source: "manual" };
  if (boq && boq.lines > 0 && boq.open === 0 && boq.cost > 0 && m.marginPct !== null) return { idr: boq.cost / (1 - m.marginPct / 100), source: "boq" };
  return isNum(capexIdr) && capexIdr > 0 ? { idr: capexIdr, source: "capex" } : null;
}

const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const KIND = { "Ground-mounted": ["GROUND MOUNTING", "Ground-Mounted", "Ground Mount"], Rooftop: ["ROOFTOP", "Rooftop", "Rooftop Mount"], Carport: ["CARPORT", "Carport", "Carport"] } as const;
/** 200 or 198,4: no decimals that say nothing. */
const kw = (v: number | null | undefined) => (isNum(v) ? num(v, Math.abs(v - Math.round(v)) < 0.005 ? 0 : 1) : DASH);
const rp = (v: number) => `Rp ${num(v)}`;

export interface DeckInput {
  project: Project; design: StudioDesign; energy: Energy; report: ReportMeta; deck: DeckMeta;
  /** From pvSaving; null while the project's figures are not read. */
  saving: PvSaving | null;
  /** Part of the energy used on site, when the load was measured. */
  usedShare?: number | null;
  /** "Golongan tarif" of the power calculator, empty without a customer ID. */
  tariffGroup: string;
  supply: string;
  /** The layout is still the rectangle of the quick start, so nothing was engineered yet. */ starter?: boolean;
}
export interface DeckFacts {
  title: string; place: string; subtitle: string; system: string; scheme: string;
  electrical: Array<[string, string]>; specs: Array<[string, string]>; analysis: string[];
  tariff: string; savingsIdr: number | null;
}

export function deckFacts({ project, design: d, energy: e, report, deck, saving, usedShare, tariffGroup, supply, starter }: DeckInput): DeckFacts {
  const s = d.solution, client = project.client_name?.trim() || project.name, kind = KIND[d.ground ? "Ground-mounted" : project.type === "Carport" ? "Carport" : "Rooftop"];
  const place = deck.place || project.city?.trim() || "", tariff = deck.tariff || tariffGroup.trim(), kwp = kw(d.dcKwp);
  const inverters = s ? [[s.inverterCount, s.inverter.ratedPowerKw], [s.secondaryInverterCount, s.secondaryInverter?.ratedPowerKw ?? 0], ...(s.others ?? []).map((o) => [o.count, o.inverter.ratedPowerKw])].filter(([n, p]) => n > 0 && p > 0)
    : d.micro?.plant ? [[d.micro.plant.units, d.micro.plant.unitW / 1000]] : [];
  const acKw = s ? s.acNameplateKw : d.micro?.acKw, dcAc = s ? s.dcAcRatio : acKw && d.dcKwp ? d.dcKwp / acKw : null;
  const split = inverters.reduce((n, [c]) => n + c, 0) > 1 ? ` (${inverters.map(([n, p]) => (n > 1 ? `${n} x ${kw(p)}` : kw(p))).join(" + ")} kW)` : "";
  const strings = s?.totalStrings ?? 0, per = s?.chosenModulesPerString ?? 0;
  const tilts = [...new Set(d.planes.map((p) => p.tilt).filter(isNum))];
  const tilt = d.tiltSet && tilts.length ? ` (Tilt ${tilts.map((t) => num(t, t % 1 ? 1 : 0)).join("°, ")}°)` : "";
  const months = e.monthlyKwh.map((k, i) => ({ k, i })).filter((x): x is { k: number; i: number } => isNum(x.k));
  const top = months.length === 12 ? months.reduce((a, b) => (b.k > a.k ? b : a)) : null, low = months.length === 12 ? months.reduce((a, b) => (b.k < a.k ? b : a)) : null;
  const savingsIdr = saving?.state === "ok" ? saving.idr : null, co2 = report.co2 === null ? null : (e.p50Kwh / 1000) * report.co2;
  const pr = report.pr.mode !== "hidden" && isNum(e.prPct) ? ` with an indicative Performance Ratio of ${num(e.prPct, 1)}%` : "";
  const connection = (project.connection_type ?? "On-Grid").toUpperCase().replace("-", " ");
  const carbon = co2 === null ? "" : `an estimated carbon emission reduction of ${num(co2, 1)} ton CO₂/year`;
  return {
    title: deck.title || `PLTS ${kind[0]} ${kwp} KWP - ${client.toUpperCase()}`, place, subtitle: [client, place].filter(Boolean).join(" - "), tariff, savingsIdr,
    system: `SOLAR POWER PLANT ${connection} - ${kind[0]}`, scheme: `DIRECT PURCHASE SCHEME - ${kind[2].toUpperCase()} ${kwp} KWP`,
    electrical: [["Grid Connection", deck.grid || (supply ? `PLN ${supply.replace(/, (\d) fase/, ", $1 phase")}` : DASH)], ["PV Capacity", `${kwp} kWp / ${kw(acKw)} kWac`], ["Tariff Basis", tariff || DASH]],
    specs: [
      [`PV Module${deck.brandClass ? " (Tier 1)" : ""}`, `${num(d.moduleWatts)} Wp`],
      ["Total PV Module", `${num(d.modules)} pcs${strings > 0 ? ` (${num(strings)} string${strings * per === d.modules ? ` x ${num(per)}` : ""})` : ""}`],
      ["Total Capacity PV", `${kwp} kWp`],
      [`${d.micro ? "Microinverter" : "Inverter"}${deck.brandClass ? " (Big 10 Brand)" : ""}`, `${kw(acKw)} kW${split}`],
      ["Mounting", `${deck.mounting || kind[2]}${tilt}`],
    ],
    analysis: [
      `${starter ? `Based on the target capacity, the indicative ${kind[1]}` : `Based on the engineering analysis, the installable ${kind[1]}`} PV capacity is ${num(d.dcKwp, 2)} kWp (DC/AC ratio ${num(dcAc, 2)})${pr}.`,
      `The average specific yield is ${num(e.specificYield)} kWh/kWp/year${place ? ` for the ${place} area` : ""} (based on ${e.weather}${isNum(e.ghi) ? `, GHI ${num(e.ghi, 1)} kWh/m²/year` : ""}).`,
      `Estimated electricity produced by the PV system is ${num(e.p50Kwh / 1000, 1)} MWh/year (P50) or ~${num(Math.round(e.p50Kwh / 1200) * 100)} kWh/month${savingsIdr === null ? "" : `, equivalent to ${rp(savingsIdr)}/year (~${rp(savingsIdr / 12)}/month, ${tariff ? `tariff ${tariff}, ` : ""}${isNum(usedShare) ? `${num(usedShare * 100, 1)}% used on site, ` : "assuming all production is used on site (no load data), "}${saving?.state === "ok" ? saving.basisEn : ""})`}.`,
      ...(top && low ? [`Peak production occurs in ${MONTHS_EN[top.i]} (${num(top.k / 1000, 1)} MWh) and lowest in ${MONTHS_EN[low.i]} (${num(low.k / 1000, 1)} MWh)${carbon ? `, with ${carbon}` : ""}.`] : carbon ? [`The system gives ${carbon}.`] : []),
    ],
  };
}

export interface Gap { id: string; text: string; /** Where it is filled in; null: on the proposal screen itself. */ to: ModuleId | null }
export function deckGaps(i: { facts: DeckFacts; deck: DeckMeta; report: ReportMeta; value: ReturnType<typeof projectValue>; section: boolean; ground: boolean; sitePicture: boolean; starter?: boolean; unsafe?: Array<{ label: string; detail: string }> }): Gap[] {
  const out: Gap[] = [], add = (when: boolean, id: string, text: string, to: ModuleId | null = null) => { if (when) out.push({ id, text, to }); };
  i.unsafe?.forEach((u, k) => add(true, `unsafe-${k}`, `${u.label}. ${u.detail}`, "string"));
  add(!!i.starter, "starter", "Layout masih kotak perkiraan, belum mengikuti atap atau lahan klien.", "layout");
  add(!i.value, "value", "Nilai proyek belum ada, jadi harga ditulis tanda -.");
  add(!i.report.no, "no", "Nomor dokumen belum diisi.");
  add(i.facts.electrical[0][1] === DASH, "grid", "Sambungan PLN belum diisi.");
  add(!i.facts.tariff, "tariff", "Golongan tarif belum diisi. Tanpa ID pelanggan, isi di sini.");
  add(i.facts.savingsIdr === null, "saving", "Tarif per kWh belum disimpan, jadi nilai rupiah per tahun tidak ditulis.", "economics");
  add(i.report.co2 === null, "co2", "Faktor emisi belum diisi, jadi CO₂ tidak ditulis.", "report");
  add(i.ground && !i.section, "section", "Potongan samping butuh tinggi bebas tanah.", "mounting");
  add(!i.sitePicture, "picture", "Belum ada foto lokasi atau citra satelit.", "survey");
  add(!i.deck.contactName, "contact", "Nama kontak belum diisi, jadi hanya kontak kantor yang ditulis.");
  return out;
}

export type FlowState = "done" | "open" | "skip";
export interface FlowStep { to: ModuleId; label: string; state: FlowState; note: string }
/** The indicative route: bills when there is a customer ID, then layout, BoQ and price. Without an ID the first step is skipped. */
export function deckFlow(i: { billsKwp: number | null; plnId: string; modules: number; dcKwp: number | null; energyMwh: number | null; boq: BoqCost | null; value: ReturnType<typeof projectValue> }): FlowStep[] {
  const need = i.billsKwp !== null;
  return [
    { to: "calculator", label: "Kalkulator daya", state: need ? "done" : i.plnId ? "open" : "skip", note: need ? `Kebutuhan ${num(i.billsKwp, 1)} kWp` : i.plnId ? "Isi pemakaian bulanan" : "Tanpa ID pelanggan, boleh dilewati" },
    { to: "layout", label: "Layout dan produksi", state: i.modules && i.energyMwh !== null ? "done" : "open", note: i.modules ? `${num(i.dcKwp, 1)} kWp, ${num(i.energyMwh, 1)} MWh per tahun` : "Modul belum digambar" },
    { to: "boq", label: "BoQ indikatif", state: i.boq && i.boq.lines > 0 && i.boq.open === 0 ? "done" : i.value && i.value.source !== "boq" ? "skip" : "open", note: !i.boq ? "Belum terbaca" : i.boq.open ? `${num(i.boq.open)} dari ${num(i.boq.lines)} item belum lengkap` : `Biaya ${rp(i.boq.cost)}` },
    { to: "economics", label: "Nilai komersial", state: i.value ? "done" : "open", note: i.value ? `${rp(i.value.idr)}, ${SOURCE[i.value.source]}` : "Isi harga atau margin di bawah" },
  ];
}
export const SOURCE: Record<ValueSource, string> = { manual: "diisi manual", boq: "BoQ dan margin", capex: "capex di Ekonomi" };
