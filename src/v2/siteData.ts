// What only the site, the utility, a datasheet or an engineer can tell. Everything here is typed by a person and says
// who it comes from; a value nobody gave stays empty, and the sheet that needs it points back to its field.
import { namedSources } from "../source";
import { IEC_AC_CABLES } from "../electricalEngine";
import { purlinPitch } from "./roof/facts";
import type { SavedLayout } from "../engine/layoutStore";
import { readSupply } from "./grid/supply";
import { num } from "./format";
import type { ModuleId } from "./steps";
import { MOUNT_GROUPS, type MountSite } from "./mountingSite";
import { LPS_GROUP, type LightningSite } from "./lightning";
import { MLPE_GROUPS, type MlpeSite } from "./mlpeSite";

export interface SiteData extends MountSite, LightningSite, MlpeSite {
  trafoKva?: number; trafoUkPct?: number; iscMaxKa?: number; iscMinKa?: number; iscOne?: string; skMaxMva?: number; skMinMva?: number; skOne?: string;
  /** Stored before the figures were told apart: PLN's current, what it was called, and the short circuit power. */ iscKa?: number; iscKind?: string; gridSkMva?: number; mvPoint?: string; trafoPlace?: string;
  lvmdpMainA?: number; lvmdpBusA?: number; meter?: string; earthing?: string; lvmdpM?: number;
  dcIsolator?: string; dcSpd?: string; uvV?: number; ovV?: number; ufHz?: number; ofHz?: number;
  dropRoute?: string; trayWmm?: number; trayHmm?: number; electrode?: string; peRoute?: string;
  trayFillPct?: number; trayFillSource?: string; traySizes?: string; conduitFillPct?: number; conduitFillSource?: string; conduitIdMm?: number; conduitSizes?: string; dcOdMm?: number; acOdMm?: number; peOdMm?: number; dcExtraM?: number; outsideTray?: string; conduit?: string; earthMm2?: number; earthOhm?: number; moduleMaxFuseA?: number; exportKw?: number; earthRods?: number;
  purlinDir?: string; purlinPitchMm?: number; purlinFirstMm?: number; frame?: string; foundation?: string;
  approvedBy?: string; approvedNo?: string; approvedAt?: string; approvedDoc?: string;
  docInverter?: string; docShort?: string; docFlow?: string; docHarmonics?: string; docStability?: string; docForecast?: string;
  // What the grid study needs beside the above.
  iscKaAt?: string; trafoPkKw?: number; trafoTapPct?: number; sourcePct?: number; sourceMinPct?: number; capSteps?: number; lvmdpIpkKa?: number; acdbIpkKa?: number; gridXr?: number; trafoCableM?: number; trafoCableMm2?: string; trafoCableRuns?: number; trafoLvM?: number;
  loadPeakKw?: number; loadDayMinKw?: number; loadNormalKw?: number; loadPf?: number;
  lvmdpIcuKa?: number; lvmdpIcwKa?: number; acdbBusA?: number; acdbIcuKa?: number; acdbIcwKa?: number;
  invFaultA?: number; invPf?: number; invPfMode?: string; harmSpectrum?: string; harmSource?: string; invThdPct?: number; harmUnit?: string; lvXr?: number; iscPoint?: string; capKvar?: number; rideThrough?: string;
  /** An engineer's sign-off; it holds only while the study still computes to `key`. */
  engSign?: { name: string; no: string; at: string; key: string };
  /** The study key each attached study was recorded for; it lapses when the design moves on. */ docFor?: Partial<Record<"docShort" | "docFlow" | "docHarmonics" | "docStability", string>>;
}
export type SiteKey = keyof SiteData;
export const siteOf = (layout: SavedLayout | null): SiteData => {
  const site = migrateSite((layout?.settings as any)?.siteData ?? {}), mm = purlinPitch(layout).mm ?? undefined;
  return namedSources(mm === site.purlinPitchMm ? site : { ...site, purlinPitchMm: mm });
};

/** Something a sheet still lacks. `key`: a person has to bring it from outside. `to`: it can be settled in the design now. */
export interface Gap { text: string; key?: SiteKey; to?: ModuleId; /** Two things said that cannot both be true. */ clash?: boolean }

