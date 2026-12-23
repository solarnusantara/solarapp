// Roof segments on the satellite map: the reverse of how the map crop became the site plane.
import type { SavedLayout } from "../engine/layoutStore";

export interface MapShape { id: string; path: Array<{ lat: number; lng: number }>; color: string }
const M_PER_DEG = 111319.49; // as in the map crop
const area = (p: Array<{ x: number; y: number }>) => Math.abs(p.reduce((a, c, i) => { const d = p[(i + 1) % p.length]; return a + c.x * d.y - d.x * c.y; }, 0)) / 2;

export function roofOnMap(layout: SavedLayout | null): { shapes: MapShape[]; areaM2: number } {
  const site = layout?.site as any, s = (layout?.settings ?? {}) as any;
  const segs = (layout?.segments ?? []).filter((x: any) => x.visible !== false && x.polygon?.length > 2);
  const areaM2 = segs.reduce((a: number, x: any) => a + area(x.polygon), 0) / 1e6;
  // The satellite picture is what the roof was traced on, so its centre outranks a pin that was moved later.
  const m = /[?&]center=(-?[\d.]+)(?:,|%2C)(-?[\d.]+)/i.exec(layout?.backgroundImage ?? "");
  const at = m ? { lat: Number(m[1]), lng: Number(m[2]) } : site?.coordinates;
  if (!at || !Number.isFinite(at.lat) || !Number.isFinite(at.lng)) return { shapes: [], areaM2 };
  const c = site?.imageCenterMm ?? { x: (Number(s.areaWidth) || 0) / 2, y: (Number(s.areaHeight) || 0) / 2 };
  const r = ((site?.rotationDeg || 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), perLng = M_PER_DEG * Math.cos((at.lat * Math.PI) / 180);
  const shapes = segs.map((x: any) => ({
    id: x.id, color: x.color || "#b8f36b",
    path: x.polygon.map((p: any) => {
      const rx = (p.x - c.x) / 1000, ry = (c.y - p.y) / 1000;
      return { lat: at.lat + (rx * sin + ry * cos) / M_PER_DEG, lng: at.lng + (rx * cos - ry * sin) / perLng };
    }),
  }));
  return { shapes, areaM2 };
}

const START_ZOOM = 19; // about 190 m across in Indonesia: a building and its surroundings
/** The satellite picture around a point, for a drawing that has none yet. North is up and the point is in the middle. */
export function pictureAt(at: { lat: number; lng: number }, key: string): { src: string; spanM: number } {
  return {
    src: `https://maps.googleapis.com/maps/api/staticmap?center=${at.lat},${at.lng}&zoom=${START_ZOOM}&size=640x640&scale=2&maptype=satellite&key=${key}`,
    spanM: (640 * 156543.03392 * Math.cos((at.lat * Math.PI) / 180)) / 2 ** START_ZOOM,
  };
}
