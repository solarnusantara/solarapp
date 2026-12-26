// What a sheet prints about wind, clamps and ballast: worked out from the design when the sheet is made.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { zoneInputs } from "../roofZones.data";
import { strength, strengthFails } from "./strength";

/** FNV-1a; only tells whether the inputs changed. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** The engineer's sign-off of these very inputs. */
export interface SignOff { key: string; name: string; reg: string; date: string }
export function signKey(d: StudioDesign, layout: SavedLayout | null): string {
  const set = (layout?.settings ?? {}) as any, { signed: _, ...roofZones } = set.roofZones ?? {};
  const panels = (layout?.segments ?? []).filter((s) => s.visible !== false).map((s: any) => [s.polygon, s.tilt, s.panels?.map((p: any) => [p.x, p.y, p.w, p.h])]);
  return fingerprint(JSON.stringify([panels, roofZones, set.mounting, set.purlins, set.ballast, set.member, set.survey?.capacityKnM2, set.survey?.heightM, d.moduleWatts, d.module?.weightKg, d.coords]));
}
/** Lapses by itself: it counts only while the inputs are the ones it was given for. */
export function signOff(d: StudioDesign, layout: SavedLayout | null): { signed: SignOff; valid: boolean } | null {
  const signed = (layout?.settings as any)?.roofZones?.signed as SignOff | undefined;
  return signed?.key ? { signed, valid: signed.key === signKey(d, layout) } : null;
}

/** The lines a sheet prints. Empty while nothing was ever set up for it, or all passed; unknown is said, never passed. */
export function zoneLines(d: StudioDesign, layout: SavedLayout | null): string[] {
  const z = zoneInputs(layout);
  if (d.ground || !(z.ballastKg || z.clampUpliftN !== null || Object.keys(z.coef).length)) return [];
  const s = strength(d, layout);
  return [...strengthFails(s), ...(s.missing || s.gaps.length ? [`Cek angin, klem dan pemberat belum lengkap: ${s.gaps.map((g) => g.text.toLowerCase()).join("; ") || "data di Beban struktur"}.`] : [])];
}
