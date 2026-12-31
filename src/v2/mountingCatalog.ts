// Maker's data that was read in the document named here, page by page. Only figures printed there are filled in;
// what a document gives as a range, or leaves to the engineer, stays in the notes and the field stays empty.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import type { SiteData } from "./siteData";

export type SheetKind = "rail" | "clamp" | "tray";
type SiteValues = Partial<Record<"cantileverPct" | "clampMinMm" | "clampMaxMm" | "trayLenM", number>>;
type MountValues = Partial<Record<"railStockM" | "railKgPerM", number>>;
export interface Sheet {
  id: string; kind: SheetKind; label: string;
  title: string; edition: string; page: string; /** Absent for the company's own datasheet, which is not public. */ url?: string;
  site?: SiteValues; mounting?: MountValues;
  /** Module data holds for this type at this length only. */
  module?: { model: RegExp; longMm: number };
  /** Rails for the ground, or for a roof. Absent: both. */
  on?: "ground" | "roof";
  /** The document also lists the clamps and splices of the set. */
  kit?: boolean;
  /** Largest module the maker lists, long side × short side. */
  maxModule?: [number, number];
  notes: string[];
}
/** The field that names the document, per kind. */
export const SOURCE_KEY = { rail: "railSource", clamp: "clampSource", tray: "traySource" } as const satisfies Record<SheetKind, keyof SiteData>;

