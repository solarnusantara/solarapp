// Two facts about a roof that the document may hold twice or not at all, each answered here and nowhere else:
// how far apart its purlins are, and how steep the roof itself is.
import type { SavedLayout } from "../../engine/layoutStore";

const pos = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const settings = (l: SavedLayout | null): any => (l?.settings ?? {}) as any;

export interface Pitch { /** null: not given, or given twice and differently. */ mm: number | null; /** The two values that disagree: site data, then the older one from Beban struktur. */ conflict: [number, number] | null }
/** The purlin spacing of the project is `siteData.purlinPitchMm`. Older projects also typed it in `member.purlinSpacingM`. */
export function purlinPitch(layout: SavedLayout | null): Pitch {
  const set = settings(layout), site = pos(set.siteData?.purlinPitchMm);
  // On the ground the member fields describe the rack's own purlin, not the roof's.
  const old = set.system === "Ground-mounted" || !pos(set.member?.purlinSpacingM) ? null : Math.round(set.member.purlinSpacingM * 1000);
  if (site !== null && old !== null && Math.abs(site - old) > 0.5) return { mm: null, conflict: [site, old] };
  return { mm: site ?? old, conflict: null };
}
/** Writing the spacing anywhere settles it: one value stays, the older copy goes. */
export function setPitch<T extends Record<string, any>>(doc: T, mm: unknown): T {
  const { purlinPitchMm: _p, ...site } = doc.settings?.siteData ?? {}, { purlinSpacingM: _m, ...member } = doc.settings?.member ?? {};
  return { ...doc, settings: { ...doc.settings, member, siteData: pos(mm) === null ? site : { ...site, purlinPitchMm: mm } } };
}

type Seg = { id: string; tilt?: number; rowSpacing?: number };
/**
 * Slope of the roof surface under a segment, degrees. The module tilt is the roof's only when the modules lie on a
 * pitched roof; on a concrete slab they stand on racks. null: nothing says which, so it must be asked.
 */
export function roofSlope(layout: SavedLayout | null, seg: Seg): number | null {
  const set = settings(layout), given = set.roofZones?.slopeDeg?.[seg.id];
  if (typeof given === "number" && given >= 0 && given <= 80) return given;
  const type: string | undefined = set.survey?.roofType, tilt = Math.max(0, Number(seg.tilt) || 0);
  if (type === "Dak beton" || tilt <= 0.5) return 0;
  return (type === "Genteng" || type?.startsWith("Metal")) && seg.rowSpacing === undefined ? tilt : null;
}
