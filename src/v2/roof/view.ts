// Everything of a document the structural checks may read. strength() works from this alone, and the engineer's
// sign-off is a fingerprint of this alone: a value the check reads cannot be left out of the key.
import type { SavedLayout } from "../../engine/layoutStore";

const SETTINGS = ["system", "mounting", "roofZones", "siteData", "ballast", "member", "survey", "building", "purlins", "conditions"] as const;

export function structuralView(layout: SavedLayout | null): SavedLayout | null {
  if (!layout) return null;
  const set = (layout.settings ?? {}) as Record<string, any>;
  const { signed: _, ...roofZones } = set.roofZones ?? {};
  return {
    site: layout.site,
    segments: (layout.segments ?? []).filter((s) => s.visible !== false),
    obstacles: [],
    settings: Object.fromEntries(SETTINGS.filter((k) => set[k] !== undefined).map((k) => [k, k === "roofZones" ? roofZones : set[k]])),
  } as unknown as SavedLayout;
}
