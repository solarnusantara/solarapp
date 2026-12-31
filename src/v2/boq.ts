// Bill of quantities: quantities come from the design every time it is opened; people own the prices and any extra lines.
import type { SavedLayout } from "../engine/layoutStore";
import { basisText, lineBasis, type Basis } from "./basis";
import type { StudioDesign } from "./design";
import { batteryFeeder, dcPeakV, inverterRows, peSizeMm2, protection } from "./electrical";
import { num } from "./format";
import { cableList } from "./cad/cables";
import { racewayLines } from "./raceway";
import { BUILT_IN } from "./siteData";
import { dutyOf, icuText } from "./grid/fault";
import { lightning } from "./lightning";
import { joinList } from "./joins";
import { FOUNDATIONS, groundTakeoff, takeoffOf } from "./ground";
import { mountingInputs } from "./mounting";
import { partsTables } from "./mountingRows";
import { mountingParts } from "./mountingParts";
import { ASSUMED, kitLines, supportFor } from "./roofKit";
import { extraLines } from "./roof/boq";
import { vendorBomOf } from "./roof/vendor";

/** The stored shape is shared with the old BoQ page, the report and Ekonomi, so category names stay as they are there. */
export interface BoqItem { id: string; category: string; description: string; specification: string; unit: string; quantity: number; unitPrice: number; riskPct?: number; /** Which quote the price came from. Absent when somebody typed it. */ priceFrom?: string }
export interface BoqRow extends Omit<BoqItem, "quantity"> { quantity: number | null; from: string; auto: boolean; /** An estimate the vendor's bill has taken over. */ replaced?: boolean; /** Whose product data it uses and where the counting comes from. */ basis?: Basis | null }

export const CATEGORY: Record<string, string> = {
  "PV Module": "Modul PV", Inverter: "Inverter", Cable: "Kabel", Electrical: "Proteksi", Mounting: "Mounting", Structure: "Struktur", "Cable Tray": "Tray kabel",
  Grounding: "Grounding", Civil: "Sipil", Service: "Jasa", "Transport & Shipping": "Pengiriman", Permits: "Perizinan", "O&M": "O&M", Battery: "Baterai", Other: "Lainnya",
};
export const UNITS = ["pcs", "unit", "m", "m²", "btg", "kg", "set", "lot", "titik", "blok", "paket", "roll", "box"];

