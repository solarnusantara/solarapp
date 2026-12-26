import type { EconomicsData } from "../api";
import { OLD_DEFAULT_TARIFF, typedTariff, type PvTariff } from "../tariff";

type Stored = Omit<EconomicsData, "capacityKwp" | "annualKwh" | "updatedBy" | "updatedAt">;
export type Assumptions = Omit<Stored, "tariffIdr"> & {
  /** What a person typed; null = the price follows the customer's class. */ tariffIdr: number | null;
  /** The stored price was the old automatic one, so it is no longer used. */ replaced?: boolean;
};
/** Assumptions with a price to count with. Without one there are no savings to show. */
export type Priced = Assumptions & { tariffIdr: number };
export function priced(a: Assumptions, pln: PvTariff | null, engineRate: number | null = null): Priced | null {
  const tariffIdr = engineRate ?? a.tariffIdr ?? pln?.rate ?? null;
  return tariffIdr === null ? null : { ...a, tariffIdr };
}
export const DEFAULT_ASSUMPTIONS: Assumptions = { capexIdr: 0, tariffIdr: null, escalationPct: 3, omPct: 1, degradationPct: 0.45, discountRatePct: 8, lifetimeYears: 25 };

export function assumptionsFrom(d: EconomicsData | null): Assumptions {
  const out = { ...DEFAULT_ASSUMPTIONS };
  if (d) for (const k of Object.keys(out) as Array<keyof Stored>) { const v = Number(d[k]); if (k !== "tariffIdr" && d[k] != null && Number.isFinite(v)) out[k] = v; }
  out.tariffIdr = typedTariff(d?.tariffIdr);
  if (Number(d?.tariffIdr) === OLD_DEFAULT_TARIFF) out.replaced = true;
  out.lifetimeYears = Math.round(Math.min(35, Math.max(5, out.lifetimeYears)));
  return out;
}

export interface Year { year: number; kwh: number; tariff: number; savings: number; om: number; net: number; cumulativeSavings: number; cumulativeNet: number }
export interface Economics { years: Year[]; npv: number | null; irrPct: number | null; paybackYears: number | null; lcoe: number | null }

/**
 * Same yearly model as the existing Ekonomi module: savings valued at the tariff, O&M as a share of capex rising with the tariff.
 * `share` is the part of the production used on site; what is exported earns nothing.
 */
export function economics(annualKwh: number, a: Priced, share = 1): Economics {
  const years: Year[] = [];
  let saved = 0, net = -a.capexIdr, kwh = 0, om = 0, payback: number | null = null;
  for (let y = 1; y <= a.lifetimeYears; y++) {
    const rise = (1 + a.escalationPct / 100) ** (y - 1);
    const e = annualKwh * (1 - a.degradationPct / 100) ** (y - 1), tariff = a.tariffIdr * rise;
    const savings = e * share * tariff, cost = a.capexIdr * (a.omPct / 100) * rise, before = net;
    saved += savings; net += savings - cost; kwh += e; om += cost;
    if (payback === null && before < 0 && net >= 0) payback = y - 1 - before / (savings - cost);
    years.push({ year: y, kwh: e, tariff, savings, om: cost, net: savings - cost, cumulativeSavings: saved, cumulativeNet: net });
  }
  if (a.capexIdr <= 0) return { years, npv: null, irrPct: null, paybackYears: null, lcoe: null };
  const flows = years.map((y) => y.net);
  const npvAt = (r: number) => flows.reduce((s, f, i) => s + f / (1 + r) ** (i + 1), -a.capexIdr);
  return { years, npv: npvAt(a.discountRatePct / 100), irrPct: irr(npvAt), paybackYears: payback, lcoe: kwh > 0 ? (a.capexIdr + om) / kwh : null };
}

/** The rate at which the project is worth nothing; null when no rate between -90% and 1000% does that. */
function irr(npvAt: (r: number) => number): number | null {
  let lo = -0.9, hi = 10;
  if (npvAt(lo) < 0 || npvAt(hi) > 0) return null;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (npvAt(mid) > 0) lo = mid; else hi = mid; }
  return ((lo + hi) / 2) * 100;
}

export function economicsCsv(e: Economics): string {
  const rows = e.years.map((y) => [y.year, Math.round(y.kwh), y.tariff.toFixed(2), Math.round(y.savings), Math.round(y.om), Math.round(y.net), Math.round(y.cumulativeNet)].join(","));
  return "\uFEFF" + ["Tahun,Energi (kWh),Tarif (Rp/kWh),Hemat (Rp),O&M (Rp),Arus kas bersih (Rp),Kumulatif setelah capex (Rp)", ...rows].join("\n");
}
