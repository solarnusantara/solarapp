// The one place that says what the PV saves in its first year, and on what basis. Every screen that prints that money
// asks here, so they cannot disagree. 0 is a value; "pending" and "missing" never turn into the other basis.
import { MINIMUM_HOURS, TARIFF_SOURCE, type CustomerBill, type PvTariff } from "../tariff";
import { kNote, typedK, type BatteryResult } from "./battery";
import { num, rupiah } from "./format";
import type { Energy } from "./energy";
import type { SelfUse } from "./load";

export type PvSaving =
  | { state: "ok"; idr: number; /** Rp per used kWh that makes year one equal `idr`; later years rise from it. */ rate: number; /** Part of the production `rate` is paid for; the yearly table must use the same. */ share: number; basis: string; basisEn: string; engine: boolean }
  | { state: "pending" | "missing"; why: string };

const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
/**
 * A year of saving at one price, held to the customer's own bill: it cannot exceed what is bought, and a month is
 * never billed below the minimum. `note` says what was left out for want of a figure.
 */
function againstBill(used: number, rate: number, customer: CustomerBill | undefined, loadKwh: number | null | undefined): { idr: number; note: string; noteEn: string } {
  const months = customer?.monthlyKwh.length ? customer.monthlyKwh : loadKwh ? [loadKwh / 12] : [];
  const minimum = (customer && customer.kva > 0 ? MINIMUM_HOURS * customer.kva : 0) * rate;
  if (!months.length) return { idr: used * rate, note: "; rekening minimum belum diperhitungkan (pemakaian bulanan belum diisi)", noteEn: ", before the PLN minimum bill (monthly consumption not known)" };
  const idr = 12 * average(months.map((kwh) => Math.max(kwh * rate, minimum) - Math.max(Math.max(0, kwh - used / 12) * rate, minimum)));
  const held = idr < used * rate - 1, unknown = !minimum;
  return { idr,
    note: `${held ? "; dibatasi tagihan pelanggan sendiri" : ""}${unknown ? "; rekening minimum belum diperhitungkan (daya sambung belum diisi)" : held ? `, termasuk rekening minimum ${MINIMUM_HOURS} jam x kVA` : ""}`,
    noteEn: `${held ? ", limited to the customer's own bill and the PLN minimum" : ""}${unknown ? ", before the PLN minimum bill (contracted power not known)" : ""}` };
}

/**
 * What of the production is used on site, as pvSaving wants it. Production cut by zero export was cut to the load Hitung
 * ran with: all of it is used only when no load file says otherwise, and never more than what was left after that cut.
 */
export function usedOf(use: SelfUse | null | undefined, energy: Pick<Energy, "p50Kwh" | "exportCutKwh" | "cutAtKwh">, load: { kwh: number } | null | undefined): { share?: number; atLeast?: boolean; loadKwh?: number } {
  if (use) return { share: use.share, atLeast: use.atLeast, loadKwh: load?.kwh };
  if (load || !energy.exportCutKwh) return { loadKwh: load?.kwh };
  const f = energy.p50Kwh / (energy.cutAtKwh ?? energy.p50Kwh);
  return { share: Math.min(1, 1 / f), atLeast: Math.abs(f - 1) > 1e-6 };
}

export function pvSaving({ annualKwh, share: matched, atLeast, typed, pln, battery, loadKwh }: { annualKwh: number; share?: number; /** The share is a lower limit, not a match by the hour. */ atLeast?: boolean; /** A year of measured load, used when the Kalkulator daya has no months. */ loadKwh?: number | null; /** A price a person typed on Ekonomi. */ typed: number | null; /** null while the class is not read. */ pln: PvTariff | null; battery: BatteryResult }): PvSaving {
  const share = matched ?? 1, used = annualKwh * share;
  if (!(used > 0)) return { state: "missing", why: "energi tahunan belum ada" };
  // With a battery designed, the money is the engine's bill and nothing else.
  if (battery.state !== "none") {
    if (battery.state === "pending") return { state: "pending", why: "mesin hitung sedang menghitung tagihan proyek ber-baterai" };
    if (battery.state !== "ready") return { state: "missing", why: `proyek ber-baterai memakai tagihan mesin hitung: ${battery.state === "failed" ? battery.message : battery.state === "blocked" ? battery.title : battery.why[0]}` };
    const idr = battery.study.base.savingIdr, of = battery.bill.tariff ? ` golongan ${battery.bill.tariff}` : "";
    const note = kNote(battery.design, battery.bill), at = (battery.row.kEnds ?? []).map((e) => e.pv).sort((a, b) => a - b), k = typedK(battery.design);
    const range = note && k === null && at.length === 2 ? `: hemat PLTS ${rupiah(at[0])} sampai ${rupiah(at[1])}` : "";
    // The engine's bill is of the load file; a saving above what the Kalkulator daya says is paid in a year is questioned.
    const months = pln?.customer?.monthlyKwh ?? [], price = typed ?? pln?.rate ?? null;
    const paid = months.length && price ? 12 * average(months) * price : null, over = paid !== null && idr > paid;
    return { state: "ok", idr, rate: idr / used, share, engine: true, basis: `tagihan mesin hitung${of}${note ? `; ${note}${range}` : ""}${over ? `; lebih besar dari tagihan di Kalkulator daya (sekitar ${rupiah(paid)} setahun), periksa data beban dan Kalkulator daya` : ""}`,
      basisEn: `from the simulated PLN bill${!note ? "" : k !== null ? `, K ${k} as entered` : ", K 1.5 assumed (PLN sets 1.4 to 2)"}${over ? `, above the customer's own bill of about ${rupiah(paid)} a year, to be checked` : ""}` };
  }
  // With a load file, "all of it is used on site" is no longer an assumption but a wrong number.
  if (matched === undefined && loadKwh) return { state: "missing", why: "data beban belum dicocokkan dengan energi (jalankan Hitung, atau tunggu data beban selesai dibaca)" };
  const rate = typed ?? pln?.rate ?? null;
  if (rate === null) return { state: "missing", why: pln && pln.rate === null ? pln.why : "data Kalkulator daya belum terbaca" };
  const held = againstBill(used, rate, pln?.customer, loadKwh);
  return { state: "ok", idr: held.idr, rate: held.idr / used, share, engine: false,
    basis: `${typed !== null ? `tarif yang diisi sendiri Rp ${num(rate, 2)}/kWh` : `tarif Rp ${num(rate, 2)}/kWh (${pln!.rate !== null ? pln!.basis : ""}, ${TARIFF_SOURCE})`}${held.note}${atLeast ? "; energi terpakai sendiri dihitung dari batas bawahnya, karena PR berbeda dari hasil Hitung" : ""}`,
    basisEn: `${typed !== null ? `at Rp ${num(rate, 2)}/kWh as entered` : `at the PLN tariff of Rp ${num(rate, 2)}/kWh`}${held.noteEn}${atLeast ? ", on-site use taken at its lower limit" : ""}` };
}
