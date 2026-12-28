// What a roof needs beside the modules: safety line, washing pipe, cable tray, mesh over skylights, inverter frame.
// Lines are drawn by people or proposed from the modules. A spacing nobody gave is assumed for the cost estimate only,
// and every quantity made with it says so; the drawings keep asking for the real one.
import type { SavedLayout } from "../engine/layoutStore";
import type { FieldSegment } from "../PVLayout";
import { inside, reach, sideOf, turnBack, uphill, type Service } from "../pv/service";
import { covers, levelled, spin } from "../pv/turned";
import type { StudioDesign } from "./design";
import type { Pt } from "./draft";
import { num } from "./format";
import { surveyOf } from "./survey";

export type LineKind = "safety" | "pipe" | "tray" | "fence" | "firewall" | "gutter";
export interface RoofLine { kind: LineKind; points: Pt[]; /** Made by the program and not yet looked at by a person. */ proposed?: boolean }
export const LINE_KINDS: Record<LineKind, { label: string; color: string }> = {
  safety: { label: "Tali pengaman", color: "#f2b544" }, pipe: { label: "Pipa air", color: "#5eb1ff" }, tray: { label: "Tray kabel", color: "#c9a7ff" }, fence: { label: "Pagar atau kanopi peralatan", color: "#8fd19e" },
  firewall: { label: "Dinding api atau sambungan muai", color: "#ff7a59" },
  gutter: { label: "Talang", color: "#4fd1c5" },
};
/** Stored in the shared document as one entry per line, so two people never overwrite each other's. */
export type RoofLines = Record<string, RoofLine>;
export interface RoofKit {
  anchorM: number | null; tapM: number | null; tanks: number | null; pumps: number | null;
  trayMm: number | null; trayDropM: number | null;
  /** How the inverters stand. null: nobody decided. */
  inverterMount: "frame" | "wall" | null; fenceM: number | null;
}
/**
 * Anchors: makers of permanent lifelines allow 12 m (KeeLine) to 15 m (Tractel) between them. Supports: 5 ft at most in a rail-on-standing-seam manual.
 * Taps, tanks, pumps and tray width have no source: they are a plain guess of a common size.
 */
export const ASSUMED = { anchorM: 12, tapM: 20, tanks: 1, pumps: 1, trayMm: 200, supportM: 1.5 } as const;
const EMPTY: RoofKit = { anchorM: null, tapM: null, tanks: null, pumps: null, trayMm: null, trayDropM: null, inverterMount: null, fenceM: null };

const point = (p: any): p is Pt => Number.isFinite(p?.x) && Number.isFinite(p?.y);
export function roofLinesOf(layout: SavedLayout | null | undefined): Array<RoofLine & { id: string }> {
  const all = (layout as any)?.roofLines;
  if (!all || typeof all !== "object") return [];
  return Object.entries(all as RoofLines).filter(([, l]) => l && l.kind in LINE_KINDS && Array.isArray(l.points) && l.points.length > 1 && l.points.every(point)).map(([id, l]) => ({ id, ...l }));
}
export const roofKitOf = (layout: SavedLayout | null | undefined): RoofKit => ({ ...EMPTY, ...((layout as any)?.roofKit ?? {}) });
export const skylightsOf = (layout: SavedLayout | null | undefined) => (layout?.obstacles ?? []).filter((o) => o.type === "skylight");

const legsOf = (l: RoofLine) => l.points.slice(1).map((b, i) => ({ a: l.points[i], b, m: Math.hypot(b.x - l.points[i].x, b.y - l.points[i].y) / 1000 }));
export const lengthM = (l: RoofLine): number => legsOf(l).reduce((n, x) => n + x.m, 0);
/** Points at most `every` metres apart, with one at both ends and at every corner. */
export const pointsAlong = (l: RoofLine, every: number): number => 1 + legsOf(l).reduce((n, x) => n + Math.max(1, Math.ceil(x.m / every - 1e-9)), 0);

/** Wide enough to walk through; the joint between two modules is not. */
const AISLE_MM = 300;
/** A pipe further away than this does not serve the field. */
const SERVES_MM = 3000;
interface Field { rot: number; x0: number; y0: number; x1: number; y1: number; aisles: { x: number[]; y: number[] } }

