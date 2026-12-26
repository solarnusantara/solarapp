// The one description of a sloping roof: for any point of the plan, which plane it lies on and how high that is.
// 3D, obstacle, parapet and roof-to-roof shade all ask here, so they cannot disagree.
// The plan is a map: distances on it are horizontal, so height is distance up the slope times tan(tilt).
// The slope is therefore not applied a second time to anything already measured on the map (see slope.ts).
import type { SavedLayout } from "../engine/layoutStore";

type Pt = { x: number; y: number };
export interface RoofPlane {
  id: string; polygon: Pt[];
  /** Up the slope on the plan, a unit vector (x right, y down). */ ux: number; uy: number;
  tan: number;
  /** Distance along (ux, uy), mm, of the eave this plane rises from. */ eave: number;
}

const RAD = Math.PI / 180;
/** Two parts of one slope closer than this continue each other: a walkway or a skylight strip between them. */
const JOIN_MM = 2000;

/** How the roof under a segment lies, from what the project stores. It is never guessed from how the modules are drawn. */
export type Lie = "slope" | "level" | "unknown";
/** The one list of roof types, offered by Survey and by every message that asks for it. */
export const ROOF_TYPES = ["Metal, bentang lebar", "Metal, standing seam", "Dak beton", "Genteng", "Tanah", "Carport"];
const PITCHED = ROOF_TYPES.filter((t) => t !== "Dak beton" && t !== "Tanah");
export function lieOf(seg: any, layout: SavedLayout | null): Lie {
  const tilt = seg.tilt === null || seg.tilt === undefined || seg.tilt === "" ? NaN : Number(seg.tilt);
  const settings = (layout?.settings ?? {}) as any, kind: string = settings.survey?.roofType ?? "", racking: string = settings.conditions?.rackingType ?? "";
  // Rows with a pitch of their own stand on frames: the tilt is theirs, and the roof under them is level.
  if (tilt <= 3 || Number(seg.rowSpacing) > 0 || kind === "Dak beton" || kind === "Tanah" || racking === "tilted" || racking === "ground") return "level";
  return Number.isFinite(tilt) && (PITCHED.includes(kind) || racking === "flush") ? "slope" : "unknown";
}

const drawn = (layout: SavedLayout | null): any[] => ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length >= 3);

/** Names of the segments whose height is not known, because nobody has said what kind of roof this is. */
export function unknownSlopes(layout: SavedLayout | null, ground: boolean): string[] {
  return ground ? [] : drawn(layout).filter((s) => lieOf(s, layout) === "unknown").map((s) => String(s.name || s.id));
}

/** Whether an unknown height changes what is shaded: something stands on or around the roof, or there is a second part to hide behind. */
export function slopeGap(layout: SavedLayout | null, ground: boolean): boolean {
  if (!unknownSlopes(layout, ground).length) return false;
  return drawn(layout).length > 1 || ((layout?.obstacles ?? []) as any[]).some((o) => Number(o.heightM) > 0) || drawn(layout).some((s) => s.parapets?.some((h: any) => Number(h) > 0));
}

/**
 * The sloping planes of the roof. Eaves are taken as level with each other. Ground tables and level roofs have none,
 * and neither does a segment of unknown slope: ask `unknownSlopes` before reading 0 as a height.
 * Sections and elevations (roof/elevation.ts, cad/mountingSheets.ts) still work out their own heights: they are to take
 * `lieOf` and `riseAt` from here instead.
 */
export function roofPlanes(layout: SavedLayout | null, ground: boolean): RoofPlane[] {
  if (ground) return [];
  const north = Number((layout?.site as any)?.rotationDeg) || 0;
  const found = drawn(layout).flatMap((s) => {
    const tilt = Number(s.tilt);
    if (lieOf(s, layout) !== "slope") return [];
    // The segment faces downhill; its azimuth is a compass bearing and the drawing is turned by `north`.
    const a = ((Number(s.azimuth) || 0) + north) * RAD, ux = -Math.sin(a), uy = Math.cos(a), polygon: Pt[] = s.polygon.map((p: any) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
    const xs = polygon.map((p) => p.x), ys = polygon.map((p) => p.y);
    return [{ id: String(s.id), polygon, ux, uy, tan: Math.tan(Math.min(60, tilt) * RAD), eave: Math.min(...polygon.map((p) => p.x * ux + p.y * uy)), like: `${Math.round(tilt * 10)}/${Math.round(Number(s.azimuth) || 0)}`, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }];
  });
  // Parts of the same slope share the lowest eave, so the upper part starts where the lower one has climbed to.
  for (let changed = true; changed;) {
    changed = false;
    for (const a of found) for (const b of found) {
      if (a.like === b.like && b.eave < a.eave - 0.5 && a.box[0] <= b.box[2] + JOIN_MM && b.box[0] <= a.box[2] + JOIN_MM && a.box[1] <= b.box[3] + JOIN_MM && b.box[1] <= a.box[3] + JOIN_MM) { a.eave = b.eave; changed = true; }
    }
  }
  return found.map(({ like: _like, box: _box, ...p }) => p);
}

export function inPolygon(x: number, y: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Height of this plane at a point, m above the eaves. */
export const riseAt = (p: RoofPlane, x: number, y: number): number => Math.max(0, (x * p.ux + y * p.uy - p.eave) * p.tan) / 1000;

export const planeAt = (planes: RoofPlane[], x: number, y: number): RoofPlane | undefined => planes.find((p) => inPolygon(x, y, p.polygon));

/** Height of the roof under a point, m above the eaves; 0 where no sloping plane lies. */
export function heightAt(planes: RoofPlane[], x: number, y: number): number {
  const p = planeAt(planes, x, y);
  return p ? riseAt(p, x, y) : 0;
}
