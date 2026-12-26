// What stands around the site: streets, neighbouring buildings and the way in. They are ordinary drawing objects on
// layers named Jalan, Gedung and Akses, whether drawn by hand, taken from an underlay or fetched from OpenStreetMap.
// The site sheet prints them; the roof plans leave them out.
import type { SavedLayout } from "../engine/layoutStore";
import { drawn } from "./draw/emit";
import { BASE_LAYER, layerOf, type Layer, type Obj, type Pt, type World } from "./draw/model";

export const SITE_LAYERS = {
  road: { ...BASE_LAYER, id: "site-road", name: "Jalan", line: "dashdot" },
  building: { ...BASE_LAYER, id: "site-building", name: "Gedung", line: "dashed", color: 8 },
  access: { ...BASE_LAYER, id: "site-access", name: "Akses", color: 3 },
} satisfies Record<string, Layer>;
export type SiteKind = keyof typeof SITE_LAYERS;
export const ATTRIBUTION = "© OpenStreetMap contributors";

const kindOf = (w: World, o: Obj): SiteKind | undefined => { const n = layerOf(w, o.layer).name.trim().toLowerCase(); return (Object.keys(SITE_LAYERS) as SiteKind[]).find((k) => SITE_LAYERS[k].name.toLowerCase() === n); };
/** The drawing split in two: what belongs on the roof plans and what stands around the site. */
export function splitSite(w: World): { roof: World; around: Array<{ o: Obj; kind: SiteKind }> } {
  const around = drawn(w).flatMap((o) => { const kind = kindOf(w, o); return kind ? [{ o, kind }] : []; }), ids = new Set(around.map((a) => a.o.id));
  return { roof: { ...w, drawObjects: Object.fromEntries(Object.entries(w.drawObjects).filter(([id]) => !ids.has(id))) }, around };
}