/** Where the utility's fault current was read. */
export const ISC_MV = "Di 20 kV", ISC_LV = "Di tegangan rendah";
export const AT_TERMINALS = "Terminal trafo", AT_LVMDP = "LVMDP", ISC_MAX = "Maksimum", ISC_MIN = "Minimum", PERCENT = "Ya, memang persen", ONE = "Ya, dipakai sebagai maksimum dan minimum";
export const BUILT_IN = "Bawaan inverter", SEPARATE = "Terpisah";
export const PURLIN = { across: "Melintang lereng", along: "Searah lereng" } as const;
export interface Field { key: SiteKey; label: string; kind: "number" | "text" | "choice" | "date"; unit?: string; digits?: number; min?: number; max?: number; options?: string[]; hint?: string; when?: (c: SiteContext) => boolean }
export interface SiteContext { ground: boolean; /** More than one AC panel, each with a transformer of its own. */ many: boolean; /** Capacity class of the regulation, 0 to 4. */ cls: number; roofType?: string; /** Optimisers or microinverters, once chosen. */ mlpe?: string }
export interface Group { id: string; title: string; from: string; fields: Field[] }
const roof = (c: SiteContext) => !c.ground, one = (c: SiteContext) => !c.many, asked = (from: number) => (c: SiteContext) => !c.ground && c.cls >= from;
/** Choices of the transformer cable, the same list the calculation picks from. */
const AC_CABLE_NAMES = IEC_AC_CABLES.map((x) => x.label);
const study = (from = 2) => asked(from), studyOne = (c: SiteContext) => asked(2)(c) && !c.many, studyMany = (c: SiteContext) => asked(2)(c) && c.many;
/** A current once stored with what PLN called it moves to that field. One nobody called stays, and is asked about. */
export function migrateSite(site: SiteData): SiteData {
  const { iscKa, iscKind, ...rest } = site, key = iscKind === ISC_MAX ? "iscMaxKa" : iscKind === ISC_MIN ? "iscMinKa" : null;
  return iscKa === undefined || !key ? site : { ...rest, [key]: rest[key] ?? iscKa };
}
/** A statement about a value lapses with the value: the unit of a small spectrum is confirmed for one spectrum. */
export function lapse(was: Partial<SiteData> | undefined, next: Record<string, unknown>): Record<string, unknown> {
  if (next.harmSpectrum !== was?.harmSpectrum || next.invThdPct !== was?.invThdPct) delete next.harmUnit;
  return next;
}
/** What the grid study of the Listrik step needs; typed there or on the field data page, once. */
export const STUDY_GROUPS: Group[] = [
  { id: "net", title: "Jaringan untuk kajian PLN", from: "PLN, pelat nama trafo dan survey", fields: [
    { key: "skMaxMva", label: "Daya hubung singkat maksimum di 20 kV", kind: "number", unit: "MVA", digits: 1, min: 1, max: 10000, when: study(), hint: "Dari PLN. Untuk menilai pemutus." },
    { key: "skMinMva", label: "Daya hubung singkat minimum di 20 kV", kind: "number", unit: "MVA", digits: 1, min: 1, max: 10000, when: study(), hint: "Dari PLN. Untuk menilai tegangan dan harmonisa." },
    { key: "skOne", label: "PLN hanya memberi satu angka daya", kind: "choice", options: [ONE], when: study(), hint: "Hanya kalau surat PLN memang cuma memuat satu angka. Ditulis di lembar." },
    { key: "gridXr", label: "Rasio X/R jaringan", kind: "number", digits: 1, min: 0.1, max: 100, when: study(), hint: "Dari PLN, kalau ada." },
    { key: "iscPoint", label: "Arus PLN di tegangan rendah diukur di", kind: "choice", options: [AT_TERMINALS, AT_LVMDP], when: studyOne, hint: "Belum tahu: keduanya dihitung." },
    { key: "lvXr", label: "Rasio X/R di titik tegangan rendah", kind: "number", digits: 1, min: 0.1, max: 100, when: studyOne, hint: "Hanya dipakai bersama arus PLN di tegangan rendah. Kosong: dihitung dengan 1 dan 10." },
    { key: "sourcePct", label: "Tegangan sumber tertinggi", kind: "number", unit: "%", digits: 1, min: 80, max: 115, when: study(), hint: "Persen dari nominal, hasil ukur atau dari PLN." },
    { key: "sourceMinPct", label: "Tegangan sumber terendah", kind: "number", unit: "%", digits: 1, min: 80, max: 115, when: study(), hint: "Persen dari nominal, hasil ukur atau dari PLN." },
    { key: "trafoPkKw", label: "Rugi beban trafo (Pk)", kind: "number", unit: "kW", digits: 2, min: 0.1, max: 500, when: study(), hint: "Di pelat nama atau lembar uji trafo." },
    { key: "trafoTapPct", label: "Posisi tap trafo", kind: "number", unit: "%", digits: 1, min: -10, max: 10, when: study(), hint: "Positif menaikkan tegangan sisi 400 V. Tap nominal: isi 0." },
    { key: "trafoCableM", label: "Panjang kabel trafo ke LVMDP", kind: "number", unit: "m", digits: 1, min: 1, max: 2000, when: studyOne, hint: "Trafo di sebelah panel: isi panjang busbar atau kabel pendeknya." },
    { key: "trafoCableMm2", label: "Kabel trafo ke LVMDP", kind: "choice", options: AC_CABLE_NAMES, when: study(), hint: "Kosong pada beberapa trafo berarti dipilih dari arusnya." },
    { key: "trafoCableRuns", label: "Jumlah kabel paralel", kind: "number", digits: 0, min: 1, max: 12, when: study() },
    { key: "trafoLvM", label: "Panjang kabel tiap trafo ke ACDB", kind: "number", unit: "m", digits: 1, min: 1, max: 2000, when: studyMany },
    { key: "lvmdpIcuKa", label: "Icu pemutus di LVMDP", kind: "number", unit: "kA", digits: 1, min: 1, max: 200, when: studyOne },
    { key: "lvmdpIcwKa", label: "Ketahanan busbar LVMDP (Icw)", kind: "number", unit: "kA", digits: 1, min: 1, max: 200, when: studyOne },
    { key: "lvmdpIpkKa", label: "Arus puncak tahan LVMDP (Ipk)", kind: "number", unit: "kA", digits: 1, min: 1, max: 500, when: studyOne },
    { key: "acdbIcuKa", label: "Icu pemutus di ACDB", kind: "number", unit: "kA", digits: 1, min: 1, max: 200, when: study() },
    { key: "acdbIcwKa", label: "Ketahanan busbar ACDB (Icw)", kind: "number", unit: "kA", digits: 1, min: 1, max: 200, when: study() },
    { key: "acdbIpkKa", label: "Arus puncak tahan ACDB (Ipk)", kind: "number", unit: "kA", digits: 1, min: 1, max: 500, when: study() },
    { key: "acdbBusA", label: "Kemampuan busbar ACDB", kind: "number", unit: "A", min: 10, max: 10000, when: study() },
    { key: "capKvar", label: "Kapasitor bank", kind: "number", unit: "kvar", digits: 0, min: 0, max: 100000, when: study(), hint: "Isi 0 kalau tidak ada." },
    { key: "capSteps", label: "Jumlah langkah kapasitor bank", kind: "number", digits: 0, min: 1, max: 24, when: study(), hint: "Langkah yang sama besar. Satu kalau hanya hidup atau mati." }] },
  { id: "beban", title: "Beban pelanggan", from: "meter, tagihan PLN atau pengukuran", fields: [
    { key: "loadPeakKw", label: "Beban puncak", kind: "number", unit: "kW", digits: 1, min: 0.1, max: 200000, when: study() },
    { key: "loadNormalKw", label: "Beban siang normal", kind: "number", unit: "kW", digits: 1, min: 0, max: 200000, when: study() },
    { key: "loadDayMinKw", label: "Beban siang terendah", kind: "number", unit: "kW", digits: 1, min: 0, max: 200000, when: study(), hint: "Misalnya hari libur." },
    { key: "loadPf", label: "Faktor daya beban", kind: "number", digits: 2, min: 0.3, max: 1, when: study(), hint: "cos φ, dari tagihan atau pengukuran." }] },
  { id: "inv-grid", title: "Inverter untuk kajian PLN", from: "datasheet dan laporan uji inverter", fields: [
    { key: "invFaultA", label: "Arus hubung singkat maksimum inverter", kind: "number", unit: "A", digits: 1, min: 1, max: 10000, when: study(), hint: "Per unit, di sisi AC. Di datasheet: max. output fault current." },
    { key: "invPf", label: "Faktor daya yang disetel", kind: "number", digits: 2, min: 0.8, max: 1, when: study(), hint: "Setelan pabrik biasanya 1,00." },
    { key: "invPfMode", label: "Arah daya reaktif", kind: "choice", options: ["Menyerap daya reaktif", "Memberi daya reaktif"], when: study(), hint: "Menyerap menurunkan tegangan." },
    { key: "harmSpectrum", label: "Spektrum arus harmonisa", kind: "text", when: study(), hint: "Persen arus nominal per orde 2 sampai 50, contoh: 3=0,5; 5=1,8; 14-50=0; genap=0. Nol hanya kalau laporan uji menyatakannya." },
    { key: "harmSource", label: "Sumber spektrum", kind: "text", when: study(), hint: "Nomor laporan uji atau nama berkas pabrik." },
    { key: "invThdPct", label: "THDi inverter", kind: "number", unit: "%", digits: 2, min: 0, max: 40, when: study(), hint: "Dari datasheet. Tidak boleh di bawah jumlah spektrum lebih dari 10 %; kalau lebih besar, spektrum dinaikkan mengikutinya." },
    { key: "harmUnit", label: "Spektrum di bawah 1 %: satuannya sudah dicek", kind: "choice", options: [PERCENT], when: study(), hint: "Hanya kalau totalnya memang sekecil itu dalam persen." },
    { key: "rideThrough", label: "Setelan ride-through inverter", kind: "text", when: study(3), hint: "Batas dan waktu tahan tegangan dan frekuensi." }] },
];
export const GROUPS: Group[] = [
  { id: "grid", title: "Trafo dan titik sambung", from: "PLN atau pelat nama trafo", fields: [
    { key: "trafoKva", label: "Daya trafo", kind: "number", unit: "kVA", min: 1, max: 100000 },
    { key: "trafoUkPct", label: "Impedansi trafo (uk)", kind: "number", unit: "%", digits: 2, min: 1, max: 20, hint: "Tertulis di pelat nama sebagai uk, Ucc atau impedance." },
    { key: "iscMaxKa", label: "Arus hubung singkat maksimum dari PLN", kind: "number", unit: "kA", digits: 1, min: 0.1, max: 300, hint: "Boleh kosong. Kalau kosong, dihitung dari daya dan impedansi trafo." },
    { key: "iscMinKa", label: "Arus hubung singkat minimum dari PLN", kind: "number", unit: "kA", digits: 1, min: 0.1, max: 300, hint: "Boleh kosong." },
    { key: "iscOne", label: "PLN hanya memberi satu angka arus", kind: "choice", options: [ONE], hint: "Hanya kalau surat PLN memang cuma memuat satu angka. Ditulis di lembar." },
    { key: "iscKaAt", label: "Level tegangan arus itu", kind: "choice", options: [ISC_MV, ISC_LV], hint: "Wajib kalau arusnya diisi: lihat surat PLN." },
    { key: "mvPoint", label: "Titik sambung 20 kV dan nomor surat PLN", kind: "text", when: (c) => c.many },
    { key: "trafoPlace", label: "Letak trafo yang disetujui", kind: "text", when: (c) => c.many }] },
  { id: "panel", title: "Panel induk dan meter", from: "survey lapangan", fields: [
    { key: "lvmdpMainA", label: "Pemutus utama LVMDP", kind: "number", unit: "A", min: 6, max: 10000, when: one },
    { key: "lvmdpBusA", label: "Kemampuan busbar LVMDP", kind: "number", unit: "A", min: 6, max: 10000, when: one },
    { key: "lvmdpM", label: "Panjang kabel ACDB ke LVMDP", kind: "number", unit: "m", digits: 1, min: 1, max: 5000, when: one, hint: "Sepanjang jalurnya, termasuk naik dan turun." },
    { key: "meter", label: "Meter", kind: "choice", options: ["Langsung, 1 fase", "Langsung, 3 fase", "Lewat trafo arus (CT)", "Tegangan menengah (CT dan PT)"] },
    { key: "earthing", label: "Sistem pembumian", kind: "choice", options: ["TN-C-S", "TN-S", "TT", "IT"] },
    { key: "exportKw", label: "Batas ekspor ke jaringan", kind: "number", unit: "kW", digits: 1, min: 0, max: 100000, hint: "Dari persetujuan PLN. 0 berarti tidak boleh ekspor." }] },
  { id: "inverter", title: "Inverter", from: "datasheet dan setelan pabrik", fields: [
    { key: "moduleMaxFuseA", label: "Fuse seri maksimum modul", kind: "number", unit: "A", min: 5, max: 80, hint: "Hanya kalau data modul tidak memuatnya." },
    { key: "dcIsolator", label: "Isolator DC", kind: "choice", options: [BUILT_IN, SEPARATE] },
    { key: "dcSpd", label: "SPD DC", kind: "choice", options: [`${BUILT_IN}, tipe II`, `${BUILT_IN}, tipe I+II`, `${SEPARATE}, tipe II`, `${SEPARATE}, tipe I+II`] },
    { key: "uvV", label: "Batas tegangan bawah", kind: "number", unit: "V", digits: 1, min: 50, max: 1000 }, { key: "ovV", label: "Batas tegangan atas", kind: "number", unit: "V", digits: 1, min: 50, max: 1500 },
    { key: "ufHz", label: "Batas frekuensi bawah", kind: "number", unit: "Hz", digits: 2, min: 40, max: 50 }, { key: "ofHz", label: "Batas frekuensi atas", kind: "number", unit: "Hz", digits: 2, min: 50, max: 60 },
    { key: "docInverter", label: "Datasheet dan sertifikat anti-islanding", kind: "text", hint: "Nama berkas atau nomor sertifikat yang dilampirkan." }] },
  { id: "route", title: "Jalur kabel dan pembumian", from: "survey lapangan", fields: [
    { key: "dropRoute", label: "Jalur turun dari atap", kind: "text" }, { key: "trayWmm", label: "Lebar tray", kind: "number", unit: "mm", min: 25, max: 2000 }, { key: "trayHmm", label: "Tinggi tray", kind: "number", unit: "mm", min: 15, max: 500 },
    { key: "electrode", label: "Letak elektroda bumi", kind: "text" }, { key: "peRoute", label: "Jalur PE dari rangka ke inverter", kind: "choice", options: ["Satu tray dengan kabel DC", "Jalur sendiri di atap"] },
    { key: "trayFillPct", label: "Batas isi tray", kind: "number", unit: "%", min: 1, max: 100, hint: "Luas kabel dibanding luas penampang tray. Ikuti standar atau konsultan Anda." },
    { key: "trayFillSource", label: "Sumber batas isi tray", kind: "text", hint: "Standar dan pasalnya, atau nama yang menetapkan." },
    { key: "traySizes", label: "Lebar tray yang dijual (mm)", kind: "text", hint: "Dari katalog pemasok, dipisah spasi. Dipakai memilih lebar usulan." },
    { key: "conduitFillPct", label: "Batas isi konduit", kind: "number", unit: "%", min: 1, max: 100, hint: "Ikuti standar atau konsultan Anda." },
    { key: "conduitFillSource", label: "Sumber batas isi konduit", kind: "text" },
    { key: "conduitIdMm", label: "Diameter dalam konduit", kind: "number", unit: "mm", digits: 1, min: 5, max: 300, hint: "Dari katalog konduit yang dipakai." },
    { key: "conduitSizes", label: "Diameter dalam konduit yang dijual (mm)", kind: "text", hint: "Dari katalog pemasok, dipisah spasi." },
    { key: "outsideTray", label: "Kabel di luar tray", kind: "choice", options: ["Dalam konduit PVC", "Dalam konduit baja", "Dalam konduit fleksibel", "Tanam langsung"] },
    { key: "conduit", label: "Ukuran konduit", kind: "text" },
    { key: "dcExtraM", label: "Tambahan naik turun per kabel DC", kind: "number", unit: "m", digits: 1, min: 0, max: 100, hint: "Kosong berarti 4 m." },
    { key: "dcOdMm", label: "Diameter luar kabel DC", kind: "number", unit: "mm", digits: 1, min: 2, max: 60, hint: "Hanya kalau merek yang dibeli berbeda." },
    { key: "acOdMm", label: "Diameter luar kabel AC", kind: "number", unit: "mm", digits: 1, min: 4, max: 150, hint: "Hanya kalau merek yang dibeli berbeda." },
    { key: "peOdMm", label: "Diameter luar kabel PE", kind: "number", unit: "mm", digits: 1, min: 2, max: 60 }] },
  { id: "earth", title: "Elektroda bumi", from: "pengukuran dan perancang", fields: [
    { key: "earthRods", label: "Jumlah elektroda bumi", kind: "number", digits: 0, min: 1, max: 500, hint: "Dari perancang pembumian, kalau titiknya belum ditandai di Gambar." },
    { key: "earthMm2", label: "Penampang penghantar ke elektroda", kind: "number", unit: "mm²", digits: 1, min: 1.5, max: 300 },
    { key: "earthOhm", label: "Tahanan bumi hasil ukur", kind: "number", unit: "Ω", digits: 2, min: 0, max: 1000 }] },
  { id: "roof", title: "Rangka", from: "survey dan ahli struktur", fields: [
    { key: "purlinDir", label: "Arah gording atap", kind: "choice", options: [PURLIN.across, PURLIN.along], when: roof },
    { key: "purlinPitchMm", label: "Jarak antar gording", kind: "number", unit: "mm", min: 200, max: 12000, when: roof }, { key: "purlinFirstMm", label: "Gording pertama dari tepi atap", kind: "number", unit: "mm", min: 0, max: 12000, when: roof, hint: "Gording melintang: dari tepi bawah atap. Searah lereng: dari tepi kiri dilihat dari bawah." },
    { key: "frame", label: "Profil rangka", kind: "text", when: (c) => c.ground }, { key: "foundation", label: "Ukuran fondasi dan nomor uji tanah", kind: "text", when: (c) => c.ground }] },
  { id: "approval", title: "Persetujuan struktur", from: "ahli struktur berlisensi", fields: [
    { key: "approvedBy", label: "Nama", kind: "text" }, { key: "approvedNo", label: "Nomor lisensi", kind: "text" }, { key: "approvedAt", label: "Tanggal", kind: "date" }, { key: "approvedDoc", label: "Nomor surat atau laporan", kind: "text" }] },
  { id: "study", title: "Kajian yang diminta PLN", from: "konsultan atau PLN", fields: [
    { key: "docShort", label: "Analisis hubung singkat", kind: "text", when: asked(2) }, { key: "docFlow", label: "Kajian aliran daya", kind: "text", when: asked(2) }, { key: "docHarmonics", label: "Dampak harmonisa", kind: "text", when: asked(2) },
    { key: "docStability", label: "Kajian stabilitas", kind: "text", when: asked(3) }, { key: "docForecast", label: "Prakiraan cuaca", kind: "text", when: asked(4) }] },
  ...STUDY_GROUPS,
  LPS_GROUP,
  ...MLPE_GROUPS,
  ...MOUNT_GROUPS,
];
export const groupsFor = (c: SiteContext): Group[] => GROUPS.map((g) => ({ ...g, fields: g.fields.filter((f) => f.when?.(c) ?? true) })).filter((g) => g.fields.length);
export const filled = (s: SiteData, k: SiteKey): boolean => s[k] !== undefined && s[k] !== null && s[k] !== "";
const all = (s: SiteData, ...k: SiteKey[]) => k.every((x) => filled(s, x));