const K2 = { kind: "rail" as const, on: "roof" as const, title: "K2 Systems SingleRail", edition: "V4, 05/2019", page: "lembar produk", url: "https://www.vpsolar.com/download/catalog/Strutture/K2/SingleRail/K2_SingleRail_en.pdf" };
export const SHEETS: Sheet[] = [
  { id: "antai-ground-2x9", kind: "rail", on: "ground", label: "Antai Ground Mounting Kits, gording 3,7 m", title: "Antai Ground Mounting Kits, 2×9 Panel Array Package", edition: "lembar data", page: "hal. 2", url: "https://downloads.osw.energy/au/downloads/1757/docs/Antai%20Datasheet%20-%20Ground%20Mounting.pdf",
    mounting: { railStockM: 3.7, railKgPerM: 1.51 }, maxModule: [2300, 1200], kit: true,
    notes: ["Gording 6005-T6, 3.700 mm, 5,6 kg per batang", "Isi kit 18 modul: 12 gording, 32 mid clamp, 8 end clamp, 10 sambungan, 4 rangka, 4 tiang U 3.600 mm", "Kemiringan 20, 25 atau 30°, angin Region A, B1, B2 menurut AS/NZS 1170 (Australia, bukan SNI)", "Fondasi: tiang pancang atau beton. Jarak tiang dan kedalaman tidak ditulis, jadi tetap dari ahli struktur"] },
  { ...K2, id: "k2-sr36-415", label: "K2 SingleRail 36, batang 4,15 m", mounting: { railStockM: 4.15, railKgPerM: 0.76 }, notes: ["0,76 kg/m, panjang lain: 2,10, 3,15 dan 6,10 m", "Jarak dudukan tidak ditulis di lembar ini"] },
  { ...K2, id: "k2-sr50-610", label: "K2 SingleRail 50, batang 6,10 m", mounting: { railStockM: 6.1, railKgPerM: 1 }, notes: ["1,0 kg/m", "Jarak dudukan tidak ditulis di lembar ini"] },
  { ...K2, id: "k2-sr63-610", label: "K2 SingleRail 63, batang 6,10 m", mounting: { railStockM: 6.1, railKgPerM: 1.51 }, notes: ["1,51 kg/m", "Jarak dudukan tidak ditulis di lembar ini"] },
  { id: "antai-pitched", kind: "rail", on: "roof", label: "Antai Pitched Roof, aturan ujung rel", title: "Antai Installation Manual, Pitched Roof Solution", edition: "2019 1.0", page: "hal. 10", url: "https://s3-ap-southeast-2.amazonaws.com/solarbrain/uploads/download/attachment/204/bc697de41a02ed2e220e3b31a516b346.pdf",
    site: { cantileverPct: 50 },
    notes: ["Ujung rel paling panjang 50% dari jarak dudukan", "Panjang batang dan berat rel tidak ditulis: isi dari penawaran vendor", "Torsi ada di manual atap metalnya sebagai rentang: clamp, kaki dan sekrup 10 sampai 12 Nm, sambungan rel 4 sampai 6 Nm (Antai Metal Roof Flush Mounting System, hal. 8)"] },
  { id: "clenergy-solarroof", kind: "rail", on: "roof", label: "Clenergy PV-ezRack SolarRoof, aturan ujung rel", title: "Clenergy PV-ezRack SolarRoof, Code-Compliant Planning and Installation Guide", edition: "AU V1.6", page: "hal. 6", url: "https://cdn.shopify.com/s/files/1/1736/3999/files/PV-ezRack_SolarRoof_Code-Compliant_Planning_and_Installation_Guide_AU_V1.6.pdf",
    site: { cantileverPct: 50 },
    notes: ["Ujung rel paling panjang 50% dari jarak dudukan", "Torsi mid clamp dan end clamp 8 Nm (hal. 15 dan 16): isi di kelompok Clamp", "Tabel jarak dudukannya untuk modul 200 W sepanjang 1.675 mm, jadi tidak dipakai di sini"] },
  { id: "jinko-72hl4-bdv", kind: "clamp", label: "Jinko N-72HL4-BDV, rel melintang", title: "JinkoSolar Global Installation Manual", edition: "15 Agu 2024, A1", page: "Tabel 5, hal. 12", url: "https://portal.segen.co.uk/reseller/docs/JinkoSolar%20Global%20Installation%20Manual_20240815_A1.pdf",
    module: { model: /72HL4-BDV$/i, longMm: 2382 }, site: { clampMinMm: 546, clampMaxMm: 645 },
    notes: ["Seperempat sisi panjang ± 50 mm, beban uji +5400/−2400 Pa. Dihitung untuk 2.382 mm, dibulatkan ke dalam zona", "Clamp paling pendek 50 mm, torsi 16 sampai 20 Nm untuk M8"] },
  { id: "longi-lr5-72hth", kind: "clamp", label: "LONGi LR5-72HTH, zona +5400/−2400 Pa", title: "LONGi Clamping Zone Manual", edition: "2024", page: "hal. 9", url: "https://downloads.osw.energy/au/downloads/1871/docs/Longi%20Clamping%20Zone%20Manual%202024.pdf",
    module: { model: /^LR5-72HTH/i, longMm: 2278 }, site: { clampMinMm: 400, clampMaxMm: 500 },
    notes: ["Zona 200 sampai 620 mm juga boleh, tetapi hanya untuk +2400/−2400 Pa", "Lebar clamp paling kecil 40 mm"] },
  { id: "ja-jam72d40-lb", kind: "clamp", label: "JA Solar JAM72D40 LB, zona +5400/−2400 Pa", title: "JA Solar PV Module Clamp Installation Schematic Manual", edition: "JA-20240115", page: "hal. 5", url: "https://portal.segen.co.uk/reseller/docs/PV%20MODULE%20CLAMP%20INSTALLATION%20SCHEMATIC%20MANUAL-V2%20sweden.pdf",
    module: { model: /^JAM72D40.*LB$/i, longMm: 2333 }, site: { clampMinMm: 450, clampMaxMm: 550 },
    notes: ["Zona 250 sampai 750 mm juga boleh, tetapi hanya untuk +2400/−2400 Pa", "Clamp paling pendek 50 mm, tebal paling kecil 3 mm, torsi 18 sampai 24 Nm untuk M8"] },
  { id: "unistrut-riteway", kind: "tray", label: "Unistrut Riteway, batang 2,4 m", title: "Unistrut Cable Tray, Riteway", edition: "katalog Australia", page: "hal. 34", url: "https://media.mmem.com.au/Datasheets/Unistrut/Unistrut_Riteway.pdf",
    site: { trayLenM: 2.4 },
    notes: ["Lebar 75 sampai 200 mm: 10 kg/m pada jarak penyangga 1,0 m, 6,9 pada 1,2 m, 4,4 pada 1,5 m, 2,5 pada 2,0 m, 1,75 pada 2,4 m", "Lebar 300 mm: 12,8, 8,8, 5,6, 3,2 dan 2,05 kg/m pada jarak yang sama", "Jarak penyangga bergantung berat kabel: pilih dari tabel ini, lalu isi sendiri"] },
];
export const sheetText = (s: Sheet) => `${s.title}, ${s.edition}, ${s.page}`;