type Line = Omit<BoqRow, "unitPrice" | "riskPct" | "auto"> & { /** A price typed where the thing was designed; it wins over the stored one. */ price?: number };
/** Our estimate of the mounting gives way to the racking maker's bill: shown on request, never counted. */
export const counted = <T extends { replaced?: boolean }>(rows: T[]): T[] => rows.filter((r) => !r.replaced);
export function designLines(d: StudioDesign, layout: SavedLayout | null): Line[] {
  if (!d.modules) return [];
  const out: Line[] = [];
  const add = (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) =>
    out.push({ id, category, description, specification, unit, quantity: quantity === null ? null : Math.ceil(quantity - 1e-9), from });
  const s = d.solution, rows = inverterRows(d);
  add("sync-pv", "PV Module", d.module ? `${d.module.manufacturer} ${d.module.model}` : `Modul PV ${num(d.moduleWatts)} Wp`, `${num(d.moduleWatts)} Wp, ${num(d.moduleWidthMm)} × ${num(d.moduleHeightMm)} mm`, "pcs", d.modules, d.moduleChosen ? `Layout, ${num(d.segments.length || 1)} segmen` : "Tebakan dari ukuran dan daya, tipe belum dipilih");
  if (d.micro) microLines(d, add);
  const b = d.battery;
  if (b) {
    add("sync-batt-unit", "Battery", b.name, `${num(b.capacityKwh / b.count, 1)} kWh, ${num(b.powerKw / b.count, 1)} kW, ${b.bus === "panel-ac" ? "sambungan AC (pastikan PCS termasuk)" : b.bus ? "sambungan DC ke inverter hybrid" : "sambungan belum ada: inverter bukan hybrid"}`, "unit", b.count, b.source ? `Baterai. ${b.source}` : "Baterai");
    if (b.priceIdr) out[out.length - 1].price = b.priceIdr;
    const f = batteryFeeder(d, rows);
    if (f) {
      add("sync-batt-mccb", "Battery", f.mccbA ? `MCCB baterai ${num(f.mccbA)} A` : "MCCB baterai, di luar deret", "QB1, panel ACDB", "unit", 1, "Listrik, Proteksi");
      add("sync-batt-cable", "Battery", f.cable ? `Kabel baterai ${f.cable.label}` : "Kabel baterai, penampang belum ada", "Baterai ke panel ACDB", "m", f.lengthM, f.lengthM === null ? "Taruh baterai di denah (menu Kabel)" : "Jalur di denah");
    } else if (b.bus === "inverter-dc") add("sync-batt-cable", "Battery", "Kabel DC baterai", "Ke port baterai inverter hybrid, menurut pembuat inverter", "set", 1, "Sambungan DC");
  }
  if (s) {
    const o = s.optimiser, dcV = dcPeakV(s);
    if (o) add("sync-optimiser", "Electrical", o.model ?? "Optimiser, tipe belum diisi", o.per ? `${num(o.per)} modul per unit` : "Jumlah modul per unit belum diisi", "unit", o.units, o.units === null ? "Isi modul per optimiser di layar String" : "Dihitung per string");
    add("sync-inv-1", "Inverter", `${s.inverter.manufacturer} ${s.inverter.model}`, `${num(s.inverter.ratedPowerKw)} kW, ${s.inverter.acVoltage}`, "unit", s.inverterCount, d.inverterChosen ? "Listrik, String" : "Saran otomatis, belum dipilih");
    if (s.secondaryInverter && s.secondaryInverterCount) add("sync-inv-2", "Inverter", `${s.secondaryInverter.manufacturer} ${s.secondaryInverter.model}`, `${num(s.secondaryInverter.ratedPowerKw)} kW, ${s.secondaryInverter.acVoltage}`, "unit", s.secondaryInverterCount, "Listrik, String");
    (s.others ?? []).forEach((o, k) => add(`sync-inv-${k + 3}`, "Inverter", `${o.inverter.manufacturer} ${o.inverter.model}`, `${num(o.inverter.ratedPowerKw)} kW, ${o.inverter.acVoltage}`, "unit", o.count, "Listrik, String"));
    const strings = rows.reduce((n, r) => n + r.strings, 0);
    add("sync-dc-cable", "Cable", `PV1-F 1×${num(s.stringCable.sizeMm2)} mm²`, "1,5 kV DC", "m", rows.reduce((n, r) => n + 2 * r.strings * r.dcLengthM, 0), `${num(strings)} string × 2 × panjang rata-rata${rows.some((r) => r.dcTray) ? ", lewat tray" : ""}`);
    add("sync-mc4", "Electrical", "Konektor MC4, pasangan", "", "set", 2 * strings, "2 per string");
    const ac = rows.reduce((n, r) => n + r.acLengthM, 0), place = s.placed ? "" : ", posisi panel AC otomatis";
    add("sync-ac-cable", "Cable", `Kabel AC ${num(s.acCable.sizeMm2)} mm² ${s.acCable.material}`, "0,6/1 kV, inverter ke panel AC", "m", ac, `${num(rows.length)} jalur inverter${place}`);
    add("sync-pe", "Grounding", `Kabel PE ${num(peSizeMm2(s.acCable.sizeMm2))} mm²`, "Mengikuti kabel AC", "m", ac, `Sepanjang kabel AC${place}`);
    const breakers = new Map<number, number>(), incomers = new Map<number, number>(), seen = new Set<number>();
    let p0 = null as ReturnType<typeof protection>;
    rows.forEach((_, i) => { const p = protection(d, rows, i); p0 ??= p; if (p?.mccbA) breakers.set(p.mccbA, (breakers.get(p.mccbA) ?? 0) + 1); if (p?.incomerA && !seen.has(rows[i].panel)) { seen.add(rows[i].panel); incomers.set(p.incomerA, (incomers.get(p.incomerA) ?? 0) + 1); } });
    for (const [a, n] of breakers) add(`sync-mccb-${a}`, "Electrical", `MCCB ${num(a)} A`, icuText(dutyOf(d, undefined, rows[0].vac)), "unit", n, "Listrik, Proteksi");
    for (const [a, n] of incomers) add(incomers.size > 1 ? `sync-incomer-${a}` : "sync-incomer", "Electrical", `Incomer ${num(a)} A`, icuText(dutyOf(d, undefined, rows[0].vac)), "unit", n, "Listrik, Proteksi");
    const spd = lightning(d.site).spd;
    if (p0?.spdUc) add("sync-spd-ac", "Electrical", `SPD AC tipe ${spd}`, `Uc ${num(p0.spdUc)} V`, "unit", s.acPanels.length, "Listrik, Proteksi");
    if (p0?.spdUc) add("sync-spd-fuse", "Electrical", "Fuse untuk SPD AC", "Sesuai datasheet SPD", "pcs", s.acPanels.length * (rows[0].threePhase ? 3 : 1), "Diagram satu garis, satu tiap fase");
    // String fuses, where the module cannot take the current of the strings beside it.
    const fuses = new Map<string, number>();
    rows.forEach((r, i) => { const f = protection(d, rows, i)?.dc[0].picked; if (f?.startsWith("gPV")) fuses.set(f, (fuses.get(f) ?? 0) + 2 * r.strings); });
    for (const [f, n] of fuses) add(`sync-fuse-${f.replace(/\D+/g, "")}`, "Electrical", `Fuse string ${f}`, `${num(dcV)} V DC atau lebih`, "pcs", n, "Dua tiap string, kutub plus dan minus");
    // What the single line diagram draws besides: listed unless the inverter has it built in.
    const separate = (v: string | undefined) => !v?.startsWith(BUILT_IN), open = (v: string | undefined) => (v ? "" : ", bawaan inverter atau terpisah belum dipastikan");
    if (separate(d.site.dcIsolator)) add("sync-dc-isolator", "Electrical", "Isolator DC", `Ue ≥ ${num(dcV)} V${open(d.site.dcIsolator)}`, "unit", rows.length, "Diagram satu garis, QD");
    if (separate(d.site.dcSpd)) add("sync-dc-spd", "Electrical", `SPD DC tipe ${spd}`, `Ucpv ≥ ${num(dcV)} V${open(d.site.dcSpd)}`, "unit", rows.length, "Diagram satu garis, FD");
    add("sync-acdb", "Electrical", "Panel ACDB, enclosure", "Ukuran dan IP dari pembuat panel", "unit", s.acPanels.length, "Diagram satu garis");
    for (const j of joinList(d, rows)) add(`sync-join-${j.inverter + 1}-${j.mppt}`, "Electrical", j.kind === "box" ? `Combiner box DC, ${num(j.strings)} masukan` : "Konektor Y, pasang", `${j.tag}. ${num(dcV)} V DC atau lebih, arus ${num(1.25 * j.iscA, 1)} A atau lebih`, j.kind === "box" ? "unit" : "set", j.kind === "box" ? 1 : j.strings - 1, `${j.label} MPPT ${j.mppt}`);
    for (const j of joinList(d, rows)) add(`sync-join-cable-${j.inverter + 1}-${j.mppt}`, "Cable", j.out ? `${j.out.label}, keluaran ${j.tag}` : `Kabel keluaran ${j.tag}`, j.out ? "1,5 kV DC, plus dan minus" : "Penampang dari pembuat combiner box", "m", j.outM && j.out ? 2 * j.outM : null, j.outM ? `2 × ${num(j.outM, 1)} m` : "Isi panjang kabel keluaran di layar String");
    const list = cableList(d, rows), main = list.cables.filter((c) => c.kind === "main");
    // The cable to the service panel, once its length and size are known; several in parallel count one each.
    const known = main.filter((c) => c.lengthM !== null && c.sizeMm2 !== null);
    if (known.length) add("sync-main-cable", "Cable", `Kabel AC ${num(known[0].sizeMm2)} mm², ACDB ke ${s.acPanels.length > 1 ? "trafo" : "LVMDP"}`, known[0].type, "m", known.reduce((a, c) => a + c.lengthM!, 0), `${num(known.length)} kabel, panjang dari jadwal kabel`);
    else if (main.length) add("sync-main-cable", "Cable", "Kabel AC ke panel induk", "Penampang menunggu panjang", "m", null, "Isi Panjang kabel ACDB ke LVMDP di Data lapangan");
    if (s.acPanels.length > 1) add("sync-trafo", "Electrical", "Trafo step up", "Ukuran usulan di EL-001, pastikan dengan PLN", "unit", s.acPanels.length, "Diagram satu garis, satu tiap panel AC");
    const glanded = list.cables.filter((c) => c.kind === "ac" || c.kind === "main").length;
    add("sync-gland", "Electrical", "Cable gland kabel AC", "Ukuran mengikuti diameter kabel", "pcs", 2 * glanded, "2 per kabel AC, di kedua ujung");
    const out = list.cables.reduce((n, c) => n + (c.route && (c.kind === "dc" || c.kind === "ac" || c.kind === "main") ? Math.max(0, c.route.mm - (c.route.use ? c.route.use.to - c.route.use.from : 0)) / 1000 : 0), 0);
    if (out) add("sync-conduit", "Cable Tray", d.site.outsideTray ? `Pelindung kabel: ${d.site.outsideTray.toLowerCase().replace("pvc", "PVC")}` : "Pelindung kabel di luar tray, jenis belum dipilih", d.site.conduit ?? "Ukuran belum diisi", "m", out, "Panjang kabel di luar tray, satu kabel satu jalur");
    add("sync-signs", "Electrical", "Label dan rambu peringatan", "Lihat lembar SG-001", "pcs", rows.length * 2 + s.acPanels.length + 3, "Inverter, pemisah DC, panel, meter dan akses atap");
    add("sync-markers", "Electrical", "Penanda kabel dan string", "Lihat jadwal kabel", "pcs", 2 * (list.cables.length + strings), "Dua per kabel dan dua per string");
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
  for (const l of [...kitLines(d, layout), ...extraLines(d, layout)]) add(l.id, l.category, l.description, l.specification, l.unit, l.quantity, l.from);
  const rods = d.pins?.filter((q) => q.kind === "electrode").length ?? 0;
  add("sync-earth", "Grounding", "Elektroda bumi", "Panjang dan diameter di EL-003", "set", rods || d.site.earthRods || null, rods ? "Titik elektroda di denah" : d.site.earthRods ? "Data lapangan" : "Isi jumlah elektroda di Data lapangan, atau tandai di Gambar");
  if (rods) {
    const g1 = cableList(d, rows).cables.find((c) => c.kind === "earth");
    if (g1?.lengthM) add("sync-earth-cable", "Grounding", d.site.earthMm2 ? `Penghantar pembumian ${num(d.site.earthMm2)} mm² Cu` : "Penghantar pembumian, penampang belum diisi", "Rel PE ke elektroda", "m", g1.lengthM, "Jalur di denah");
  }
  const sized = (racewayLines(out, d, layout) as Line[]).map((l) => ({ ...l, basis: lineBasis(l.id, d, layout) }));
  const vendor = vendorBomOf(layout), keep = new Set(Array.isArray(vendor?.keep) ? vendor.keep : []);
  return vendor ? sized.map((l) => (l.category === "Mounting" && !l.id.startsWith("sync-vendor-") && !keep.has(l.id) ? { ...l, replaced: true } : l)) : sized;
}

/** Microinverters and what connects them; there is no DC cable, isolator or DC surge protection. */
function microLines(d: StudioDesign, add: (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) => void) {
  const m = d.micro!, b = m.branches, known = b.length > 0, ask = "Isi data mikroinverter di layar String";
  add("sync-micro", "Inverter", m.model ?? "Mikroinverter, tipe belum diisi", d.site.microW ? `${num(d.site.microW)} W AC` : "Daya AC belum diisi", "unit", m.per ? m.units.length : null, m.per ? `${num(m.per)} modul per unit` : ask);
  add("sync-micro-trunk", "Cable", "Kabel trunk mikroinverter", d.site.microTrunkMm2 ? `${num(d.site.microTrunkMm2, 1)} mm², dari pabrik` : "Penampang dari pabrik", "m", known ? b.reduce((a, x) => a + x.trunkM, 0) : null, known ? "Antar unit dalam satu cabang" : ask);
  const sizes = new Map<string, number>(), breakers = new Map<number, number>();
  for (const x of b) { if (x.cable && x.runM) sizes.set(x.cable.label, (sizes.get(x.cable.label) ?? 0) + x.runM); if (x.breakerA) breakers.set(x.breakerA, (breakers.get(x.breakerA) ?? 0) + 1); }
  if (!known || b.some((x) => !x.cable)) add("sync-micro-cable-open", "Cable", "Kabel AC cabang ke ACDB", "Penampang menunggu data", "m", null, known ? (m.panel ? "Isi data mikroinverter di layar String" : "Tandai letak panel AC di Gambar") : ask);
  for (const [label, len] of sizes) add(`sync-micro-cable-${label.replace(/\W+/g, "")}`, "Cable", `Kabel AC ${label}`, "Cabang mikroinverter ke ACDB, sudah termasuk PE", "m", len, "Jalur dari unit pertama ke panel AC");
  for (const [a, n] of breakers) add(`sync-mccb-${a}`, "Electrical", `MCB cabang ${num(a)} A`, icuText(dutyOf(d, undefined, m.vac ?? 0)), "unit", n, "Satu tiap cabang");
  const v = m.service;
  if (known) add("sync-micro-main", "Cable", v ? `Kabel AC ${v.runs > 1 ? `${v.runs} × ` : ""}${v.cable.label}` : "Kabel AC ACDB ke LVMDP", v ? "ACDB ke LVMDP" : "Penampang menunggu data", "m", v ? v.lengthM * v.runs : d.site.lvmdpM ?? null, v ? (d.site.lvmdpM ? "Panjang dari Data lapangan" : "Jalur ACDB ke LVMDP di denah") : "Isi panjang ACDB ke LVMDP di Data lapangan atau tandai keduanya di Gambar");
  if (m.incomerA) add("sync-incomer", "Electrical", `Incomer ${num(m.incomerA)} A`, icuText(dutyOf(d, undefined, m.vac ?? 0)), "unit", 1, "Fasa terbeban paling besar");
  add("sync-spd-ac", "Electrical", `SPD AC tipe ${lightning(d.site).spd}`, "Uc menurut sistem jaringan", "unit", 1, "Panel AC");
  add("sync-acdb", "Electrical", "Panel ACDB, enclosure", "Ukuran dan IP dari pembuat panel", "unit", 1, "Diagram satu garis");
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
    const { price, ...line } = l;
    return { ...line, unitPrice: price ?? (same ? n0(s.unitPrice) : 0), ...(price ? { priceFrom: "Menu Baterai" } : same && s.priceFrom ? { priceFrom: s.priceFrom } : {}), riskPct: n0(s?.riskPct), auto: true };
  });
  const own = stored.filter((i) => !isGenerated(i.id) || KEEP.has(i.id) || (n0(i.unitPrice) > 0 && !lines.some((l) => l.id === i.id)))
    .map((i): BoqRow => ({ ...i, quantity: n0(i.quantity), unitPrice: n0(i.unitPrice), riskPct: n0(i.riskPct), from: isGenerated(i.id) && !KEEP.has(i.id) ? "Dari BoQ lama" : "Diisi manual", auto: false }));
  return [...auto, ...own];
}