/** Highest voltage factor for a low voltage grid that stays within +6 %, IEC 60909-0 table 1. */
const C_MAX = 1.05;
export interface ShortCircuit { ka: number; from: "PLN" | "trafo" }
/** At the terminals of the transformer. Grid and cables before the panel are left out, so the real current is lower. */
export function shortCircuit(s: SiteData, volts: number): ShortCircuit | null {
  // Only a current PLN read on this side counts here; one read at 20 kV says nothing about these terminals.
  // The largest current PLN gave for the low voltage side, whatever it was called.
  const said = Math.max(0, ...readSupply(s).lv.map((c) => c.value));
  if (said) return { ka: said, from: "PLN" };
  if (!s.trafoKva || !s.trafoUkPct) return null;
  // K_T of IEC 60909-0 6.3.3 with all of uk as reactance, so that the figure stays on the safe side.
  const uk = s.trafoUkPct / 100, kt = (0.95 * C_MAX) / (1 + 0.6 * uk);
  return { ka: (C_MAX * s.trafoKva) / (Math.sqrt(3) * volts * uk * kt), from: "trafo" };
}

/** Every gap that a field on the site page closes, by the name the sheets use. */
export function siteGaps(s: SiteData, c: { many: boolean }) {
  const need = (ok: boolean, text: string, key: SiteKey): Gap[] => (ok ? [] : [{ text, key }]), first = (...k: SiteKey[]) => k.find((x) => !filled(s, x)) ?? k[0];
  return {
    short: need(!!shortCircuit(s, 400), "Arus hubung singkat di titik sambung, dari PLN atau data trafo", first("trafoKva", "trafoUkPct")),
    supply: c.many
      ? [...need(filled(s, "mvPoint"), "Titik sambung 20 kV dan syaratnya, dari PLN", "mvPoint"), ...need(filled(s, "trafoPlace"), "Letak trafo, sekarang usulan", "trafoPlace")]
      : [...need(all(s, "lvmdpMainA", "lvmdpBusA", "meter", "trafoKva"), "Data LVMDP, meter dan trafo, dari survey", first("lvmdpMainA", "lvmdpBusA", "meter", "trafoKva")), ...need(filled(s, "lvmdpM"), "Panjang kabel ACDB ke LVMDP, dari survey", "lvmdpM")],
    panel: c.many ? [] : need(all(s, "lvmdpMainA", "meter"), "Data LVMDP dan meter, dari survey", first("lvmdpMainA", "meter")),
    dc: need(all(s, "dcIsolator", "dcSpd"), "Isolator dan SPD DC inverter, dari datasheet", first("dcIsolator", "dcSpd")),
    earthing: need(filled(s, "earthing"), "Sistem pembumian di titik sambung, dari survey", "earthing"),
    drop: need(all(s, "dropRoute", "trayWmm", "trayHmm"), "Jalur turun dan ukuran tray, dari survey", first("dropRoute", "trayWmm", "trayHmm")),
    electrode: need(filled(s, "electrode"), "Letak elektroda, dari survey", "electrode"),
    pe: need(filled(s, "peRoute"), "Jalur PE dari rangka ke inverter", "peRoute"),
    purlin: need(all(s, "purlinDir", "purlinPitchMm", "purlinFirstMm"), "Letak gording atap, dari survey", first("purlinDir", "purlinPitchMm", "purlinFirstMm")),
    frame: need(filled(s, "frame"), "Profil rangka, dari ahli struktur", "frame"), foundation: need(filled(s, "foundation"), "Ukuran fondasi, dari uji tanah", "foundation"),
    approval: need(all(s, "approvedBy", "approvedNo", "approvedAt", "approvedDoc"), "Persetujuan ahli struktur", first("approvedBy", "approvedNo", "approvedAt", "approvedDoc")),
  };
}
export const approvalText = (s: SiteData): string | null => (all(s, "approvedBy", "approvedNo", "approvedAt", "approvedDoc") ? `Persetujuan tercatat: ${s.approvedBy}, ${s.approvedNo}, ${new Date(`${s.approvedAt}T00:00`).toLocaleDateString("id-ID")}, ${s.approvedDoc}.` : null);