/** The free strips that run through the whole field, by where they cross each axis. */
function fieldOf(panels: any[]): Field {
  const rot = Number(panels[0].rot) || 0, flat = panels.map((p) => levelled(p));
  const gaps = (from: (p: any) => number, to: (p: any) => number) => {
    const spans = flat.map((p) => [from(p), to(p)]).sort((a, b) => a[0] - b[0]), out: number[] = [];
    let end = spans[0][1];
    for (const [a, b] of spans) { if (a - end >= AISLE_MM) out.push((a + end) / 2); end = Math.max(end, b); }
    return out;
  };
  return {
    rot, x0: Math.min(...flat.map((p) => p.x)), y0: Math.min(...flat.map((p) => p.y)), x1: Math.max(...flat.map((p) => p.x + p.w)), y1: Math.max(...flat.map((p) => p.y + p.h)),
    aisles: { x: gaps((p) => p.x, (p) => p.x + p.w), y: gaps((p) => p.y, (p) => p.y + p.h) },
  };
}
const fieldsOf = (layout: SavedLayout | null | undefined) => (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length).map((s) => ({ seg: s, field: fieldOf(s.panels) }));

/** One tap for every aisle that ends at the pipe, as on the roofs that were built. null: no aisle reaches it. */
export function aisleTaps(line: RoofLine, layout: SavedLayout | null | undefined): number | null {
  let n = 0;
  for (const { field: f } of fieldsOf(layout)) for (const { a, b } of legsOf(line)) {
    const p = spin(a, -f.rot), q = spin(b, -f.rot), flat = Math.abs(q.y - p.y) <= Math.abs(q.x - p.x) * 0.1, up = Math.abs(q.x - p.x) <= Math.abs(q.y - p.y) * 0.1;
    if (flat && (p.y + q.y) / 2 > f.y0 - SERVES_MM && (p.y + q.y) / 2 < f.y1 + SERVES_MM) n += f.aisles.x.filter((x) => x > Math.min(p.x, q.x) && x < Math.max(p.x, q.x)).length;
    else if (up && (p.x + q.x) / 2 > f.x0 - SERVES_MM && (p.x + q.x) / 2 < f.x1 + SERVES_MM) n += f.aisles.y.filter((y) => y > Math.min(p.y, q.y) && y < Math.max(p.y, q.y)).length;
  }
  return n || null;
}

/** Taps on all pipes: at the given spacing, otherwise one per aisle, otherwise at the assumed spacing. */
export function tapsOf(pipes: RoofLine[], layout: SavedLayout | null | undefined): number {
  const every = roofKitOf(layout).tapM, aisles = every ? 0 : pipes.reduce((n, l) => n + (aisleTaps(l, layout) ?? 0), 0);
  return aisles || pipes.reduce((n, l) => n + pointsAlong(l, every ?? ASSUMED.tapM), 0);
}

/** How far each line runs outside the modules, so the three do not lie on top of each other. */
const OFFSET: Record<Exclude<LineKind, "fence" | "firewall" | "gutter">, number> = { tray: 200, pipe: 450, safety: 800 };
/** Room for the three of them between the modules and the edge of the roof. */
export const SERVICE_MM = 1000;
/** In less than this the lines cannot be told apart, so none are proposed. */
const TIGHT_MM = 300;
/** Two roofs that meet at one ridge share its lines. */
const SAME_RIDGE_MM = 3000;

interface Edge { seg: FieldSegment; f: Field; u: Pt; dir: number; a: Pt; b: Pt; /** From the modules to the edge of the roof. */ free: number }
const flatSide = (f: Field) => f.rot + (f.x1 - f.x0 >= f.y1 - f.y0 ? -90 : 180);
/** The upper side of every field that gets lines of its own. A flat field has them along a long side. */
function edgesOf(layout: SavedLayout | null | undefined): Edge[] {
  const north = Number((layout?.site as any)?.rotationDeg) || 0, out: Edge[] = [], ground = layout?.settings?.system === "Ground-mounted";
  for (const { seg, field: f } of fieldsOf(layout).sort((a, b) => b.seg.panels.length - a.seg.panels.length)) {
    const dir = Number(seg.tilt) > 0.5 && Number.isFinite(Number(seg.azimuth)) ? uphill(Number(seg.azimuth), north) : flatSide(f), u = sideOf(dir, f.rot);
    const at = u.x > 0 || u.y > 0 ? (u.y ? f.y1 : f.x1) : u.y ? f.y0 : f.x0;
    const [a, b] = (u.y ? [{ x: f.x0, y: at }, { x: f.x1, y: at }] : [{ x: at, y: f.y0 }, { x: at, y: f.y1 }]).map((p) => spin(p, f.rot)), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (out.some((g) => beside(g, mid) && Math.abs(turn(a, b) - turn(g.a, g.b)) < 0.1)) continue;
    out.push({ seg, f, u, dir, a, b, free: ground || !(seg.polygon?.length > 2) ? Infinity : reach(turnBack(seg.polygon, f.rot), u) - reach([spin(a, -f.rot)], u) });
  }
  return out;
}
const missing = (layout: SavedLayout | null | undefined): Array<Exclude<LineKind, "fence" | "firewall" | "gutter">> => { const have = new Set(roofLinesOf(layout).map((l) => l.kind)); return (Object.keys(OFFSET) as Array<Exclude<LineKind, "fence" | "firewall" | "gutter">>).filter((k) => !have.has(k)); };

