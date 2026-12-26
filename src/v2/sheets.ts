import { cableList } from "./cad/cables";
import { lightning } from "./lightning";
// The figures printed on the cable, grounding and structure sheets. A value nobody supplied is null and
// prints as "-" with the data it needs; nothing here fills a gap with a typical number.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { peSizeMm2, protection, serviceCable, serviceText, type InverterRow } from "./electrical";
import { approvalText } from "./siteData";
import { EARTH_MAX_OHM, groundingInputs, rodOhm } from "./earth";
export { EARTH_MAX_OHM, groundingInputs, rodOhm, type GroundingInputs } from "./earth";
import { num } from "./format";
import { letter } from "./drawings";
import { onRoof } from "../pv/slope";
import { FOUNDATIONS, groundParts, groundTakeoff, takeoffOf } from "./ground";
import { loadNotes } from "./mountingParts";
import { deadLoad, loadWarnings, type LoadPart } from "./roof/deadLoad";
import { mountingInputs, velocityPressure } from "./mounting";
import { surveyOf } from "./survey";

export interface SheetTable { title: string; head: string[]; widths: number[]; rows: string[][]; notes: string[] }
const G = 9.80665;
const AREA_W = 290;

/** Weight of one module, or null when it is unknown or more than one type is drawn. */
export function moduleKg(layout: SavedLayout | null, d: StudioDesign): { kg: number | null; oneType: boolean } {
  const oneType = (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length)
    .every((s: any) => s.moduleWatts === d.moduleWatts && s.moduleWidth === d.moduleWidthMm && s.moduleHeight === d.moduleHeightMm);
  return { kg: oneType ? d.module?.weightKg ?? null : null, oneType };
}

export function cableTable(d: StudioDesign, rows: InverterRow[], layout: SavedLayout | null): SheetTable {
  const s = d.solution!, survey = surveyOf(layout), site = d.site, incomer = s.acPanels.length > 1 ? null : protection(d, rows, 0)?.incomerA ?? null, service = serviceCable(d, rows, incomer);
  return {
    title: "Kabel AC", widths: [0.24, 0.3, 0.14, 0.16, 0.16], head: ["Ruas", "Kabel", "Panjang", "Arus", "Drop tegangan"],
    rows: rows.map((r) => [`${r.label} ke ${s.acPanels.length > 1 ? `ACDB-${r.panel + 1}` : "panel AC"}`, `${s.acCable.label} + PE ${num(peSizeMm2(s.acCable.sizeMm2), peSizeMm2(s.acCable.sizeMm2) % 1 ? 1 : 0)} mm²`, r.acLengthM === null ? "-" : `${num(r.acLengthM, 1)} m`, `${num(r.ibA, 1)} A`, r.acDropPct === null ? "-" : `${num(r.acDropPct, 2)}%`]).concat(service ? [["Panel AC ke LVMDP", serviceText(service), `${num(service.lengthM, 1)} m`, `${num(rows.reduce((a, r) => a + r.ibA, 0), 1)} A`, `${num(service.dropPct, 2)}%`]] : []),
    notes: [
      "Jalur digambar mengikuti sumbu atap dari inverter ke panel AC. Panjang termasuk cadangan 5 m, belum termasuk turun ke lantai bawah.",
      ...(survey.route ? [`Jalur menurut survey: ${survey.route}.`] : []), ...(survey.lvmdp ? [`Lokasi LVMDP: ${survey.lvmdp}.`] : []),
      ...(site.dropRoute ? [`Jalur turun: ${site.dropRoute}.`] : []), ...(site.trayWmm && site.trayHmm ? [`Tray ${num(site.trayWmm)} × ${num(site.trayHmm)} mm.`] : []),
    ],
  };
}

