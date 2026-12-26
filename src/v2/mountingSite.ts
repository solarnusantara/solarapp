// What the mounting drawings need from the makers, the module manual, the survey and the structural engineer.
// Every value has a field for its source; nothing here has a default.
import type { Gap, Group, SiteData, SiteKey } from "./siteData";

export interface MountSite {
  endOverhangMm?: number; cantileverPct?: number; maxRailM?: number; breakGapMm?: number; spliceClearMm?: number; railSource?: string;
  clampMinMm?: number; clampMaxMm?: number; clampOverlapMm?: number; midTorqueNm?: number; endTorqueNm?: number; clampSource?: string;
  attachName?: string; ribPitchMm?: number; ribHeightMm?: number; sheetMinMm?: number; seamPitchMm?: number; seamHeightMm?: number; seamTorqueNm?: number;
  rafterWidthMm?: number; tileClearMm?: number; screwSpec?: string; anchorDepthMm?: number; basePlateMm?: number; edgeMinMm?: number; membrane?: string; waterproof?: string; attachSource?: string;
  standOffMm?: number; parapetMm?: number; frameClearMm?: number; frameSource?: string;
  traySpanM?: number; trayLenM?: number; trayRunM?: number; traySpliceExtra?: number; traySource?: string;
  invGapVMm?: number; acdbSameWall?: string;
  acdbWmm?: number; acdbHmm?: number; acdbDmm?: number; acdbFrontMm?: number; acdbMountMm?: number; acdbSource?: string;
  invWmm?: number; invHmm?: number; invDmm?: number; invSideMm?: number; invTopMm?: number; invBottomMm?: number; invMountMm?: number; invTiltDeg?: number; invWall?: string; invSource?: string;
  walkMaterial?: string; walkThkMm?: number; walkSupportMm?: number; walkSource?: string;
  anchorRatingKn?: number; anchorFix?: string; fallClearM?: number; anchorSource?: string;
  padLmm?: number; padWmm?: number; padHmm?: number; padAnchor?: string; padSource?: string;
  boltPerClamp?: number; boltPerSupport?: number; screwPerSupport?: number; sealPerSupport?: number; padPerSupport?: number; clipPerModule?: number; lugPerRail?: number; clampKg?: number; supportKg?: number; smallSource?: string;
}

export type RoofKind = "trapezoid" | "seam" | "tile" | "concrete";
export function roofKind(roofType: string | undefined): RoofKind | null {
  return roofType === "Metal, bentang lebar" ? "trapezoid" : roofType === "Metal, standing seam" ? "seam" : roofType === "Genteng" ? "tile" : roofType === "Dak beton" ? "concrete" : null;
}
export const WALK_MATERIALS = ["Grating FRP", "Grating baja galvanis", "Pelat aluminium bordes"];

type C = Parameters<NonNullable<Group["fields"][number]["when"]>>[0];
type F = Group["fields"][number];
const num = (key: SiteKey, label: string, unit: string, min: number, max: number, more: Partial<F> = {}): F => ({ key, label, kind: "number", unit, min, max, ...more });
const text = (key: SiteKey, label: string, more: Partial<F> = {}): F => ({ key, label, kind: "text", ...more });
const roof = (c: C) => !c.ground, on = (...k: RoofKind[]) => (c: C) => !c.ground && k.includes(roofKind(c.roofType)!);

