// The wind, clamp and ballast verdicts come from the server, which the sheets cannot call. The last answer is kept
// with a fingerprint of what was asked, so a sheet prints it only while it still describes this design.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { clampMark, zoneInputs, zonesRequest, type ZonesReport } from "../roofZones.data";
import { deadLoad } from "./deadLoad";

export interface ZoneCheck { key: string; fails: string[] }

/** FNV-1a; only tells whether the question changed. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** What failed, apart from the roof capacity which the dead load says itself. */
export function zoneFails(r: ZonesReport, label: (segmentId: string) => string): string[] {
  return r.segments.flatMap((s) => {
    const at = `Blok ${label(s.field_segment_id)}`, a = s.attachment, out: string[] = [];
    if (s.ballast?.status === "fail") out.push(`${at}: pemberat kurang berat, perlu ${num(s.ballast.required_kg_per_block ?? NaN, 1)} kg per blok, ada ${num(s.ballast.provided_kg_per_block ?? NaN, 1)} kg.`);
    if (a && clampMark(a.uplift_n_per_attachment, a.uplift_capacity_n) === "fail") out.push(`${at}: hisap angin per klem ${num(a.uplift_n_per_attachment!)} N melebihi kapasitas ${num(a.uplift_capacity_n!)} N.`);
    if (a && clampMark(a.shear_n_per_attachment, a.shear_capacity_n) === "fail") out.push(`${at}: gaya geser per klem ${num(a.shear_n_per_attachment!)} N melebihi kapasitas ${num(a.shear_capacity_n!)} N.`);
    return out;
  });
}

export const blockLabel = (d: StudioDesign, layout: SavedLayout | null) => { const by = new Map(deadLoad(d, layout).parts.map((p) => [p.id, p.label])); return (id: string) => by.get(id) ?? id; };

/** Printed while the server was never asked about the latest data: not computed, which is neither a pass nor a fail. */
export const ZONES_NOT_RUN = "Cek angin, klem dan pemberat belum dijalankan untuk data terakhir. Buka Beban struktur.";

/** The lines a sheet prints about the server's check. Empty while nothing was ever set up for it, or all passed. */
export function zoneLines(d: StudioDesign, layout: SavedLayout | null): string[] {
  const set = (layout?.settings ?? {}) as any, saved = set.zoneCheck as ZoneCheck | undefined, request = zonesRequest(layout, d);
  if (!request) return [];
  if (saved && Array.isArray(saved.fails) && saved.key === fingerprint(JSON.stringify(request))) return saved.fails.filter((x) => typeof x === "string");
  const z = zoneInputs(layout);
  return set.roofZones && (z.ballastKg || z.clampUpliftN || Object.keys(z.coef).length) ? [ZONES_NOT_RUN] : [];
}