export function groundingTable(d: StudioDesign, layout: SavedLayout | null, rows: InverterRow[]): SheetTable {
  const t = takeoffOf(d.ground, d.roofPanels, mountingInputs(layout)), rail = d.ground ? "gording" : "rel", g = groundingInputs(layout), r = rodOhm(g), s = d.solution;
  const micro = d.micro;
  const known = rows.length ? rows.reduce((a, x) => a + x.acLengthM, 0) : micro?.branches.every((b) => b.runM !== null) ? micro.branches.reduce((a, b) => a + b.runM!, 0) || null : null;
  const pe = s ? peSizeMm2(s.acCable.sizeMm2) : micro?.branches.every((b) => b.cable) && micro.branches.length ? Math.max(...micro.branches.map((b) => peSizeMm2(b.cable!.sizeMm2))) : null;
  const rods = d.pins?.filter((q) => q.kind === "electrode").length || d.site.earthRods || 0, g1 = cableList(d, rows).cables.find((c) => c.kind === "earth");
  const lps = lightning(d.site);
  return {
    title: "Grounding", widths: [0.27, 0.27, 0.16, 0.3], head: ["Bagian", "Ukuran", "Jumlah", "Dasar"],
    rows: [
      [`Bonding ${rail} ke PE`, "Tembaga 6 mm²", `${num(t.rails)} titik`, `IEC 62548, satu titik tiap jalur ${rail}`],
      [`Jumper sambungan ${rail}`, "Tembaga 6 mm²", `${num(t.splices + t.breaks)} pcs`, `Satu tiap sambungan ${rail}`],
      [micro ? "PE cabang ke panel AC" : "PE inverter ke panel AC", pe === null ? "-" : `${num(pe, pe % 1 ? 1 : 0)} mm²`, known === null ? "-" : `${num(known, 0)} m`, "IEC 60364-5-54, mengikuti kabel AC"],
      ["Elektroda bumi", g.rodM && g.rodMm ? `${num(g.rodM, 1)} m, diameter ${num(g.rodMm, 1)} mm` : "belum ada", rods ? `${num(rods)} batang` : "belum ada", r === null ? "Butuh resistivitas tanah dan ukuran batang" : `Satu batang ${num(r, 1)} Ω, tanah ${num(g.soilOhmM)} Ω·m seragam`],
      ["Penghantar rel PE ke elektroda", d.site.earthMm2 ? `${num(d.site.earthMm2)} mm² Cu` : "belum ada", g1?.lengthM ? `${num(g1.lengthM, 0)} m` : "belum ada", g1?.lengthM ? "Jalur di denah" : "Tandai elektroda di Gambar"],
    ],
    notes: [
      `Tahanan bumi harus di bawah ${EARTH_MAX_OHM} Ω (PUIL), dibuktikan dengan pengukuran di lapangan.`,
      ...(r !== null && r > EARTH_MAX_OHM ? [`Satu batang belum cukup: ${num(r, 1)} Ω. Jumlah dan jarak batang ditentukan ahli grounding.`] : []),
      `${d.site.electrode ? `Elektroda: ${d.site.electrode}.` : "Letak elektroda belum ditentukan."} ${d.site.peRoute ? `PE dari ${rail}: ${d.site.peRoute.toLowerCase().replace("dc", "DC")}.` : `Jalur PE dari ${rail} belum ditentukan.`} ${lps.state === "unknown" ? "Penangkal petir tidak termasuk lembar ini." : ""}`.trim(),
      ...lps.notes,
      ...(d.site.earthing ? [`Sistem pembumian di titik sambung ${d.site.earthing}.`] : []),
    ],
  };
}

/** The figures of every ground segment, for the sheet with the side view. */
export function tableTable(d: StudioDesign, layout: SavedLayout | null): SheetTable {
  const i = mountingInputs(layout), all = groundParts(layout, d), parts = all.slice(0, MAX_BLOCKS), n = (v: number | null) => (v === null ? "-" : num(v));
  return {
    title: "Meja per blok", widths: [0.08, 0.1, 0.12, 0.14, 0.14, 0.14, 0.14, 0.14], head: ["Blok", "Meja", "Kemiringan", "Panjang miring", "Lebar di tanah", "Jarak bebas", "Rangka", "Tiang"],
    rows: parts.map((p, k) => { const t = groundTakeoff(p.tables, i); return [letter(k), num(t.tables), `${num(p.tilt, 1)}°`, `${num(p.slopeM, 2)} m`, `${num(p.depthM, 2)} m`, p.gapM === null ? "-" : `${num(p.gapM, 2)} m`, n(t.frames), n(t.posts)]; }),
    notes: [
      ...(all.length > parts.length ? [`${all.length - parts.length} blok lain tidak dimuat di tabel ini.`] : []),
      `Jarak antar tiang: ${i.postSpanM ? `${num(i.postSpanM, 2)} m` : "-"}. Fondasi: ${i.foundation ? FOUNDATIONS[i.foundation] : "-"}. Kedalaman dan ukurannya dari uji tanah dan ahli struktur.`,
      "Letak tiang sepanjang kemiringan, profil rangka dan bentuk fondasi di gambar hanya skema.",
    ],
  };
}

