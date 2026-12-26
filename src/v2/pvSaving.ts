// The one place that says what the PV saves in its first year, and on what basis. Every screen that prints that money
// asks here, so they cannot disagree. 0 is a value; "pending" and "missing" never turn into the other basis.
import { TARIFF_SOURCE, type PvTariff } from "../tariff";
import type { BatteryResult } from "./battery";
import { num } from "./format";

export type PvSaving =
  | { state: "ok"; idr: number; /** Rp per used kWh that makes year one equal `idr`; later years rise from it. */ rate: number; basis: string; basisEn: string; engine: boolean }
  | { state: "pending" | "missing"; why: string };

export function pvSaving({ annualKwh, share = 1, typed, pln, battery }: { annualKwh: number; share?: number; /** A price a person typed on Ekonomi. */ typed: number | null; /** null while the class is not read. */ pln: PvTariff | null; battery: BatteryResult }): PvSaving {
  const used = annualKwh * share;
  if (!(used > 0)) return { state: "missing", why: "energi tahunan belum ada" };
  // With a battery designed, the money is the engine's bill and nothing else.
  if (battery.state !== "none") {
    if (battery.state === "pending") return { state: "pending", why: "mesin hitung sedang menghitung tagihan proyek ber-baterai" };
    if (battery.state !== "ready") return { state: "missing", why: `proyek ber-baterai memakai tagihan mesin hitung: ${battery.state === "failed" ? battery.message : battery.state === "blocked" ? battery.title : battery.why[0]}` };
    const idr = battery.study.base.savingIdr, of = battery.bill.tariff ? ` golongan ${battery.bill.tariff}` : "";
    return { state: "ok", idr, rate: idr / used, engine: true, basis: `tagihan mesin hitung${of}`, basisEn: "from the simulated PLN bill" };
  }
  const rate = typed ?? pln?.rate ?? null;
  if (rate === null) return { state: "missing", why: pln && pln.rate === null ? pln.why : "data Kalkulator daya belum terbaca" };
  return { state: "ok", idr: used * rate, rate, engine: false,
    basis: typed !== null ? `tarif yang diisi sendiri Rp ${num(rate, 2)}/kWh` : `tarif Rp ${num(rate, 2)}/kWh (${pln!.rate !== null ? pln!.basis : ""}, ${TARIFF_SOURCE})`,
    basisEn: typed !== null ? `at Rp ${num(rate, 2)}/kWh as entered` : `at the PLN tariff of Rp ${num(rate, 2)}/kWh` };
}
