// Bill of quantities: quantities come from the design every time it is opened; people own the prices and any extra lines.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { inverterRows, peSizeMm2, protection } from "./electrical";
import { num } from "./format";
import { FOUNDATIONS, groundTakeoff, takeoffOf } from "./ground";
import { mountingInputs } from "./mounting";
import { partsTables } from "./mountingRows";
import { mountingParts } from "./mountingParts";
import { ASSUMED, kitLines, supportFor } from "./roofKit";

/** The stored shape is shared with the old BoQ page, the report and Ekonomi, so category names stay as they are there. */
export interface BoqItem { id: string; category: string; description: string; specification: string; unit: string; quantity: number; unitPrice: number; riskPct?: number; /** Which quote the price came from. Absent when somebody typed it. */ priceFrom?: string }
export interface BoqRow extends Omit<BoqItem, "quantity"> { quantity: number | null; from: string; auto: boolean }

export const CATEGORY: Record<string, string> = {
  "PV Module": "Modul PV", Inverter: "Inverter", Cable: "Kabel", Electrical: "Proteksi", Mounting: "Mounting", Structure: "Struktur", "Cable Tray": "Tray kabel",
  Grounding: "Grounding", Civil: "Sipil", Service: "Jasa", "Transport & Shipping": "Pengiriman", Permits: "Perizinan", "O&M": "O&M", Other: "Lainnya",
};
export const UNITS = ["pcs", "unit", "m", "m²", "btg", "kg", "set", "lot", "titik", "blok", "paket", "roll", "box"];

