// The document data a person fills in for the report. Kept with the project, so a reprint is the same document.
import { sourceText } from "../source";
import type { SavedLayout } from "../engine/layoutStore";
import { parseReportPr, type ReportPr } from "../reports/reportYield";

export const REPORT_STATUS = ["Draf", "Untuk ditinjau", "Disetujui", "Untuk konstruksi"] as const;
export interface ReportMeta { no: string; rev: string; status: (typeof REPORT_STATUS)[number]; date: string; prepared: string; checked: string; approved: string; hidden: string[]; co2: number | null; co2Source: string; cover: string; /** Falls back to the simulated PR while a manual one is incomplete. */ pr: ReportPr }

export function reportMeta(layout: SavedLayout | null): ReportMeta {
  const r = (layout?.settings as any)?.report ?? {};
  const t = (k: string) => (typeof r[k] === "string" ? r[k].trim() : "");
  const co2 = Number(r.co2);
  return { pr: parseReportPr(r.pr), hidden: Array.isArray(r.hidden) ? r.hidden.filter((x: unknown) => typeof x === "string") : [], co2: r.co2 != null && co2 > 0 ? co2 : null, co2Source: sourceText(r.co2Source), cover: t("cover"), no: t("no"), rev: t("rev"), date: t("date"), prepared: t("prepared"), checked: t("checked"), approved: t("approved"), status: REPORT_STATUS.find((s) => s === r.status) ?? "Draf" };
}

/** What the inverter sees from a string of `n` modules, against its own limits. */
export function stringChecks(s: { modules: number; vocColdV: number; vmpHotV: number; maxDcV: number; mpptMinV: number; mpptMaxV: number }) {
  const voc = s.vocColdV / s.modules, vmp = s.vmpHotV / s.modules, longest = Math.floor(s.maxDcV / voc + 1e-9), shortest = Math.ceil(s.mpptMinV / vmp - 1e-9);
  const from = Math.max(1, s.modules - 4);
  return { longest, shortest, rows: Array.from({ length: 9 }, (_, i) => from + i).map((n) => ({ n, voc: voc * n, vmp: vmp * n, ok: n <= longest && n >= shortest })) };
}

/** Rows split over pages, so a long table is never cut off at the bottom of a sheet. */
export function pagesOf<T>(rows: T[], first: number, next: number): T[][] {
  const out = [rows.slice(0, first)];
  for (let i = first; i < rows.length; i += next) out.push(rows.slice(i, i + next));
  return out;
}
