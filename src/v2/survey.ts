import type { SavedLayout } from "../engine/layoutStore";
import type { Photo } from "./photos";

export interface Finding { id: number; priority: "Tinggi" | "Sedang" | "Rendah"; description: string; action: string }
/** Kept in the shared layout document, so everybody on the project fills in the same survey. */
export interface Survey {
  surveyor?: string; date?: string; roofType?: string; covering?: string; condition?: string; heightM?: number; capacityKnM2?: number;
  supplyKva?: number; supply?: string; lvmdp?: string; route?: string; notes?: string; findings?: Finding[]; photos?: Photo[];
}
export const SURVEY_FIELDS = ["surveyor", "date", "roofType", "covering", "condition", "heightM", "capacityKnM2", "supplyKva", "supply", "lvmdp", "route"] as const satisfies ReadonlyArray<keyof Survey>;
export const surveyOf = (layout: SavedLayout | null): Survey => ((layout?.settings as any)?.survey ?? {}) as Survey;
const filled = (v: unknown) => v !== undefined && v !== null && v !== "";
export const surveyDone = (s: Survey): number => SURVEY_FIELDS.filter((k) => filled(s[k])).length;