type Line = Omit<BoqRow, "unitPrice" | "riskPct" | "auto">;
export function designLines(d: StudioDesign, layout: SavedLayout | null): Line[] {
  if (!d.modules) return [];
  const out: Line[] = [];
  const add = (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) =>
    out.push({ id, category, description, specification, unit, quantity: quantity === null ? null : Math.ceil(quantity - 1e-9), from });
  const s = d.solution, rows = inverterRows(d);
  add("sync-pv", "PV Module", d.module ? `${d.module.manufacturer} ${d.module.model}` : `Modul PV ${num(d.moduleWatts)} Wp`, `${num(d.moduleWatts)} Wp, ${num(d.moduleWidthMm)} × ${num(d.moduleHeightMm)} mm`, "pcs", d.modules, d.moduleChosen ? `Layout, ${num(d.segments.length || 1)} segmen` : "Tebakan dari ukuran dan daya, tipe belum dipilih");
  if (s) {
    add("sync-inv-1", "Inverter", `${s.inverter.manufacturer} ${s.inverter.model}`, `${num(s.inverter.ratedPowerKw)} kW, ${s.inverter.acVoltage}`, "unit", s.inverterCount, d.inverterChosen ? "Listrik, String" : "Saran otomatis, belum dipilih");
    if (s.secondaryInverter && s.secondaryInverterCount) add("sync-inv-2", "Inverter", `${s.secondaryInverter.manufacturer} ${s.secondaryInverter.model}`, `${num(s.secondaryInverter.ratedPowerKw)} kW, ${s.secondaryInverter.acVoltage}`, "unit", s.secondaryInverterCount, "Listrik, String");
    const strings = rows.reduce((n, r) => n + r.strings, 0);
    add("sync-dc-cable", "Cable", `PV1-F 1×${num(s.stringCable.sizeMm2)} mm²`, "1,5 kV DC", "m", rows.reduce((n, r) => n + 2 * r.strings * r.dcLengthM, 0), `${num(strings)} string × 2 × panjang rata-rata${rows.some((r) => r.dcTray) ? ", lewat tray" : ""}`);
    add("sync-mc4", "Electrical", "Konektor MC4, pasangan", "", "set", 2 * strings, "2 per string");
    const ac = rows.reduce((n, r) => n + r.acLengthM, 0), place = s.placed ? "" : ", posisi panel AC otomatis";
    add("sync-ac-cable", "Cable", `Kabel AC ${num(s.acCable.sizeMm2)} mm² ${s.acCable.material}`, "0,6/1 kV, inverter ke panel AC", "m", ac, `${num(rows.length)} jalur inverter${place}`);
    add("sync-pe", "Grounding", `Kabel PE ${num(peSizeMm2(s.acCable.sizeMm2))} mm²`, "Mengikuti kabel AC", "m", ac, `Sepanjang kabel AC${place}`);
    const breakers = new Map<number, number>(), incomers = new Map<number, number>(), seen = new Set<number>();
    let p0 = null as ReturnType<typeof protection>;
    rows.forEach((_, i) => { const p = protection(d, rows, i); p0 ??= p; if (p?.mccbA) breakers.set(p.mccbA, (breakers.get(p.mccbA) ?? 0) + 1); if (p?.incomerA && !seen.has(rows[i].panel)) { seen.add(rows[i].panel); incomers.set(p.incomerA, (incomers.get(p.incomerA) ?? 0) + 1); } });
    for (const [a, n] of breakers) add(`sync-mccb-${a}`, "Electrical", `MCCB ${num(a)} A`, "Icu perlu data", "unit", n, "Listrik, Proteksi");
    for (const [a, n] of incomers) add(incomers.size > 1 ? `sync-incomer-${a}` : "sync-incomer", "Electrical", `Incomer ${num(a)} A`, "Icu perlu data", "unit", n, "Listrik, Proteksi");
    if (p0?.spdUc) add("sync-spd-ac", "Electrical", "SPD AC tipe II", `Uc ${num(p0.spdUc)} V`, "unit", s.acPanels.length, "Listrik, Proteksi");
  }
  {
    const m = mountingInputs(layout), t = takeoffOf(d.ground, d.roofPanels, m), g = d.ground ? groundTakeoff(partsTables(layout, d), m) : null;
    const rail = g ? "Gording" : "Rel";
    if (g) {
      add("sync-mt-frame", "Mounting", "Rangka meja", "Profil dari ahli struktur", "set", g.frames, g.frames === null ? "Isi jarak antar tiang" : `${num(g.tables)} meja`);
      add("sync-mt-post", "Mounting", "Tiang", "Profil dari ahli struktur", "pcs", g.posts, g.posts === null ? "Isi data tiang" : `${num(m.legs)} per rangka`);
      add("sync-mt-found", "Civil", m.foundation ? FOUNDATIONS[m.foundation] : "Fondasi", "Ukuran dari uji tanah", m.foundation === "strip" ? "blok" : "titik", g.foundations, g.foundations === null ? "Pilih jenis fondasi" : "Struktur dan mounting");
    }
    add("sync-mt-rail", "Mounting", `${g ? "Gording" : "Rel aluminium"}, batang ${num(m.railStockM, 1)} m`, "", "btg", t.bars, `${num(t.railM)} m ditambah ${num(m.wastePct)}%`);
    add("sync-mt-splice", "Mounting", `Sambungan ${rail.toLowerCase()}`, "", "pcs", t.splices, "Struktur dan mounting");
    add("sync-mt-mid", "Mounting", "Mid clamp", "", "pcs", t.midClamps, "Struktur dan mounting");
    add("sync-mt-end", "Mounting", "End clamp", "", "pcs", t.endClamps, "Struktur dan mounting");
    const hold = supportFor(layout);
    if (!g) add("sync-mt-support", "Mounting", hold.name, hold.spec, "pcs", t.supports ?? takeoffOf(d.ground, d.roofPanels, { ...m, supportSpacingM: ASSUMED.supportM }).supports, t.supports === null ? `Asumsi tiap ${num(ASSUMED.supportM, 1)} m, isi di Struktur` : `Tiap ${num(m.supportSpacingM, 2)} m`);
    for (const l of mountingParts(d, layout, t, g ? g.posts : t.supports ?? takeoffOf(d.ground, d.roofPanels, { ...m, supportSpacingM: ASSUMED.supportM }).supports)) add(l.id, l.category, l.description, l.specification, l.unit, l.quantity, l.from);
  }
  for (const l of kitLines(d, layout)) add(l.id, l.category, l.description, l.specification, l.unit, l.quantity, l.from);
  add("sync-earth", "Grounding", "Elektroda bumi", "", "set", null, "Desain grounding belum ada");
  return out;
}