export const MOUNT_GROUPS: Group[] = [
  { id: "rail", title: "Rel", from: "manual pemasangan rel", fields: [
    num("endOverhangMm", "Rel lewat dari bingkai modul di tiap ujung", "mm", 0, 500), num("cantileverPct", "Kantilever terpanjang, dari jarak dudukan", "%", 1, 60),
    num("maxRailM", "Rel menerus paling panjang", "m", 3, 100, { digits: 1 }), num("breakGapMm", "Celah di sambungan muai", "mm", 0, 300),
    num("spliceClearMm", "Jarak terdekat sambungan rel ke dudukan", "mm", 1, 1000), text("railSource", "Sumber data rel", { hint: "Nama manual, versi dan halaman." })] },
  { id: "clamp", title: "Penjepitan modul", from: "manual modul", fields: [
    num("clampMinMm", "Zona clamp: paling dekat dari ujung modul", "mm", 0, 2000, { hint: "Diukur di sisi panjang, dari sisi pendek ke as clamp." }), num("clampMaxMm", "Zona clamp: paling jauh dari ujung modul", "mm", 1, 2000),
    num("clampOverlapMm", "Clamp menutup bingkai", "mm", 1, 40, { digits: 1 }), num("midTorqueNm", "Torsi mid clamp", "Nm", 1, 100, { digits: 1 }), num("endTorqueNm", "Torsi end clamp", "Nm", 1, 100, { digits: 1 }), text("clampSource", "Sumber data clamp")] },
  { id: "attach", title: "Dudukan atap dan kedap air", from: "pabrik dudukan dan ahli struktur", fields: [
    text("attachName", "Tipe dudukan", { when: roof }),
    num("ribPitchMm", "Jarak antar rusuk atap", "mm", 50, 2000, { when: on("trapezoid") }), num("ribHeightMm", "Tinggi rusuk atap", "mm", 5, 300, { when: on("trapezoid") }), num("sheetMinMm", "Tebal lembar atap terkecil", "mm", 0.2, 5, { digits: 2, when: on("trapezoid") }),
    num("seamPitchMm", "Jarak antar lipatan", "mm", 50, 2000, { when: on("seam") }), num("seamHeightMm", "Tinggi lipatan", "mm", 5, 200, { when: on("seam") }), num("seamTorqueNm", "Torsi sekrup klem lipatan", "Nm", 1, 100, { digits: 1, when: on("seam") }),
    num("rafterWidthMm", "Lebar kaso", "mm", 20, 300, { when: on("tile") }), num("tileClearMm", "Celah kait ke genteng", "mm", 1, 50, { when: on("tile") }),
    num("anchorDepthMm", "Kedalaman tanam angkur", "mm", 20, 500, { when: on("concrete") }), num("basePlateMm", "Sisi pelat dasar", "mm", 50, 1000, { when: on("concrete") }), num("edgeMinMm", "Jarak terdekat ke tepi dak", "mm", 0, 10000, { when: roof }),
    text("membrane", "Lapisan kedap air dak", { when: on("concrete") }),
    text("screwSpec", "Sekrup atau angkur", { when: roof, hint: "Diameter, panjang dan bahan." }), text("waterproof", "Cara menutup lubang supaya tidak bocor", { when: roof, hint: "Misalnya ring karet EPDM dan sealant yang cocok dengan atap." }), text("attachSource", "Sumber data dudukan", { when: roof })] },
  { id: "shape", title: "Potongan atap dan rangka miring", from: "survey dan desain rangka", fields: [
    num("standOffMm", "Jarak bawah modul ke permukaan atap", "mm", 20, 1000, { when: roof }), num("parapetMm", "Tinggi parapet", "mm", 0, 5000, { when: roof }),
    num("frameClearMm", "Jarak tepi bawah modul ke dak", "mm", 20, 3000, { when: on("concrete") }), text("frameSource", "Sumber data potongan", { when: roof })] },
  { id: "traysupport", title: "Penyangga tray", from: "katalog pabrik tray", fields: [
    num("traySpanM", "Jarak penyangga paling jauh", "m", 0.3, 6, { digits: 2 }), num("trayLenM", "Panjang batang tray", "m", 1, 8, { digits: 2 }), num("trayRunM", "Tray menerus sebelum sambungan muai", "m", 3, 200, { digits: 1 }), num("traySpliceExtra", "Penyangga tambahan di tiap sambungan", "pcs", 0, 4, { hint: "Dari katalog, kalau sambungan minta ditopang sendiri." }), text("traySource", "Sumber data tray")] },
  { id: "invwall", title: "Pemasangan inverter", from: "manual inverter", fields: [
    num("invWmm", "Lebar inverter, kalau beda dari katalog", "mm", 100, 3000), num("invHmm", "Tinggi inverter, kalau beda dari katalog", "mm", 100, 3000), num("invDmm", "Tebal inverter, kalau beda dari katalog", "mm", 50, 2000),
    num("invGapVMm", "Jarak tegak antara inverter yang disusun atas bawah", "mm", 0, 3000, { hint: "Tandai susunannya dengan menumpuk pin inverter di denah." }), num("invSideMm", "Ruang bebas samping", "mm", 0, 3000), num("invTopMm", "Ruang bebas atas", "mm", 0, 3000), num("invBottomMm", "Ruang bebas bawah", "mm", 0, 3000),
    num("invMountMm", "Tinggi sisi bawah inverter dari lantai", "mm", 0, 3000), num("invTiltDeg", "Miring ke belakang paling banyak", "°", 0, 90), text("invWall", "Jenis dinding atau rangka"), text("invSource", "Sumber data inverter")] },
  { id: "acdb", title: "Panel ACDB", from: "pembuat panel", fields: [
    num("acdbWmm", "Lebar panel", "mm", 100, 6000), num("acdbHmm", "Tinggi panel", "mm", 100, 3000), num("acdbDmm", "Tebal panel", "mm", 50, 2000),
    num("acdbFrontMm", "Ruang kerja di depan panel", "mm", 0, 3000), num("acdbMountMm", "Tinggi sisi bawah panel dari lantai", "mm", 0, 3000), { key: "acdbSameWall", label: "Panel ACDB satu dinding dengan inverter", kind: "choice", options: ["Ya", "Tidak"] }, text("acdbSource", "Sumber data panel")] },
  { id: "walk", title: "Jalur jalan di atap", from: "pabrik grating", fields: [
    { key: "walkMaterial", label: "Bahan", kind: "choice", options: WALK_MATERIALS }, num("walkThkMm", "Tebal grating", "mm", 2, 100), num("walkSupportMm", "Jarak tumpuan", "mm", 100, 3000), text("walkSource", "Sumber data grating")] },
  { id: "anchor", title: "Angkur tali pengaman", from: "ahli K3 dan ahli struktur", fields: [
    num("anchorRatingKn", "Kekuatan angkur", "kN", 1, 200, { digits: 1 }), text("anchorFix", "Cara pasang angkur"), num("fallClearM", "Ruang jatuh bebas yang dibutuhkan", "m", 0.5, 20, { digits: 1 }), text("anchorSource", "Sumber data angkur")] },
  { id: "pad", title: "Dudukan beton inverter, panel atau trafo", from: "ahli sipil", fields: [
    num("padLmm", "Panjang", "mm", 200, 20000), num("padWmm", "Lebar", "mm", 200, 20000), num("padHmm", "Tebal", "mm", 50, 2000), text("padAnchor", "Angkur alat ke beton"), text("padSource", "Sumber ukuran")] },
  { id: "small", title: "Komponen kecil, jumlah per titik", from: "isi paket pabrik", fields: [
    num("boltPerClamp", "Baut dan mur rel per clamp", "pcs", 0, 8), num("boltPerSupport", "Baut rel per dudukan", "pcs", 0, 8), num("screwPerSupport", "Sekrup atau angkur per dudukan", "pcs", 0, 12, { when: roof }),
    num("sealPerSupport", "Ring atau lembar kedap per dudukan", "pcs", 0, 12, { when: roof }), num("padPerSupport", "Alas pelindung membran per dudukan", "pcs", 0, 4, { when: on("concrete") }),
    num("clipPerModule", "Klip kabel per modul", "pcs", 0, 12), num("lugPerRail", "Lug pembumian per jalur rel", "pcs", 0, 4), num("clampKg", "Berat satu clamp", "kg", 0.01, 5, { digits: 2 }), num("supportKg", "Berat satu dudukan", "kg", 0.05, 100, { digits: 2 }), text("smallSource", "Sumber data komponen")] },
];

/** The field is filled, for the gap lists of the sheets. */
const has = (s: SiteData, k: SiteKey) => s[k] !== undefined && s[k] !== null && s[k] !== "";
/** One line for what a sheet still lacks of these fields; it opens the first empty one. A value without its source also counts. */
export function needs(s: SiteData, text: string, keys: SiteKey[], source?: SiteKey): Gap[] {
  const empty = keys.find((k) => !has(s, k));
  if (empty) return [{ text, key: empty }];
  return source && !has(s, source) ? [{ text: `${text}: sumbernya`, key: source }] : [];
}