const M_PER_DEG = 111319.49; // as in the map crop
/** Where map positions fall on the canvas. `sure`: the roof was traced on a picture of this place, so both line up. */
export function mapFrame(layout: SavedLayout | null | undefined, coords: { lat: number; lng: number }) {
  const site = layout?.site as any, s = (layout?.settings ?? {}) as any;
  const m = /[?&]center=(-?[\d.]+)(?:,|%2C)(-?[\d.]+)/i.exec(layout?.backgroundImage ?? "");
  const at = m ? { lat: Number(m[1]), lng: Number(m[2]) } : coords;
  const c: Pt = site?.imageCenterMm ?? { x: (Number(s.areaWidth) || 0) / 2, y: (Number(s.areaHeight) || 0) / 2 };
  const r = ((site?.rotationDeg || 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const toCanvas = (lat: number, lng: number): Pt => {
    const east = (lng - at.lng) * M_PER_DEG * Math.cos((at.lat * Math.PI) / 180), north = (lat - at.lat) * M_PER_DEG;
    return { x: Math.round(c.x + (east * cos + north * sin) * 1000), y: Math.round(c.y - (north * cos - east * sin) * 1000) };
  };
  return { at, sure: !!(m || site?.imageCenterMm), toCanvas };
}

export const OSM_URL = "https://overpass-api.de/api/interpreter";
export const OSM_RADIUS_M = 100;
export const MAX_OSM = 800;
/** Nothing but the coordinates and the radius goes out. */
export const osmQuery = (at: { lat: number; lng: number }) => {
  const near = `(around:${OSM_RADIUS_M},${at.lat.toFixed(6)},${at.lng.toFixed(6)})`;
  return `[out:json][timeout:25];(way["highway"]${near};way["building"]${near};node["entrance"]${near};node["barrier"="gate"]${near};);out geom;`;
};

export function osmObjects(answer: unknown, frame: ReturnType<typeof mapFrame>): Obj[] {
  const out: Obj[] = [];
  for (const e of ((answer as any)?.elements ?? []) as any[]) {
    const tags = e?.tags ?? {}, name = typeof tags.name === "string" ? tags.name.slice(0, 60) : "";
    if (e.type === "way" && Array.isArray(e.geometry) && (tags.highway || tags.building)) {
      const pts: Pt[] = e.geometry.filter((g: any) => Number.isFinite(g?.lat) && Number.isFinite(g?.lon)).map((g: any) => frame.toCanvas(g.lat, g.lon));
      const closed = !!tags.building && pts.length > 3 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y;
      if (closed) pts.pop();
      if (pts.length >= 2) out.push({ id: `osm-w${e.id}`, layer: SITE_LAYERS[tags.building ? "building" : "road"].id, t: "line", pts, src: "osm", ...(closed && { closed }), ...(name && { name }) });
    } else if (e.type === "node" && Number.isFinite(e.lat) && Number.isFinite(e.lon) && (tags.entrance || tags.barrier === "gate"))
      out.push({ id: `osm-n${e.id}`, layer: SITE_LAYERS.access.id, t: "circle", c: frame.toCanvas(e.lat, e.lon), r: 800, src: "osm", name: name || (tags.barrier === "gate" ? "Gerbang" : "Pintu masuk") });
  }
  // Buildings and ways in matter most on a site plan, so they are kept first when there is too much.
  return out.sort((a, b) => Number(a.layer === SITE_LAYERS.road.id) - Number(b.layer === SITE_LAYERS.road.id)).slice(0, MAX_OSM);
}

/** The document with the site layers, and what was fetched before replaced by what is given. */
export function withSite<T extends { drawObjects?: Record<string, Obj>; drawLayers?: Record<string, Layer> }>(doc: T, fetched?: Obj[]): T {
  const layers = { ...doc.drawLayers };
  for (const l of Object.values(SITE_LAYERS)) layers[l.id] ??= l;
  if (!fetched) return { ...doc, drawLayers: layers };
  const kept = Object.entries(doc.drawObjects ?? {}).filter(([, o]) => o.src !== "osm");
  return { ...doc, drawLayers: layers, drawObjects: { ...Object.fromEntries(kept), ...Object.fromEntries(fetched.map((o) => [o.id, o])) } };
}

type Win = { x: number; y: number; w: number; h: number };
const within = (p: Pt, b: Win) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
/** A polyline cut to a window: the pieces that are inside it. */
export function clipLine(pts: Pt[], b: Win): Pt[][] {
  const out: Pt[][] = [];
  let piece: Pt[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], d = { x: pts[i].x - a.x, y: pts[i].y - a.y };
    let lo = 0, hi = 1, hit = true;
    for (const [p, q] of [[-d.x, a.x - b.x], [d.x, b.x + b.w - a.x], [-d.y, a.y - b.y], [d.y, b.y + b.h - a.y]]) {
      if (p === 0) { if (q < 0) hit = false; } else if (p < 0) lo = Math.max(lo, q / p); else hi = Math.min(hi, q / p);
    }
    if (!hit || lo > hi) continue;
    const at = (t: number): Pt => ({ x: a.x + d.x * t, y: a.y + d.y * t }), from = at(lo), to = at(hi), last = piece[piece.length - 1];
    if (!last || Math.hypot(last.x - from.x, last.y - from.y) > 1) { if (piece.length > 1) out.push(piece); piece = [from]; }
    piece.push(to);
  }
  if (piece.length > 1) out.push(piece);
  return out;
}

/** What the site sheet draws: fetched things cut to the neighbourhood of the site, what a person drew left whole. */
export function siteAround(around: Array<{ o: Obj; kind: SiteKind }>, site: Win): Array<{ o: Obj; kind: SiteKind }> {
  const g = Math.max(30000, Math.max(site.w, site.h) * 0.4), b = { x: site.x - g, y: site.y - g, w: site.w + 2 * g, h: site.h + 2 * g };
  return around.flatMap(({ o, kind }) => {
    if (o.src !== "osm") return [{ o, kind }];
    if (o.t === "circle") return within(o.c, b) ? [{ o, kind }] : [];
    if (o.t !== "line") return [{ o, kind }];
    return clipLine(o.closed ? [...o.pts, o.pts[0]] : o.pts, b).map((pts, i) => ({ o: { ...o, id: `${o.id}-${i}`, pts, closed: false }, kind }));
  });
}
