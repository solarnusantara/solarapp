// What people write or attach for the hand-over sheets: notes, sign wording, equipment origin and files.
import type { SavedLayout } from "../engine/layoutStore";

export const NOTE_KEYS = {
  scope: { label: "Lingkup pekerjaan", text: "Pasokan, pemasangan, pengujian dan serah terima sistem PV sesuai gambar ini.\nTermasuk modul, inverter, kabel, proteksi, pembumian, tray dan penyangga modul yang tampak di gambar dan daftar material.\nTidak termasuk perkuatan struktur, perubahan panel utama dan pekerjaan sipil yang tidak disebut di gambar." },
  general: { label: "Catatan umum", text: "Cocokkan ukuran di lapangan sebelum memotong atau memasang.\nPerubahan dari gambar harus disetujui perancang dan dicatat di gambar terpasang.\nKabel string diberi tanda di kedua ujung sesuai jadwal kabel.\nKonektor plus dan minus yang dipasangkan harus satu merek dan satu seri.\nJangan membuka konektor DC saat berbeban.\nLubang pada atap ditutup kedap air." },
  om: { label: "Operasi dan perawatan", text: "Periksa produksi dan pesan gangguan inverter secara berkala.\nBersihkan modul saat permukaannya dingin, tanpa menginjak modul.\nPeriksa klem, penyangga, kabel, konektor, tray dan sambungan pembumian.\nKencangkan ulang sambungan listrik sesuai petunjuk pabrik, hanya oleh teknisi dan dalam keadaan tanpa tegangan." },
  emergency: { label: "Keadaan darurat", text: "Kalau ada asap, api atau bagian bertegangan yang terbuka, jauhi array dan hubungi pemadam.\nBeri tahu bahwa di atap ada PLTS: sisi DC tetap bertegangan selama modul kena cahaya." },
} as const;
export type NoteKey = keyof typeof NOTE_KEYS;
export const ATTACH_KINDS = {
  datasheet: "Datasheet komponen", docInverter: "Sertifikat proteksi inverter", docShort: "Analisis hubung singkat", docFlow: "Kajian aliran daya", docHarmonics: "Kajian harmonisa", docStability: "Kajian stabilitas", docForecast: "Basis data prakiraan cuaca", test: "Hasil uji dan commissioning", other: "Lampiran lain",
} as const;
export type AttachKind = keyof typeof ATTACH_KINDS;
export interface Attachment { id: string; kind: AttachKind; name: string }
export interface Equipment { brand?: string; origin?: string; year?: string }

const settings = (l: SavedLayout | null | undefined): any => (l as any)?.settings ?? {};
const str = (v: unknown): v is string => typeof v === "string";
/** The text somebody wrote, or the starting text. An emptied note stays empty. */
export const noteOf = (l: SavedLayout | null, key: NoteKey): string => (str(settings(l).notes?.[key]) ? settings(l).notes[key] : NOTE_KEYS[key].text);
export const signTextOf = (l: SavedLayout | null, id: string): string | null => (str(settings(l).signs?.[id]) && settings(l).signs[id].trim() ? settings(l).signs[id] : null);
export const equipmentOf = (l: SavedLayout | null, id: string): Equipment => {
  const e = settings(l).equipment?.[id] ?? {};
  return { brand: str(e.brand) ? e.brand : undefined, origin: str(e.origin) ? e.origin : undefined, year: str(e.year) ? e.year : undefined };
};
export const attachmentsOf = (l: SavedLayout | null): Attachment[] => {
  const a = settings(l).attachments;
  return Array.isArray(a) ? a.filter((x) => x && str(x.id) && str(x.name) && Object.prototype.hasOwnProperty.call(ATTACH_KINDS, x.kind)) : [];
};