// A replaced line keeps its price for the day the bill is taken off, with no quantity so nothing that reads the list counts it.
export const toStored = (rows: BoqRow[]): BoqItem[] => rows.map(({ from: _f, auto: _a, basis: _b, replaced, quantity, ...r }) => ({ ...r, quantity: replaced ? 0 : quantity ?? 0 }));

export interface BoqTotals { goods: number; risk: number; beforeTax: number; priced: number; counted: number }
export function boqTotals(all: Array<{ quantity: number | null; unitPrice: number; riskPct?: number; replaced?: boolean }>): BoqTotals {
  const rows = counted(all);
  let goods = 0, risk = 0;
  for (const r of rows) { const v = n0(r.quantity) * n0(r.unitPrice); goods += v; risk += (v * n0(r.riskPct)) / 100; }
  return { goods, risk, beforeTax: goods + risk, priced: rows.filter((r) => n0(r.unitPrice) > 0).length, counted: rows.filter((r) => n0(r.quantity) > 0).length };
}

export function boqCsv(rows: BoqRow[]): string {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const q = (v: unknown) => { const t = String(v ?? ""); const s = typeof v === "string" && /^[=+\-@]/.test(t) ? `'${t}` : t; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const body = counted(rows).map((r, i) => [i + 1, CATEGORY[r.category] ?? r.category, r.description, r.specification, r.unit, r.quantity ?? "", r.from, r.unitPrice || "", r.priceFrom ?? "", r.riskPct || 0, r.quantity && r.unitPrice ? Math.round(r.quantity * r.unitPrice * (1 + (r.riskPct ?? 0) / 100)) : "", r.basis ? basisText(r.basis) : "", r.basis?.formula ?? ""]);
  return "\uFEFF" + [["No", "Kategori", "Uraian", "Spesifikasi", "Satuan", "Qty", "Asal kuantitas", "Harga satuan (Rp)", "Sumber harga", "Cadangan (%)", "Jumlah (Rp)", "Dasar data", "Asal rumus"], ...body].map((l) => l.map(q).join(",")).join("\n");
}
