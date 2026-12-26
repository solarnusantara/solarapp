// PLN's tariff adjustment table: the one place the app takes an electricity price from.
export const TARIFF_SOURCE = "PLN, Penetapan Penyesuaian Tarif Tenaga Listrik Oktober-Desember 2026, hlm. 1";
export const TARIFF_URL = "https://www.pln.co.id/webapi/media/file/webkorp/asset/TARIFF-ADJUSTMENT-Okt-Des-2026.pdf";
/** What older versions filled in by themselves. It is the kVArh price of B-3 and I-3, not an energy price. */
export const OLD_DEFAULT_TARIFF = 1114.74;

export interface TariffRow {
  group: string;
  /** Contracted power this row is for, in VA. */
  va: [number, number];
  /** Rp/kWh: the single price, or the LWBP price for a class with two time blocks. */
  lwbp: number;
  /** "k": WBP is K x LWBP, with K between 1,4 and 2 set by PLN. "same": WBP costs what LWBP does. Absent: one price all day. */
  wbp?: "k" | "same";
  /** Rp/kVArh of reactive energy beyond the power factor limit. Never a price of energy used. */
  kvarh?: number;
}
const ALL: [number, number] = [0, Infinity], LARGE: [number, number] = [200_001, Infinity], MEDIUM: [number, number] = [6600, 200_000];
/** Class L is left out: its price is multiplied by a factor the table does not give. */
export const PLN_TARIFFS: TariffRow[] = [
  { group: "R-1", va: [900, 900], lwbp: 1352 },
  { group: "R-1", va: [1300, 2200], lwbp: 1444.7 },
  { group: "R-2", va: [3500, 5500], lwbp: 1699.53 },
  { group: "R-3", va: [6600, Infinity], lwbp: 1699.53 },
  { group: "B-2", va: MEDIUM, lwbp: 1444.7 },
  { group: "B-3", va: LARGE, lwbp: 1035.78, wbp: "k", kvarh: 1114.74 },
  { group: "I-3", va: LARGE, lwbp: 1035.78, wbp: "k", kvarh: 1114.74 },
  { group: "I-4", va: [30_000_000, Infinity], lwbp: 996.74, wbp: "same", kvarh: 996.74 },
  { group: "P-1", va: MEDIUM, lwbp: 1699.53 },
  { group: "P-2", va: LARGE, lwbp: 1415.01, wbp: "k", kvarh: 1522.88 },
  { group: "P-3", va: ALL, lwbp: 1699.53 },
];

/** What a kWh from the roof replaces: PV produces by day, so the LWBP price, or the single price. */
export type PvTariff =
  | { rate: number; group: string; basis: string }
  | { rate: null; group: string; missing: "golongan" | "daya" | "tabel"; why: string };

/** "i3/TM" and "I-3" are one class. */
const classOf = (text: string) => { const m = /^\s*([A-Z])\s*[-.]?\s*(\d)/i.exec(text); return m ? `${m[1].toUpperCase()}-${m[2]}` : text.trim().toUpperCase(); };

export function pvTariff(tariffGroup: string, kva: number): PvTariff {
  const group = classOf(tariffGroup), rows = PLN_TARIFFS.filter((r) => r.group === group);
  if (!group) return { rate: null, group, missing: "golongan", why: "golongan tarif belum diisi" };
  // A class with one row needs no power; R-1 has a price per step.
  if (rows.length > 1 && !(kva > 0)) return { rate: null, group, missing: "daya", why: `daya sambung belum diisi, tarif ${group} berbeda menurut daya` };
  const va = Math.round(kva * 1000), row = rows.length > 1 ? rows.find((r) => va >= r.va[0] && va <= r.va[1]) : rows[0];
  if (!row) return { rate: null, group, missing: "tabel", why: `golongan ${group} tidak ada di tabel tarif PLN, isi tarif listriknya sendiri` };
  return { rate: row.lwbp, group, basis: `golongan ${group}, ${row.wbp ? (row.wbp === "k" ? "blok LWBP" : "WBP dan LWBP") : "tarif tunggal"}` };
}

/** A stored tariff somebody chose, or null when the price should follow the customer's class. */
export const typedTariff = (stored: unknown): number | null => { const v = Number(stored); return v > 0 && v !== OLD_DEFAULT_TARIFF ? v : null; };
