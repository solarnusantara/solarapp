// What stands behind a quantity: whose data it uses, and where the way of counting comes from.
// Without a named document the line says so, instead of looking as settled as one that has it.
import type { SavedLayout } from "../engine/layoutStore";
import { sourceText } from "../source";
import type { StudioDesign } from "./design";
import { SOURCE_KEY, mismatch, sheetOf, sheetText, sheetsOf, type SheetKind } from "./mountingCatalog";
import { approvalText } from "./siteData";

export const GENERIC = "Masih generik, belum divalidasi";
export interface Basis { /** Document or person the product data comes from. null: generic. */ source: string | null; /** Where the way of counting comes from. */ formula: string; /** Why a named document does not count. */ note?: string }

const GEOMETRY = "geometri layout";
/** Checked in mountingCatalog.test.ts against the packing lists of both kits. */
const KITS = "Jumlahnya sama dengan isi kit Antai 2×9 dan Schletter PvMax-S 2×11";
export const FORMULA = {
  rail: `Asal rumus: ${GEOMETRY}, 2 jalur per baris modul. Jumlah batang sama dengan isi kit Antai 2×9`,
  splice: `Asal rumus: ${GEOMETRY}, batang per jalur dikurangi 1. Kit Antai 2×9 berisi 10, hitungan ini 8`,
  expansion: "Asal rumus: batas rel menerus dari manual rel",
  clamp: `Asal rumus: ${GEOMETRY}, 2 jalur per baris modul. ${KITS}`,
  support: `Asal rumus: ${GEOMETRY} dibagi jarak dudukan yang diisi. Jaraknya bukan hasil hitungan kekuatan`,
  table: `Asal rumus: ${GEOMETRY}`,
  frame: `Asal rumus: ${GEOMETRY} dibagi jarak antar tiang yang diisi. Bukan dari standar beban, dan kekuatannya belum dihitung`,
  dcCable: "Asal rumus: panjang jalur di denah × 2 kutub. Kuat hantar arus dari EN 50618",
  acCable: "Asal rumus: panjang jalur di denah. Kuat hantar arus dari IEC 60364-5-52",
  pe: "Asal rumus: panjang kabel AC, penampang mengikuti kabel fasanya",
  mc4: "Asal rumus: 2 pasang per string. Batas tegangan bergantung tipe: Stäubli MC4 sampai 1.100 V DC (IEC), MC4-Evo stor 1.500 V DC",
  tray: "Asal rumus: panjang jalur di denah dan data batang tray",
  parts: `Asal rumus: ${GEOMETRY} × jumlah per titik`,
  other: "Asal rumus: jumlah dari denah dan diagram satu garis",
} as const;
export type Piece = keyof typeof FORMULA;

function fromSheet(kind: SheetKind, d: StudioDesign, layout: SavedLayout | null): Omit<Basis, "formula"> {
  const text = sourceText((d.site as any)[SOURCE_KEY[kind]]), sheet = sheetOf(kind, layout);
  const wrong = sheet && mismatch(sheet, d);
  if (wrong) return { source: null, note: `${sheet.label}: ${wrong}` };
  // The name of a document we hold, beside numbers that are not its own.
  if (!sheet && sheetsOf(layout?.settings as any).some((s) => sheetText(s) === text)) return { source: null, note: "Angkanya sudah diubah dari datasheet yang dipilih" };
  return { source: text || null };
}
const DATA: Partial<Record<Piece, SheetKind>> = { rail: "rail", splice: "rail", expansion: "rail", tray: "tray" };

/** A module manual says where the clamp may sit, not which clamp it is; only a kit or a packing list names the clamp. */
function clampData(d: StudioDesign, layout: SavedLayout | null): Omit<Basis, "formula"> {
  const rail = sheetOf("rail", layout), parts = sourceText(d.site.smallSource);
  if (rail?.kit && !mismatch(rail, d)) return { source: sheetText(rail) };
  if (parts) return { source: parts };
  const zone = fromSheet("clamp", d, layout);
  return { source: null, note: zone.source ? `Zona jepit dari ${zone.source}; tipe clamp belum ada datasheet` : zone.note };
}

export function basisOf(piece: Piece, d: StudioDesign, layout: SavedLayout | null): Basis {
  const formula = FORMULA[piece], kind = DATA[piece];
  if (piece === "clamp") return { ...clampData(d, layout), formula };
  if (kind) {
    const sheet = sheetOf(kind, layout), data = fromSheet(kind, d, layout);
    // A manual that only gives the end rule says nothing about the bar.
    if (sheet && kind === "rail" && data.source && !sheet.mounting) return { source: null, note: `${sheet.label}: panjang batang dan berat rel tidak ada di dokumen itu`, formula };
    return { ...data, formula };
  }
  if (piece === "support") return { source: sourceText(d.site.attachSource) || null, formula };
  if (piece === "frame") return { source: approvalText(d.site), formula };
  if (piece === "parts") return { source: sourceText(d.site.smallSource) || null, formula };
  return { source: null, formula };
}

/** Lines counted from the drawing alone, or already naming a document or a chosen product. */
const PIECES: Array<[RegExp, Piece]> = [
  [/^sync-mt-rail$/, "rail"], [/^sync-mt-splice$/, "splice"], [/^sync-mt-(mid|end)$/, "clamp"], [/^sync-mt-support$/, "support"], [/^sync-mt-(frame|post|found)$/, "frame"],
  [/^sync-mp-(endcap|jumper|bolt-|screw|seal|pad|clip|lug|small)/, "parts"], [/^sync-(kit-tray$|mp-tray-)/, "tray"],
  [/^sync-(dc-cable|join-cable-)/, "dcCable"], [/^sync-(ac-cable|main-cable|batt-cable|micro-cable-|micro-main|micro-trunk)/, "acCable"], [/^sync-(pe|earth-cable)$/, "pe"], [/^sync-mc4$/, "mc4"],
  [/^sync-(mccb-|incomer|spd-|fuse-|dc-isolator|dc-spd|acdb|join-|gland|conduit|signs|markers|earth$|batt-mccb)/, "other"],
];
/** null: a chosen module or inverter, a vendor's own bill, or a line somebody typed. */
export function lineBasis(id: string, d: StudioDesign, layout: SavedLayout | null): Basis | null {
  const piece = PIECES.find(([re]) => re.test(id))?.[1];
  return piece ? basisOf(piece, d, layout) : null;
}
export const basisText = (b: Basis) => (b.source ? `Data: ${b.source}` : b.note ? `${GENERIC}. ${b.note}` : GENERIC);
