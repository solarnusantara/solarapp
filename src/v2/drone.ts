// The roof as a drone measured it, against the roof as it is drawn. The engine reads the file; this only
// asks, and writes what the person ticked. Nothing changes by itself.
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { engineFetch } from "../engine/client";
import type { SavedLayout } from "../engine/layoutStore";
import { buildFrame } from "../engine/sceneAdapter";
import { follow, renumber } from "./draft";

export interface Fit {
  tilt_deg: number; azimuth_deg: number | null; height_m: number | null; rms_m: number; on_plane: number; coverage: number;
  keepouts: Array<{ id: string; height_above_roof_m: number | null }>;
  objects: Array<{ polygon_enu: Array<[number, number]>; height_above_roof_m: number; area_m2: number }>; other_objects: number;
}
export interface Reading { low_elevation_m: number; high_elevation_m: number; cell_m: number; roofs: Array<{ id: string; fit?: Fit; error?: string; message?: string }> }
export interface Placement { groundM: number | null; eastM: number; northM: number }
export interface Found { roof: string; x: number; y: number; w: number; h: number; heightM: number; areaM2: number }
export interface Picks { roofs: string[]; heights: boolean; objects: Found[] }

const MAX_MB = 96;
const roofsOf = (l: SavedLayout) => (l.segments ?? []).filter((s) => s.visible !== false && (s.polygon?.length ?? 0) >= 3);
const inside = (x: number, y: number, ring: Array<{ x: number; y: number }>) => ring.reduce((hit, a, i) => { const b = ring[(i + ring.length - 1) % ring.length]; return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !hit : hit; }, false);
const middle = (o: { x: number; y: number; w: number; h: number }) => [o.x + o.w / 2, o.y + o.h / 2] as const;

export function dsmRequest(layout: SavedLayout, at: Placement) {
  const site = layout.site?.coordinates;
  if (!site) throw new Error("Isi lokasi proyek dulu, supaya hasil drone jatuh di tempat yang benar.");
  const frame = buildFrame(layout), roofs = roofsOf(layout);
  if (!roofs.length) throw new Error("Gambar area atap dulu di Layout.");
  return {
    latitude: site.lat, longitude: site.lng, ground_elevation_m: at.groundM, offset_enu_m: [at.eastM, at.northM],
    roofs: roofs.map((s) => ({
      id: s.id, polygon_enu: s.polygon.map((p) => frame.toEnu(p.x, p.y)),
      keepouts: (layout.obstacles ?? []).filter((o) => inside(...middle(o), s.polygon)).map((o) => ({ id: String(o.id), polygon_enu: [[o.x, o.y], [o.x + o.w, o.y], [o.x + o.w, o.y + o.h], [o.x, o.y + o.h]].map(([x, y]) => frame.toEnu(x, y)) })),
    })),
  };
}

export async function readDsm(layout: SavedLayout, file: File, at: Placement): Promise<Reading> {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(`Berkas DSM paling besar ${MAX_MB} MB. Potong ke area atap atau turunkan resolusinya.`);
  const form = new FormData();
  form.append("request", JSON.stringify(dsmRequest(layout, at))); form.append("dsm", file);
  const r = await engineFetch("roof/dsm-fit", { method: "POST", raw: form }).catch((e: any) => {
    if (e?.code === "busy") throw new Error("Server sedang membaca DSM lain. Coba lagi sebentar.");
    if (e?.detail?.error === "geotiff_unreadable") throw new Error("Berkas ini tidak bisa dibaca sebagai GeoTIFF. Ekspor DSM sebagai GeoTIFF dari WebODM, Pix4D atau DJI Terra.");
    // The engine says in plain words what is wrong with the file.
    throw new Error(e?.detail?.message ?? e?.message ?? "Server belum bisa dihubungi.");
  });
  return r.json();
}

/** Things on the roof nobody drew yet, as the box around them on the canvas. */
export function foundObjects(layout: SavedLayout, r: Reading): Found[] {
  const frame = buildFrame(layout), drawn = layout.obstacles ?? [];
  return r.roofs.flatMap((roof) => (roof.fit?.objects ?? []).map((o) => {
    const at = o.polygon_enu.map(([e, n]) => frame.toCanvas(e, n)), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]), x = Math.round(Math.min(...xs)), y = Math.round(Math.min(...ys));
    return { roof: roof.id, x, y, w: Math.round(Math.max(...xs)) - x, h: Math.round(Math.max(...ys)) - y, heightM: Number(o.height_above_roof_m.toFixed(2)), areaM2: o.area_m2 };
  })).filter((f) => { const [x, y] = middle(f); return !drawn.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h); });
}

/** The layout with what was ticked, its modules laid again where they were automatic. `kept`: roofs whose modules were edited by hand. */
export function applyReading(doc: SavedLayout, r: Reading, picks: Picks): { doc: SavedLayout; kept: string[] } {
  const was = { obstacles: doc.obstacles ?? [], walkways: doc.walkways ?? [] }, fits = new Map(r.roofs.map((x) => [x.id, x.fit])), kept: string[] = [];
  const height = new Map(picks.heights ? r.roofs.flatMap((x) => x.fit?.keepouts ?? []).filter((k) => (k.height_above_roof_m ?? 0) > 0).map((k) => [k.id, Number(k.height_above_roof_m!.toFixed(2))]) : []);
  let id = Math.max(0, ...was.obstacles.map((o) => Number(o.id) || 0));
  // Each find keeps a number of its own, so a list or a note can point at one.
  let named = Math.max(0, ...was.obstacles.map((o: any) => Number(/^Dari drone (\d+)$/.exec(o.label ?? "")?.[1]) || 0));
  const obstacles = [
    ...was.obstacles.map((o) => (height.has(String(o.id)) ? { ...o, heightM: height.get(String(o.id)) } : o)),
    ...picks.objects.map((o) => ({ id: ++id, x: o.x, y: o.y, w: o.w, h: o.h, label: `Dari drone ${++named}`, heightM: o.heightM, visible: true })),
  ];
  const all = (doc.segments ?? []) as FieldSegment[];
  const segments = all.map((s) => {
    const fit = picks.roofs.includes(s.id) ? fits.get(s.id) : undefined;
    const next = fit ? { ...s, tilt: Number(fit.tilt_deg.toFixed(1)), azimuth: fit.azimuth_deg === null ? s.azimuth : Number(fit.azimuth_deg.toFixed(1)) % 360 } : s;
    const out = follow(s, next, all, was, { obstacles, walkways: was.walkways }, generatePanelsForSegment);
    if (out.kept) kept.push(s.name);
    return out.segment;
  });
  return { doc: { ...doc, segments: renumber(segments), obstacles }, kept };
}
