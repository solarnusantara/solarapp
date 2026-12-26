// Heights of the building itself: eave, ridge, gutter, and the parapet on each edge of a roof. Nothing here has a default.
import type { SavedLayout } from "../../engine/layoutStore";
import { surveyOf } from "../survey";

export interface Building { eaveM?: number; ridgeM?: number; gutterM?: number }
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

/** The building height is one measurement. Older projects may hold it in the layout, the survey or the wind data. */
export function buildingOf(layout: SavedLayout | null | undefined): Building {
  const s = (layout?.settings ?? {}) as any, b = s.building ?? {};
  return { eaveM: num(b.eaveM) ?? num(surveyOf(layout ?? null).heightM) ?? (s.system === "Ground-mounted" ? undefined : num(s.mounting?.heightM)), ridgeM: num(b.ridgeM), gutterM: num(b.gutterM) };
}
/** Every screen that asks for the height writes here: one value in the survey, and the older copies removed. */
export function setHeight<T extends Record<string, any>>(doc: T, v: number | undefined): T {
  const { eaveM: _e, ...building } = doc.settings?.building ?? {}, { heightM: _m, ...mounting } = doc.settings?.mounting ?? {};
  return { ...doc, settings: { ...doc.settings, building, mounting, survey: { ...doc.settings?.survey, heightM: v } } };
}
/** The heights an older project holds when they do not agree. */
export function heightConflict(layout: SavedLayout | null | undefined): string | null {
  const s = (layout?.settings ?? {}) as any;
  if (s.system === "Ground-mounted") return null;
  const found = ([["Layout", num(s.building?.eaveM)], ["Survey", num(s.survey?.heightM)], ["Struktur", num(s.mounting?.heightM)]] as const).filter(([, v]) => v !== undefined);
  return new Set(found.map(([, v]) => v)).size > 1 ? `Tinggi bangunan tersimpan berbeda: ${found.map(([k, v]) => `${k} ${String(v).replace(".", ",")} m`).join(", ")}. Isi sekali supaya sama.` : null;
}
type Edged = { polygon?: unknown[]; parapets?: Array<number | null> };
/** The list is by edge. Once corners are added or removed it no longer says which edge is which. */
export const staleParapets = (seg: Edged): boolean => Array.isArray(seg.parapets) && !!seg.polygon && seg.parapets.length !== seg.polygon.length;
/** Height of the parapet on edge i of a segment, in mm; 0 when there is none. A stale list gives every edge the tallest, so shade is never left out. */
export const parapetMm = (seg: Edged, i: number): number =>
  staleParapets(seg) ? Math.max(0, ...seg.parapets!.map((v) => num(v) ?? 0)) : num(seg.parapets?.[i] ?? undefined) ?? 0;
