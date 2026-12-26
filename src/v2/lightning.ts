// Lightning protection beside the array: whether the building has one, how far the array has to stay from it,
// and which surge protection follows. Nothing is assumed: until somebody records it, the drawings say nothing new.
import { num } from "./format";
import type { Gap, Group, SiteData } from "./siteData";

export const LPS_HAS = "Ada", LPS_NONE = "Tidak ada";
export const LPS_GAPS = { air: "Udara", solid: "Beton atau bata" } as const;
export interface LightningSite { lpsExists?: string; lpsClass?: string; lpsDown?: number; lpsLengthM?: number; lpsGap?: string; lpsDistM?: number; lpsKc?: number; lpsSource?: string }

export const LPS_GROUP: Group = { id: "lps", title: "Penangkal petir", from: "survey dan ahli penangkal petir", fields: [
  { key: "lpsExists", label: "Penangkal petir gedung", kind: "choice", options: [LPS_HAS, LPS_NONE] },
  { key: "lpsClass", label: "Kelas penangkal petir", kind: "choice", options: ["I", "II", "III", "IV"], hint: "Dari dokumen penangkal petir atau ahlinya." },
  { key: "lpsDown", label: "Jumlah penghantar turun", kind: "number", min: 1, max: 200 },
  { key: "lpsLengthM", label: "Panjang penghantar dari titik terdekat array ke pembumian", kind: "number", unit: "m", digits: 1, min: 0.1, max: 500 },
  { key: "lpsGap", label: "Pemisah antara array dan penghantar", kind: "choice", options: [LPS_GAPS.air, LPS_GAPS.solid] },
  { key: "lpsDistM", label: "Jarak terdekat array dan kabelnya ke penangkal petir", kind: "number", unit: "m", digits: 2, min: 0, max: 200 },
  { key: "lpsKc", label: "kc dari ahli penangkal petir", kind: "number", digits: 2, min: 0.1, max: 1, hint: "Kosong berarti memakai nilai tabel menurut jumlah penghantar turun." },
  { key: "lpsSource", label: "Sumber data penangkal petir", kind: "text" }] };

/** s = ki × (kc / km) × l, IEC 62305-3. ki by class, kc by the number of down conductors, km by what lies between. */
const KI: Record<string, number> = { I: 0.08, II: 0.06, III: 0.04, IV: 0.04 };
const kc = (n: number) => (n <= 1 ? 1 : n === 2 ? 0.66 : 0.44);
/** Where the numbers come from, said wherever the distance is shown. The standard itself was not opened. */
export const LPS_SOURCE = "Perkiraan awal. Sumber angka: berkas aturan petir mesin hitung Helio (lightning_ruleset, versi 2026-11-03), yang menyalin rumus sederhana IEC 62305-3:2010, ki Tabel 10 dan kc Tabel 12 (1, 0,66, 0,44 untuk 1, 2, 3 atau lebih penghantar turun). Belum dicocokkan dengan naskah standar. Sumber lain (IET) memakai kc 0,5 untuk dua penghantar. Ahli penangkal petir harus memastikan, dan boleh mengganti kc.";

export interface Lightning {
  state: "unknown" | "none" | "apart" | "close" | "unproven";
  /** Separation distance that has to be kept, m; null while something is missing. */ needM: number | null;
  /** Type of the surge protection that follows. */ spd: "II" | "I+II";
  /** For the earthing sheet. */ notes: string[]; missing: Gap[];
}
export function lightning(s: SiteData): Lightning {
  if (s.lpsExists === LPS_NONE) return { state: "none", needM: null, spd: "II", missing: [], notes: ["Gedung tidak punya penangkal petir luar. Perlu tidaknya dipasang ditentukan kajian risiko IEC 62305-2."] };
  if (s.lpsExists !== LPS_HAS) return { state: "unknown", needM: null, spd: "II", missing: [], notes: [] };
  const ki = KI[s.lpsClass ?? ""], km = s.lpsGap === LPS_GAPS.air ? 1 : s.lpsGap === LPS_GAPS.solid ? 0.5 : null;
  const needM = ki && km && (s.lpsKc || s.lpsDown) && s.lpsLengthM ? (ki * (s.lpsKc ?? kc(s.lpsDown!)) * s.lpsLengthM) / km : null;
  const missing: Gap[] = ([["lpsClass", "Kelas penangkal petir"], ["lpsDown", "Jumlah penghantar turun"], ["lpsLengthM", "Panjang penghantar turun ke pembumian"], ["lpsGap", "Pemisah antara array dan penghantar"], ["lpsDistM", "Jarak array ke penangkal petir"]] as const)
    .filter(([k]) => s[k] === undefined || s[k] === "").map(([key, text]) => ({ key, text }));
  const state = needM === null || s.lpsDistM === undefined ? "unproven" : s.lpsDistM + 1e-9 >= needM ? "apart" : "close";
  const need = needM === null ? "belum bisa dihitung" : `${num(needM, 2)} m, perkiraan awal (kelas ${s.lpsClass}, kc ${num(s.lpsKc ?? kc(s.lpsDown!), 2)} ${s.lpsKc ? "dari ahli" : `untuk ${num(s.lpsDown!)} penghantar turun`}, l ${num(s.lpsLengthM!, 1)} m, km ${num(km!, 1)})`;
  return { state, needM, missing, spd: state === "apart" ? "II" : "I+II", notes: [
    `Gedung punya penangkal petir. Jarak pisah paling sedikit ${need}.`,
    state === "apart" ? `Jarak di lapangan ${num(s.lpsDistM!, 2)} m, cukup. Rangka tidak disambung ke penghantar penangkal petir di atap; jarak ini dijaga saat pemasangan.`
      : state === "close" ? `Jarak di lapangan ${num(s.lpsDistM!, 2)} m, kurang. Sambung rangka ke penangkal petir lewat jalur terpendek dan pakai SPD tipe I+II di DC dan AC, atau geser modul.`
        : "Jarak pisah belum terbukti, jadi SPD tipe I+II dipakai sampai terbukti.",
    `Sumber hitungan, perkiraan awal: berkas aturan petir mesin Helio versi 2026-11-03 (IEC 62305-3:2010, ki Tabel 10, ${s.lpsKc ? "kc dari ahli" : "kc Tabel 12"}); belum dicocokkan dengan naskah standar${s.lpsSource ? `; data lapangan: ${s.lpsSource}` : ""}.`] };
}