const MAX_BLOCKS = 26;
export function loadTable(d: StudioDesign, layout: SavedLayout | null): SheetTable {
  const inputs = mountingInputs(layout), { kg, oneType } = moduleKg(layout, d), capacity = surveyOf(layout).capacityKnM2 ?? null, wind = velocityPressure(inputs);
  const load = deadLoad(d, layout), weight = (v: number | null) => (v === null ? "-" : `${num((v * G) / 1000, 2)} kN`);
  // Clamps, supports and ballast get a column of their own once any of them weighs something or is missing.
  const added = load.ballasted || load.parts.some((p) => p.clampKg + p.supportKg > 0);
  const sum = (b: LoadPart[], label: string): LoadPart => {
    const all = (read: (p: LoadPart) => number | null) => (b.some((p) => read(p) === null) ? null : b.reduce((a, p) => a + read(p)!, 0));
    const areaM2 = all((p) => p.areaM2)!, totalKg = all((p) => p.totalKg), knownKg = all((p) => p.knownKg)!;
    return { ...b[0], label, n: all((p) => p.n)!, areaM2, modulesKg: all((p) => p.modulesKg), railKg: all((p) => p.railKg), clampKg: all((p) => p.clampKg)!, supportKg: all((p) => p.supportKg)!,
      ballast: load.ballasted ? { blocks: all((p) => p.ballast!.blocks), kg: all((p) => p.ballast!.kg) } : null, supports: all((p) => p.supports), knownKg, totalKg, knM2: totalKg === null ? null : (totalKg * G) / 1000 / areaM2 };
  };
  const blocks = load.parts, shown = blocks.length > MAX_BLOCKS ? [...blocks.slice(0, MAX_BLOCKS - 1), sum(blocks.slice(MAX_BLOCKS - 1), `${blocks.length - MAX_BLOCKS + 1} blok lain`)] : blocks;
  const line = (b: LoadPart) => {
    // A total with a part missing is not printed as a total.
    const extra = b.ballast && b.ballast.kg === null ? null : b.clampKg + b.supportKg + (b.ballast?.kg ?? 0);
    return [b.label, num(b.n), `${num(b.areaM2, 1)} m²`, weight(b.modulesKg), weight(b.railKg), ...(added ? [weight(extra)] : []), b.knM2 === null ? "-" : `${num(b.knM2, 3)} kN/m²`, b.totalKg === null || !b.supports ? "-" : `${num((b.totalKg * G) / 1000 / b.supports, 3)} kN`];
  };
  return {
    title: "Beban mati per blok", widths: added ? [0.12, 0.09, 0.13, 0.13, 0.12, 0.13, 0.15, 0.13] : [0.14, 0.1, 0.14, 0.15, 0.13, 0.18, 0.16],
    head: ["Blok", "Modul", "Luas modul", "Berat modul", d.ground ? "Berat gording" : "Berat rel", ...(added ? ["Tambahan"] : []), "Beban mati", d.ground ? "Per tiang" : "Per dudukan"],
    rows: [...shown.map(line), ...(blocks.length > 1 ? [line(sum(blocks, "Total"))] : [])],
    notes: [
      ...loadWarnings(load).map((w) => `PERINGATAN: ${w}`),
      `${d.ground ? "Daya dukung tanah belum ada, dari uji sondir atau SPT" : (capacity === null ? "Kapasitas atap belum ada, isi di Survey dari ahli struktur" : `Kapasitas atap ${num(capacity, 2)} kN/m²`)}. ${wind ? `Tekanan kecepatan angin ${num(wind.q, 3)} kN/m² (SNI 1727:2020)` : "Tekanan angin belum ada, isi angin, tinggi dan eksposur di Struktur"}.`,
      ...(kg === null ? [oneType ? "Berat modul tidak ada di datasheet." : "Berat modul kosong karena ada lebih dari satu tipe modul."] : []),
      ...(inputs.railKgPerM ? [] : [`Berat ${d.ground ? "gording" : "rel"} belum diisi di Struktur dan mounting, jadi beban mati belum lengkap.`]),
      d.ground ? "Rangka, tiang, clamp, angin dan beban pekerja belum termasuk. Fondasi diputuskan ahli struktur." : `${d.site.clampKg && d.site.supportKg ? "Hisap" : "Clamp dan dudukan yang beratnya belum diisi, hisap"} angin, hujan dan beban pekerja belum termasuk. Kelayakan atap diputuskan ahli struktur.`,
      ...loadNotes(d, layout, kg),
      ...((t) => (t ? [t] : []))(approvalText(d.site)),
    ],
  };
}

export const TABLE_ROW = 4.6;
export const tableHeight = (t: SheetTable) => 8 + (t.rows.length + 1) * TABLE_ROW + 3 + t.notes.length * 3.8;
export const TABLE_W = AREA_W;
