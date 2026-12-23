// Twelve months of electricity bills; the capacity that follows from them is in sizing.ts.
import type { PowerCalculatorData, PowerCalculatorMonth, Project } from "../api";
import { MONTHS } from "./format";
import type { Sizing } from "./sizing";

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

/** Months with a bill, and their sums. */
export function billsOf(d: PowerCalculatorData) {
  return { filled: d.months.filter((m) => m.kwhTotal > 0 || m.kwhLwbp > 0).length, kwhTotal: d.months.reduce((a, m) => a + m.kwhTotal, 0), kwhLwbp: d.months.reduce((a, m) => a + m.kwhLwbp, 0) };
}

export function calculatorCsv(d: PowerCalculatorData, sized: Sizing): string {
  const n = (v: number | undefined) => (v === undefined ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
  const head = ["Bulan", "kWh total", "kWh LWBP", "Jam pakai per hari", "Hari kerja", "Jam LWBP per hari", "kWh per hari", "Beban rata-rata kW", "kWh siang per hari"];
  return "\uFEFF" + [head, ...d.months.map((m, i) => { const r = sized.months[i]; return [m.label, n(m.kwhTotal), n(m.kwhLwbp), n(m.opHoursPerDay), n(m.workDays), n(m.lwbpHoursPerDay), n(r?.perDay), n(r?.loadKw), n(r?.daytime)]; })].map((r) => r.join(";")).join("\r\n");
}