/** Roofs whose modules leave too little room for the lines, with the strip each of them needs. */
export const serviceNeeds = (layout: SavedLayout | null | undefined): Map<string, Service> =>
  new Map(missing(layout).length ? edgesOf(layout).filter((e) => e.free < SERVICE_MM - 1).map((e) => [e.seg.id, { mm: SERVICE_MM, dir: e.dir }]) : []);

/**
 * A line of each missing kind along the upper side of the module fields, where built roofs have their service path,
 * and never beyond the roof: in a narrow strip they lie closer together.
 */
export function proposeLines(layout: SavedLayout | null | undefined): RoofLine[] {
  const kinds = missing(layout);
  return edgesOf(layout).flatMap(({ seg, f, u, a, b, free }) => {
    if (free < TIGHT_MM) return [];
    const d = spin(u, f.rot), scale = Math.min(1, free / SERVICE_MM);
    return kinds.flatMap((kind): RoofLine[] => {
      const by = OFFSET[kind] * scale, [p, q] = [a, b].map((x) => ({ x: x.x + d.x * by, y: x.y + d.y * by })), cut = free === Infinity ? ([p, q] as [Pt, Pt]) : inside(p, q, seg.polygon);
      return cut ? [{ kind, points: cut.map((x) => ({ x: Math.round(x.x), y: Math.round(x.y) })), proposed: true }] : [];
    });
  });
}
/** Uphill for a roof, for a strip somebody asks for by hand. */
export const serviceDir = (seg: Pick<FieldSegment, "tilt" | "azimuth" | "rotation" | "panels">, north: number): number =>
  seg.tilt > 0.5 || !seg.panels.length ? uphill(seg.azimuth, north) : flatSide(fieldOf(seg.panels));
export const trayPaths = (layout: SavedLayout | null | undefined): Pt[][] => roofLinesOf(layout).filter((l) => l.kind === "tray").map((l) => l.points);
const turn = (a: Pt, b: Pt) => { const t = Math.atan2(b.y - a.y, b.x - a.x); return ((t % Math.PI) + Math.PI) % Math.PI; };
/** Whether a point lies next to a line, not merely near its extension. */
function beside(g: { a: Pt; b: Pt }, p: Pt): boolean {
  const w = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
  return covers({ x: (g.a.x + g.b.x) / 2 - w / 2, y: (g.a.y + g.b.y) / 2 - SAME_RIDGE_MM, w, h: 2 * SAME_RIDGE_MM, rot: (Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x) * 180) / Math.PI }, p);
}

/** What holds a rail on this kind of roof. The part itself still comes from the maker of the roof. */
export function supportFor(layout: SavedLayout | null | undefined): { name: string; spec: string } {
  switch (surveyOf(layout ?? null).roofType) {
    case "Metal, standing seam": return { name: "Klem standing seam", spec: "Menjepit lipatan atap, tanpa lubang. Tipe dari profil atap" };
    case "Metal, bentang lebar": return { name: "Dudukan atap metal", spec: "Klem atau sekrup berkaret, dari profil atap" };
    case "Dak beton": return { name: "Kaki rangka di dak", spec: "Angkur atau pemberat dari ahli struktur" };
    case "Genteng": return { name: "Kait genteng", spec: "Ke kaso, di bawah genteng" };
    default: return { name: "Dudukan atap", spec: "Isi jenis atap di Survey" };
  }
}

