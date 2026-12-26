// What a sheet prints about wind, clamps and ballast: worked out from the design when the sheet is made.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { num } from "../format";
import { zoneInputs } from "../roofZones.data";
import { strength, strengthFails } from "./strength";
import { structuralView } from "./view";

/** FNV-1a; only tells whether the inputs changed. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** The engineer's sign-off of these very inputs. */
export interface SignOff { key: string; name: string; reg: string; date: string }
/** Raised when the arithmetic changes: a signature given for other sums does not carry over. */
export const METHOD = 3;
export function signKey(d: StudioDesign, layout: SavedLayout | null): string {
  return fingerprint(JSON.stringify([METHOD, structuralView(layout), d.ground, d.moduleWatts, d.moduleWidthMm, d.moduleHeightMm, d.module?.weightKg, d.coords]));
}
/** Lapses by itself: it counts only while the inputs are the ones it was given for. */
export function signOff(d: StudioDesign, layout: SavedLayout | null): { signed: SignOff; valid: boolean } | null {
  const signed = (layout?.settings as any)?.roofZones?.signed as SignOff | undefined;
  return signed?.key ? { signed, valid: signed.key === signKey(d, layout) } : null;
}

/** The purlin line of the dead load sheet; null where there are no purlins to speak of. */
export function purlinLine(d: StudioDesign, layout: SavedLayout | null): string | null {
  const s = strength(d, layout);
  if (!s.modules.some((m) => m.checks.purlin !== "na")) return null;
  const p = s.purlin;
  return p && !s.modules.some((m) => m.checks.purlin !== "na" && m.checks.purlin.need.length)
    ? `Gording terberat: tegangan ${num(p.stress, 1)} MPa dari ${num(p.limit)} MPa, lendutan ${num(p.sag, 1)} mm dari ${num(p.sagLimit, 1)} mm, beban ${num(p.line, 2)} kN/m (${p.suction ? "hisap angin" : "tekan"})${p.stress > p.limit || p.sag > p.sagLimit ? ". LEWAT BATAS" : ""}.`
    : "Gording belum diperiksa: data gording atau beban angin belum lengkap.";
}

/** How the line starts when data is missing: not computed, which is neither a pass nor a fail. */
export const ZONES_OPEN = "Cek angin, klem dan pemberat belum lengkap";

/** The lines a sheet prints. Empty while nothing was ever set up for it, or all passed; unknown is said, never passed. */
export function zoneLines(d: StudioDesign, layout: SavedLayout | null): string[] {
  const z = zoneInputs(layout);
  if (d.ground || !(z.ballastKg || z.clampUpliftN !== null || Object.keys(z.coef).length)) return [];
  const s = strength(d, layout);
  return [...strengthFails(s), ...(s.missing || s.gaps.length ? [`${ZONES_OPEN}: ${s.gaps.map((g) => g.text.toLowerCase()).join("; ") || "data di Beban struktur"}.`] : [])];
}
