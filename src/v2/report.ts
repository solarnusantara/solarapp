// The document data a person fills in for the report. Kept with the project, so a reprint is the same document.
import type { SavedLayout } from "../engine/layoutStore";

export const REPORT_STATUS = ["Draf", "Untuk ditinjau", "Disetujui", "Untuk konstruksi"] as const;
export interface ReportMeta { no: string; rev: string; status: (typeof REPORT_STATUS)[number]; date: string; prepared: string; checked: string; approved: string }

export function reportMeta(layout: SavedLayout | null): ReportMeta {
  const r = (layout?.settings as any)?.report ?? {};
  const t = (k: string) => (typeof r[k] === "string" ? r[k].trim() : "");
  return { no: t("no"), rev: t("rev"), date: t("date"), prepared: t("prepared"), checked: t("checked"), approved: t("approved"), status: REPORT_STATUS.find((s) => s === r.status) ?? "Draf" };
}

/** Rows split over pages, so a long table is never cut off at the bottom of a sheet. */
export function pagesOf<T>(rows: T[], first: number, next: number): T[][] {
  const out = [rows.slice(0, first)];
  for (let i = first; i < rows.length; i += next) out.push(rows.slice(i, i + next));
  return out;
}