const n0 = (v: unknown) => Math.max(0, Number(v) || 0);
/** Lines the old page or its template made that the design now counts itself. */
const isGenerated = (id: string) => id.startsWith("sync-") || ["pv-1", "inv-1", "mt-1", "dc-1", "ac-1"].includes(id);
const KEEP = new Set(["sync-svc", "sync-log", "sync-prm"]);

/** Design lines with the stored price of the same line, then everything people added themselves. */
export function mergeBoq(lines: Line[], stored: BoqItem[]): BoqRow[] {
  const byId = new Map(stored.map((i) => [i.id, i]));
  const auto = lines.map((l): BoqRow => {
    const s = byId.get(l.id);
    // A price belongs to the product, not to the line: another module or cable size starts without one.
    const same = s && (s.description === l.description || (l.id === "sync-mt-support" && s.description === "Dudukan atap") || !["sync-mt-support", "sync-pv", "sync-inv-1", "sync-inv-2", "sync-dc-cable", "sync-ac-cable", "sync-pe", "sync-incomer"].includes(l.id));
    return { ...l, unitPrice: same ? n0(s.unitPrice) : 0, ...(same && s.priceFrom ? { priceFrom: s.priceFrom } : {}), riskPct: n0(s?.riskPct), auto: true };
  });
  const own = stored.filter((i) => !isGenerated(i.id) || KEEP.has(i.id) || (n0(i.unitPrice) > 0 && !lines.some((l) => l.id === i.id)))
    .map((i): BoqRow => ({ ...i, quantity: n0(i.quantity), unitPrice: n0(i.unitPrice), riskPct: n0(i.riskPct), from: isGenerated(i.id) && !KEEP.has(i.id) ? "Dari BoQ lama" : "Diisi manual", auto: false }));
  return [...auto, ...own];
}

export const toStored = (rows: BoqRow[]): BoqItem[] => rows.map(({ from: _f, auto: _a, quantity, ...r }) => ({ ...r, quantity: quantity ?? 0 }));

export interface BoqTotals { goods: number; risk: number; beforeTax: number; priced: number; counted: number }
export function boqTotals(rows: Array<{ quantity: number | null; unitPrice: number; riskPct?: number }>): BoqTotals {
  let goods = 0, risk = 0;
  for (const r of rows) { const v = n0(r.quantity) * n0(r.unitPrice); goods += v; risk += (v * n0(r.riskPct)) / 100; }
  return { goods, risk, beforeTax: goods + risk, priced: rows.filter((r) => n0(r.unitPrice) > 0).length, counted: rows.filter((r) => n0(r.quantity) > 0).length };
}

export function boqCsv(rows: BoqRow[]): string {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const q = (v: unknown) => { const t = String(v ?? ""); const s = typeof v === "string" && /^[=+\-@]/.test(t) ? `'${t}` : t; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const body = rows.map((r, i) => [i + 1, CATEGORY[r.category] ?? r.category, r.description, r.specification, r.unit, r.quantity ?? "", r.from, r.unitPrice || "", r.priceFrom ?? "", r.riskPct || 0, r.quantity && r.unitPrice ? Math.round(r.quantity * r.unitPrice * (1 + (r.riskPct ?? 0) / 100)) : ""]);
  return "\uFEFF" + [["No", "Kategori", "Uraian", "Spesifikasi", "Satuan", "Qty", "Asal kuantitas", "Harga satuan (Rp)", "Sumber harga", "Cadangan (%)", "Jumlah (Rp)"], ...body].map((l) => l.map(q).join(",")).join("\n");
}
