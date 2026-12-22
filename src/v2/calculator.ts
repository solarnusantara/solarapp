// Capacity estimate from twelve months of electricity bills.
import type { PowerCalculatorData, PowerCalculatorMonth, Project } from "../api";
import { MONTHS } from "./format";

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const emptyMonths = (): PowerCalculatorMonth[] =>
  MONTHS.map((label, i) => ({ month: i + 1, label, kwhTotal: 0, kwhLwbp: 0, opHoursPerDay: 12, workDays: DAYS[i], lwbpHoursPerDay: 19 }));

export function calculatorOf(saved: Partial<PowerCalculatorData> | null, project: Project | null): PowerCalculatorData {
  const months = emptyMonths();
  if (saved?.months?.length === 12) saved.months.forEach((m, i) => {
    for (const k of ["kwhTotal", "kwhLwbp", "opHoursPerDay", "workDays", "lwbpHoursPerDay"] as const) months[i][k] = Number(m[k]) || months[i][k];
  });
  return {
    customerName: saved?.customerName || project?.client_name || project?.name || "", address: saved?.address || project?.address || "",
    plnId: saved?.plnId ?? "", installedKva: Number(saved?.installedKva) || 0, tariffGroup: saved?.tariffGroup ?? "",
    dataYear: Number(saved?.dataYear) || new Date().getFullYear(), months, updatedAt: saved?.updatedAt,
  };
}

/** A number as Excel or a PLN bill writes it: 125.000, 1.234,5, 1,234.5 or 1234. */
export function parseNumber(raw: string): number {
  const s = raw.replace(/[^\d.,-]/g, "");
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s) || /^-?\d{1,3}(,\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  const comma = s.lastIndexOf(","), dot = s.lastIndexOf(".");
  return Number(comma > dot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")) || 0;
}
export const pastedValues = (text: string): number[] =>
  text.split(/[\t\n;]+/).map((t) => t.trim()).filter(Boolean).slice(0, 12).map((t) => Math.max(0, parseNumber(t)));

export interface MonthResult extends PowerCalculatorMonth { fromTotal: number | null; fromLwbp: number | null }
/** Average power in the hours of use, taken as the capacity: kWh / (hours per day × days). */
export function sizeFromBills(d: PowerCalculatorData) {
  const per = (kwh: number, hours: number, days: number) => (kwh > 0 && hours * days > 0 ? kwh / (hours * days) : null);
  const rows: MonthResult[] = d.months.map((m) => ({ ...m, fromTotal: per(m.kwhTotal, m.opHoursPerDay, m.workDays), fromLwbp: per(m.kwhLwbp, m.lwbpHoursPerDay, m.workDays) }));
  const mean = (k: "fromTotal" | "fromLwbp") => { const v = rows.map((r) => r[k]).filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const fromTotal = mean("fromTotal"), fromLwbp = mean("fromLwbp"), kwp = fromLwbp ?? fromTotal;
  return {
    rows, fromTotal, fromLwbp, kwp, basis: fromLwbp !== null ? "LWBP" : fromTotal !== null ? "kWh total" : null,
    filled: rows.filter((r) => r.kwhTotal > 0 || r.kwhLwbp > 0).length,
    kwhTotal: rows.reduce((a, r) => a + r.kwhTotal, 0), kwhLwbp: rows.reduce((a, r) => a + r.kwhLwbp, 0),
    overSupply: !!kwp && d.installedKva > 0 && kwp > d.installedKva,
  };
}

export function calculatorCsv(d: PowerCalculatorData): string {
  const n = (v: number | null) => (v === null ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
  const head = ["Bulan", "kWh total", "kWh LWBP", "Jam pakai per hari", "Hari kerja", "Jam LWBP per hari", "kWp dari total", "kWp dari LWBP"];
  return "\uFEFF" + [head, ...sizeFromBills(d).rows.map((r) => [r.label, n(r.kwhTotal), n(r.kwhLwbp), n(r.opHoursPerDay), n(r.workDays), n(r.lwbpHoursPerDay), n(r.fromTotal), n(r.fromLwbp)])].map((r) => r.join(";")).join("\r\n");
}
