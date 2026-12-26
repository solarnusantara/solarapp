// Tilted rows on a flat roof stand on tables of so many rows each, as entered in Layout.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { groundParts, type GroundPart } from "../ground";
import { surveyOf } from "../survey";

export const tiltedOnFlat = (layout: SavedLayout | null, d: StudioDesign) => (d.ground ? [] : ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.panels?.length && Number(s.tilt) > 3 && (surveyOf(layout).roofType === "Dak beton" || (s.rowSpacing ?? 0) > 0)));

export interface RoofTable {
  part: GroundPart;
  /** Rows of one table as drawn; `entered` is what Layout says, `joined` the rows that run on without a break. */
  rows: number; entered: number | null; joined: number;
  slopeM: number;
  /** Free roof between one table and the next, null when there is only one. */
  gapM: number | null;
}

/** The deepest table of each tilted segment, cut to the entered number of rows. */
export function roofTables(layout: SavedLayout | null, d: StudioDesign): RoofTable[] {
  const segs = tiltedOnFlat(layout, d);
  if (!segs.length) return [];
  return groundParts(layout, d).flatMap((part): RoofTable[] => {
    const seg = segs.find((s) => s.id === part.id);
    if (!seg || !part.tables.length) return [];
    const deep = part.tables.reduce((a, t) => (t.bottom - t.top > a.bottom - a.top ? t : a), part.tables[0]);
    const at = [...new Set(deep.runs.map((r) => r.at))].sort((a, b) => a - b), joined = at.length;
    const entered = Number.isInteger(seg.tableRows) && seg.tableRows >= 1 ? (seg.tableRows as number) : null;
    if (entered === null || entered >= joined) return [{ part, rows: joined, entered, joined, slopeM: part.slopeM, gapM: part.gapM }];
    const depth = Math.max(...deep.runs.map((r) => r.depth)), slopeM = (at[entered - 1] + depth - at[0]) / 1000;
    return [{ part, rows: entered, entered, joined, slopeM, gapM: (at[entered] - at[0]) / 1000 - slopeM * Math.cos((part.tilt * Math.PI) / 180) }];
  });
}

export function tableWarnings(layout: SavedLayout | null, d: StudioDesign): string[] {
  return roofTables(layout, d).flatMap((t) => {
    const seg = ((layout?.segments ?? []) as any[]).find((s) => s.id === t.part.id);
    if (t.entered === null) return t.joined > 1 ? [`${t.part.name}: baris per meja belum diisi di Layout, jadi ${t.joined} baris digambar sebagai satu rangka. Isi Baris per meja dan Jarak antar baris.`] : [];
    return t.joined > t.entered && !(seg?.rowSpacing > 0) ? [`${t.part.name}: jarak antar baris belum diisi di Layout, jadi meja-meja menempel tanpa lorong.`] : [];
  });
}