export interface KitLine { id: string; category: string; description: string; specification: string; unit: string; quantity: number | null; from: string }
/** Only what this project has: an item nobody drew or chose is not on the list. */
export function kitLines(d: StudioDesign, layout: SavedLayout | null): KitLine[] {
  const k = roofKitOf(layout), lines = roofLinesOf(layout), sky = skylightsOf(layout), out: KitLine[] = [];
  const add = (id: string, category: string, description: string, specification: string, unit: string, quantity: number | null, from: string) => out.push({ id: `sync-kit-${id}`, category, description, specification, unit, quantity, from });
  const of = (kind: LineKind) => lines.filter((l) => l.kind === kind), metres = (l: RoofLine[]) => l.reduce((n, x) => n + lengthM(x), 0);
  const drawn = (l: RoofLine[]) => `${num(l.length)} jalur di denah${l.some((x) => x.proposed) ? ", usulan otomatis" : ""}`;
  if (sky.length) add("mesh", "Structure", "Jaring baja pengaman skylight", "Baja galvanis di atas skylight", "m²", sky.reduce((n, o) => n + (o.w * o.h) / 1e6, 0), `${num(sky.length)} skylight di denah`);
  const safety = of("safety"), pipe = of("pipe"), tray = of("tray");
  if (safety.length) {
    add("lifeline", "Structure", "Tali pengaman", "Tipe dari ahli K3", "m", metres(safety), drawn(safety));
    add("anchor", "Structure", "Angkur tali pengaman", "Kekuatan dari ahli struktur", "pcs", safety.reduce((n, l) => n + pointsAlong(l, k.anchorM ?? ASSUMED.anchorM), 0), k.anchorM ? `Tiap paling jauh ${num(k.anchorM, 2)} m, di ujung dan belokan` : `Asumsi tiap ${ASSUMED.anchorM} m, belum dari ahli`);
  }
  if (pipe.length) {
    const aisles = pipe.reduce((n, l) => n + (aisleTaps(l, layout) ?? 0), 0);
    add("pipe", "O&M", "Pipa air pencucian modul", "Diameter dari debit", "m", metres(pipe), drawn(pipe));
    add("tap", "O&M", "Keran pencucian", "Tee dan ball valve", "pcs", tapsOf(pipe, layout), k.tapM ? `Tiap paling jauh ${num(k.tapM, 2)} m` : aisles ? "Satu per lorong antar modul" : `Asumsi tiap ${ASSUMED.tapM} m`);
    add("tank", "O&M", "Tangki air", "Volume perlu data", "unit", k.tanks ?? ASSUMED.tanks, k.tanks === null ? "Asumsi, jumlah belum diisi" : "Perlengkapan atap");
    add("pump", "O&M", "Pompa air", "Head dan debit perlu data", "unit", k.pumps ?? ASSUMED.pumps, k.pumps === null ? "Asumsi, jumlah belum diisi" : "Perlengkapan atap");
  }
  if (tray.length) add("tray", "Cable Tray", d.site.trayWmm && d.site.trayHmm ? `Tray kabel ${num(d.site.trayWmm)} × ${num(d.site.trayHmm)} mm` : `Tray kabel ${num(d.site.trayWmm ?? k.trayMm ?? ASSUMED.trayMm)} mm`, d.site.trayWmm ?? k.trayMm ? "Bahan dan tutup perlu data" : "Lebar asumsi, bahan dan tutup perlu data", "m", metres(tray) + (k.trayDropM ?? 0), `${drawn(tray)}${k.trayDropM ? `, ditambah ${num(k.trayDropM, 1)} m turun di dinding` : ", belum termasuk turun di dinding"}`);
  const units = d.solution ? d.solution.units?.length ?? d.solution.inverterCount + d.solution.secondaryInverterCount : 0;
  // Frames stood under the inverters on the roofs that were built, so that is the assumption once a project plans its equipment.
  const frame = k.inverterMount === "frame" || (k.inverterMount === null && lines.length > 0);
  if (frame && units) add("frame", "Structure", "Rangka baja inverter", "Baja galvanis, profil dari ahli struktur", "set", units, k.inverterMount ? "Satu per inverter" : "Asumsi satu per inverter");
  const fence = of("fence");
  if (fence.length) add("fence", "Civil", "Pagar atau kanopi peralatan", "Tipe dari pemilik bangunan", "m", metres(fence), drawn(fence));
  else if (k.fenceM) add("fence", "Civil", "Pagar area inverter", "", "m", k.fenceM, "Perlengkapan atap");
  return out;
}
