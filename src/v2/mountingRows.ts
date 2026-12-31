// The quantities and loads of the mounting, as the screen and the report both print them.
import type { SavedLayout } from "../engine/layoutStore";
import { basisOf, type Basis, type Piece } from "./basis";
import type { StudioDesign } from "./design";
import { num } from "./format";
import { FOUNDATIONS, groundTables, groundTakeoff, runsOf, takeoffOf } from "./ground";
import { longestSpan, mountingInputs, velocityPressure } from "./mounting";
import { roofUplift } from "./roofUplift";
import { moduleKg } from "./sheets";
import { surveyOf } from "./survey";

const G = 9.80665;
export interface MountingLine { item: string; value: string | null; unit: string; from: string; basis?: Basis }

export function mountingRows(d: StudioDesign, layout: SavedLayout | null): { quantities: MountingLine[]; loads: MountingLine[] } {
  const i = mountingInputs(layout), t = takeoffOf(d.ground, d.roofPanels, i), wind = velocityPressure(i), { kg, oneType } = moduleKg(layout, d);
  const area = d.roofPanels.reduce((n, p) => n + p.w * p.h, 0) / 1e6, rail = d.ground ? "gording" : "rel";
  const g = d.ground ? groundTakeoff(partsTables(layout, d), i) : null;
  const v = (x: number | null) => (x === null ? null : num(x));
  const up = roofUplift(layout, d.ground);
  const on = (piece: Piece) => ({ basis: basisOf(piece, d, layout) });
  const suction: MountingLine = { item: "Hisap angin di atap", unit: "kN/m²", ...(up.from !== "none" && wind
    ? { value: up.low === up.high ? num(wind.q * up.high, 3) : `${num(wind.q * up.low, 3)} sampai ${num(wind.q * up.high, 3)}`, from: `Tekanan kecepatan × koefisien ${up.from === "zones" ? "zona " : ""}${up.detail}, dari ahli struktur` }
    : { value: null, from: up.from === "none" ? up.need : "Isi angin, tinggi, dan eksposur" }) };
  const quantities: MountingLine[] = [
    ...(g ? [
      { item: "Meja", value: num(g.tables), unit: "meja", from: `Baris modul yang rapat, paling banyak ${num(g.mostRows)} baris`, ...on("table") },
      { item: "Rangka", value: v(g.frames), unit: "set", from: g.frames === null ? "Isi jarak antar tiang" : `Tiap paling jauh ${num(i.postSpanM, 2)} m dan di kedua ujung meja`, ...on("frame") },
      { item: "Tiang", value: v(g.posts), unit: "pcs", from: g.posts === null ? "Isi jarak dan jumlah tiang per rangka" : `${num(i.legs)} per rangka`, ...on("frame") },
      { item: i.foundation ? FOUNDATIONS[i.foundation] : "Fondasi", value: v(g.foundations), unit: i.foundation === "strip" ? "blok" : "titik", from: g.foundations === null ? "Pilih jenis fondasi" : i.foundation === "strip" ? "Satu per rangka" : "Satu per tiang", ...on("frame") },
    ] : []),
    { item: `Jalur ${rail}`, value: num(t.rails), unit: "jalur", from: `${num(t.runs)} baris modul × 2`, ...on("rail") },
    { item: `Panjang ${rail}`, value: num(t.railM), unit: "m", from: i.endOverhangMm ? `Panjang tiap baris × 2, lewat ${num(i.endOverhangMm)} mm di tiap ujung` : "Panjang tiap baris × 2", ...on("rail") },
    { item: `Batang ${rail} ${num(i.railStockM, 2)} m`, value: num(t.bars), unit: "batang", from: `Ditambah ${num(i.wastePct, 1)}% potongan`, ...on("rail") },
    { item: `Sambungan ${rail}`, value: num(t.splices), unit: "pcs", from: i.spliceClearMm ? `Dijauhkan ${num(i.spliceClearMm)} mm dari dudukan` : "Batang per jalur dikurangi 1", ...on("splice") },
    ...(t.breaks ? [{ item: `Sambungan muai ${rail}`, value: num(t.breaks), unit: "titik", from: `${d.ground ? "Gording" : "Rel"} menerus paling panjang ${num(i.maxRailM, 1)} m`, ...on("expansion") }] : []),
    { item: "Mid clamp", value: num(t.midClamps), unit: "pcs", from: `Celah antar modul × 2 ${rail}`, ...on("clamp") },
    { item: "End clamp", value: num(t.endClamps), unit: "pcs", from: t.breaks ? `2 tiap potong ${rail} menerus` : `2 ujung tiap jalur ${rail}`, ...on("clamp") },
    ...(g ? [] : [{ item: "Dudukan atap", value: v(t.supports), unit: "pcs", from: t.supports === null ? "Isi jarak dudukan" : i.roofs && [...i.roofs.values()].some((r) => r.purlins) ? `Di atas gording, terpanjang ${num(longestSpan(t) / 1000, 2)} m` : i.cantileverPct ? `Terpanjang ${num(longestSpan(t) / 1000, 2)} m, kantilever ${num(i.cantileverPct)}%` : `Terpanjang ${num(longestSpan(t) / 1000, 2)} m, dan di kedua ujung`, ...on("support") }]),
  ];
  const modules = kg === null ? null : (kg * d.modules * G) / 1000, rails = i.railKgPerM ? (i.railKgPerM * t.railM * G) / 1000 : null, capacity = surveyOf(layout).capacityKnM2;
  const loads: MountingLine[] = [
    { item: "Berat modul", value: kg === null ? null : num(kg * d.modules), unit: "kg", from: kg === null ? (oneType ? "Berat tidak ada di datasheet" : "Lebih dari satu tipe modul") : `${num(d.modules)} × ${num(kg, 1)} kg, datasheet` },
    { item: "Beban mati modul", value: modules === null ? null : num(modules / area, 3), unit: "kN/m²", from: "Berat dibagi luas modul" },
    { item: `Beban mati ${rail}`, value: rails === null ? null : num(rails / area, 3), unit: "kN/m²", from: rails === null ? `Isi berat ${rail}` : `${num(i.railKgPerM, 2)} kg/m, tanpa clamp` },
    ...(g ? [{ item: "Beban mati per tiang", value: modules === null || rails === null || !g.posts ? null : num((modules + rails) / g.posts, 2), unit: "kN", from: modules === null || rails === null || !g.posts ? "Butuh berat modul, berat gording dan jumlah tiang" : "Modul dan gording, belum termasuk rangka" }] : []),
    { item: "Tekanan kecepatan angin", value: wind ? num(wind.q, 3) : null, unit: "kN/m²", from: wind ? `SNI 1727:2020, Kz ${num(wind.kz, 2)}, Kd 0,85` : "Isi angin, tinggi, dan eksposur" },
    g ? { item: "Gaya angin di meja", value: null, unit: "kN", from: "Butuh koefisien gaya dari ahli struktur" } : suction,
    g ? { item: "Daya dukung tanah", value: null, unit: "kN/m²", from: "Butuh uji sondir atau SPT" } : { item: "Kapasitas atap", value: capacity ? num(capacity, 2) : null, unit: "kN/m²", from: capacity ? "Survey" : "Isi di Survey, dari ahli struktur" },
  ];
  return { quantities, loads };
}

/** Tables of all segments; modules of two segments never share a frame. */
export function partsTables(layout: SavedLayout | null, d: StudioDesign) {
  const segs = (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length);
  return segs.length ? segs.flatMap((s) => groundTables(runsOf(true, s.panels as any))) : groundTables(runsOf(true, d.panels));
}