type Settings = Record<string, any>;
/** Ours, and the company's own ones this design uses: those are kept with it, so it still reads the same for others. */
export const sheetsOf = (set: Settings | null | undefined): Sheet[] => [...SHEETS, ...((set?.ownSheets ?? []) as Sheet[])];
const holds = (s: Sheet, set: Settings) => Object.entries(s.site ?? {}).every(([k, v]) => set.siteData?.[k] === v) && Object.entries(s.mounting ?? {}).every(([k, v]) => set.mounting?.[k] === v);
/** The document named for this kind, whether or not its numbers are still in place. */
const named = (kind: SheetKind, set: Settings) => sheetsOf(set).find((s) => s.kind === kind && sheetText(s) === set.siteData?.[SOURCE_KEY[kind]] && holds(s, set)) ?? sheetsOf(set).find((s) => s.kind === kind && sheetText(s) === set.siteData?.[SOURCE_KEY[kind]]);
export const sheetOf = (kind: SheetKind, layout: SavedLayout | null | undefined): Sheet | null => { const set = (layout?.settings ?? {}) as Settings, s = named(kind, set); return s && holds(s, set) ? s : null; };

/** Why this document does not hold for the design, or null when it does. */
export function mismatch(s: Sheet, d: Pick<StudioDesign, "module" | "moduleWidthMm" | "moduleHeightMm" | "ground">): string | null {
  const long = Math.max(d.moduleWidthMm, d.moduleHeightMm), short = Math.min(d.moduleWidthMm, d.moduleHeightMm);
  if (s.on && (s.on === "ground") !== d.ground) return s.on === "ground" ? "hanya untuk ground mount" : "hanya untuk atap";
  if (s.module && !(d.module && s.module.model.test(d.module.model))) return "untuk tipe modul lain";
  if (s.module && Math.abs(s.module.longMm - long) > 1) return `untuk panjang ${s.module.longMm} mm, modul di desain ${Math.round(long)} mm`;
  if (s.maxModule && (long > s.maxModule[0] || short > s.maxModule[1])) return `modul paling besar ${s.maxModule[0]} × ${s.maxModule[1]} mm, di desain ${Math.round(long)} × ${Math.round(short)} mm`;
  return null;
}

/** Fills the numbers of a document together with its name; an empty id takes both out again. `own`: the company's datasheets to choose from. */
export function applySheet(settings: Settings | undefined, kind: SheetKind, id: string, own: Sheet[] = []): Settings {
  const set = settings ?? {}, now = named(kind, set), next = [...own, ...sheetsOf(set)].find((s) => s.kind === kind && s.id === id);
  const site = { ...set.siteData }, mounting = { ...set.mounting };
  // Only what the previous document filled in goes; a number typed over it stays.
  if (now) {
    for (const [k, v] of Object.entries(now.site ?? {})) if (site[k] === v) delete site[k];
    for (const [k, v] of Object.entries(now.mounting ?? {})) if (mounting[k] === v) delete mounting[k];
    delete site[SOURCE_KEY[kind]];
  }
  if (next) { Object.assign(site, next.site); Object.assign(mounting, next.mounting); site[SOURCE_KEY[kind]] = sheetText(next); }
  const kept = ((set.ownSheets ?? []) as Sheet[]).filter((s) => s.kind !== kind), ownSheets = next?.id.startsWith("own:") ? [...kept, next] : kept;
  return { ...set, siteData: site, mounting, ...(set.ownSheets || ownSheets.length ? { ownSheets } : {}) };
}

/** A number typed over a document's own is no longer that document's: its name goes, so no drawing prints it. */
export function dropStale(settings: Settings): Settings {
  const site = { ...settings.siteData };
  let changed = false;
  for (const kind of Object.keys(SOURCE_KEY) as SheetKind[]) { const s = named(kind, settings); if (s && !holds(s, settings)) { delete site[SOURCE_KEY[kind]]; changed = true; } }
  return changed ? { ...settings, siteData: site } : settings;
}
