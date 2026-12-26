// Free 2D drawing: what is saved in the layout document and how it is read back. Millimetres on the canvas,
// y down, the same frame as segments and obstacles. Angles here are clockwise on screen (atan2 of x, y).
import type { FieldSegment, Obstacle, Walkway } from "../../PVLayout";
import type { TurnedBox } from "../../pv/turned";

export interface Pt { x: number; y: number }
/** 0 is the object itself (drawn), s a segment, b an obstacle, w a walkway. */
export type Ref = { k: "o" | "s" | "b" | "w"; id: string };
export const refKey = (r: Ref) => `${r.k}:${r.id}`;
/** A point that may hang on an object: `i` is its key point (vertex, i + 0.5 for the middle of edge i, -1 centre). */
export interface Anchor { x: number; y: number; ref?: Ref; i?: number }

export type DimMode = "aligned" | "x" | "y" | "radius" | "angle";
export type Pattern = "miring" | "silang" | "penuh";
export type Tick = "miring" | "panah" | "titik";
export type Unit = "mm" | "m";
/** Line type and width of one object; without them it takes those of its layer. `z` above 0 lies on top, below 0 underneath. */
/** `color` is an AutoCAD colour number of its own; without it the layer's. `part` marks a piece of the symbol being edited. */
/** `src` marks what was fetched from OpenStreetMap, which the site sheet must attribute; `name` is what the map calls it. */
interface Base { id: string; layer: string; src?: "osm"; name?: string; line?: LineType; weight?: number; color?: number; z?: number; part?: Extract<Obj, { t: "insert" }> }
export type Obj = Base & (
  /** `bulge` per side, as DXF keeps it: tan of a quarter of the arc, positive counter-clockwise. `width` in mm of roof. */
  | { t: "line"; pts: Pt[]; closed?: boolean; bulge?: number[]; width?: number }
  | { t: "circle"; c: Pt; r: number }
  /** From a0, sweeping `sweep` degrees clockwise on screen. */
  | { t: "arc"; c: Pt; r: number; a0: number; sweep: number }
  /** `h` is the letter height on paper in mm, so it reads at any sheet scale. */
  /** `rh` is a letter height on the roof in mm instead, for lettering taken over with the lines around it: it grows and shrinks with them. */
  | { t: "text"; at: Pt; text: string; h: number; rh?: number; rot?: number; style?: string }
  | { t: "leader"; pts: Anchor[]; text: string; h: number; style?: string }
  /** Radius: a is the centre, b on the curve. Angle: a is the corner, b and c on the two sides. `at` places the dimension line. */
  | { t: "dim"; mode: DimMode; a: Anchor; b: Anchor; c?: Anchor; at: Pt; style?: string; h?: number; dp?: number; unit?: Unit; tick?: Tick; textAt?: Pt }
  /** Follows the closed object it was made in, while that exists. */
  | { t: "hatch"; pts: Pt[]; of?: Ref; pattern: Pattern; spacing: number }
  | { t: "insert"; block: string; at: Pt; rot: number; flip?: boolean; scale: number; attrs?: Record<string, string> }
  /** `auto` fills the rows from the symbols of the drawing, so it is never typed. */
  | { t: "table"; at: Pt; rows: string[][]; h: number; auto?: "attrs" }
  /** Hides what lies under it. */
  | { t: "wipe"; pts: Pt[] }
);
export type ObjType = Obj["t"];

export type LineType = "solid" | "dashed" | "dashdot" | "dotted";
export interface Layer { id: string; name: string; color: number; line: LineType; weight?: number; visible: boolean; locked: boolean }
export interface Block { id: string; name: string; objects: Obj[] }
/** A named standard: change it and every note or dimension that uses it follows. */
export type Style = { id: string; name: string; h: number } & ({ kind: "text" } | { kind: "dim"; dp: number; unit: Unit; tick: Tick });

export interface Drawing { drawObjects: Record<string, Obj>; drawLayers: Record<string, Layer>; drawBlocks: Record<string, Block>; drawStyles: Record<string, Style> }
export const DRAW_KEYS = ["drawObjects", "drawLayers", "drawBlocks", "drawStyles"] as const;

/** AutoCAD colour numbers, shown with colours that read on a dark and a light canvas. */
export const COLORS: Array<[aci: number, name: string, css: string]> = [[7, "Hitam/putih", "var(--text)"], [1, "Merah", "#e5534b"], [2, "Kuning", "#c9a100"], [3, "Hijau", "#3fa34d"], [4, "Sian", "#1f9fb0"], [5, "Biru", "#4a7fe0"], [6, "Magenta", "#c05ac0"], [8, "Abu-abu", "#8b948f"], [30, "Jingga", "#e07b2c"]];
export const cssOf = (aci: number) => (COLORS.find((c) => c[0] === aci) ?? COLORS[0])[2];
export const LINE_TYPES: Array<[LineType, string]> = [["solid", "Utuh"], ["dashed", "Putus-putus"], ["dashdot", "Garis titik"], ["dotted", "Titik-titik"]];

/** Line widths of ISO 128-20, in mm of paper. */
export const WEIGHTS = [0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2];
export const TICKS: Array<[Tick, string]> = [["miring", "Garis miring"], ["panah", "Panah"], ["titik", "Titik"]];

export const BASE_LAYER: Layer = { id: "0", name: "Gambar", color: 7, line: "solid", visible: true, locked: false };
export const layerOf = (d: Drawing, id: string): Layer => d.drawLayers[id] ?? d.drawLayers["0"] ?? BASE_LAYER;
export const layersOf = (d: Drawing): Layer[] => { const all = Object.values(d.drawLayers); return (d.drawLayers["0"] ? all : [BASE_LAYER, ...all]).sort((a, b) => a.name.localeCompare(b.name, "id")); };

// ------------------------------------------------------------------ reading what is stored
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const pt = (p: any): p is Pt => !!p && num(p.x) && num(p.y);
const pts = (a: unknown, least: number): boolean => Array.isArray(a) && a.length >= least && a.every(pt);
const SHAPES: Record<ObjType, (o: any) => boolean> = {
  line: (o) => pts(o.pts, 2) && (o.bulge === undefined || (Array.isArray(o.bulge) && o.bulge.every(num))) && (o.width === undefined || (num(o.width) && o.width >= 0)),
  circle: (o) => pt(o.c) && num(o.r) && o.r > 0,
  arc: (o) => pt(o.c) && num(o.r) && o.r > 0 && num(o.a0) && num(o.sweep) && o.sweep > 0 && o.sweep <= 360,
  text: (o) => pt(o.at) && typeof o.text === "string" && num(o.h) && o.h > 0 && (o.rh === undefined || (num(o.rh) && o.rh > 0)),
  leader: (o) => pts(o.pts, 2) && typeof o.text === "string" && num(o.h) && o.h > 0,
  dim: (o) => ["aligned", "x", "y", "radius", "angle"].includes(o.mode) && pt(o.a) && pt(o.b) && pt(o.at) && (o.mode !== "angle" || pt(o.c)),
  hatch: (o) => pts(o.pts, 3) && ["miring", "silang", "penuh"].includes(o.pattern) && num(o.spacing) && o.spacing > 0,
  insert: (o) => typeof o.block === "string" && pt(o.at) && num(o.rot) && num(o.scale) && o.scale > 0 && (o.attrs === undefined || (!!o.attrs && typeof o.attrs === "object" && Object.values(o.attrs).every((v) => typeof v === "string"))),
  table: (o) => pt(o.at) && num(o.h) && o.h > 0 && Array.isArray(o.rows) && o.rows.every((r: unknown) => Array.isArray(r) && r.every((v) => typeof v === "string")),
  wipe: (o) => pts(o.pts, 3),
};
const style = (s: any) => typeof s.name === "string" && num(s.h) && s.h > 0 && (s.kind === "text" || (s.kind === "dim" && num(s.dp) && s.dp >= 0 && s.dp <= 3 && (s.unit === "mm" || s.unit === "m") && TICKS.some((t) => t[0] === s.tick)));
export const validObj = (o: any): o is Obj => !!o && typeof o.id === "string" && typeof o.layer === "string" && Object.prototype.hasOwnProperty.call(SHAPES, o.t) && SHAPES[o.t as ObjType](o)
  && (o.color === undefined || num(o.color)) && (o.part === undefined || (o.part?.t === "insert" && typeof o.part.id === "string" && typeof o.part.layer === "string" && SHAPES.insert(o.part)));
const record = <T,>(raw: unknown, ok: (v: any) => boolean): Record<string, T> => Object.fromEntries(Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}).filter(([id, v]: [string, any]) => v && v.id === id && ok(v))) as Record<string, T>;

/** The drawing inside a layout document; anything malformed is left out, a project without one gets an empty one. */
export function readDrawing(doc: unknown): Drawing {
  const d = (doc ?? {}) as Record<string, unknown>;
  return {
    drawObjects: record<Obj>(d.drawObjects, validObj),
    drawLayers: record<Layer>(d.drawLayers, (l) => typeof l.name === "string" && num(l.color) && LINE_TYPES.some((t) => t[0] === l.line)),
    drawBlocks: record<Block>(d.drawBlocks, (b) => typeof b.name === "string" && Array.isArray(b.objects) && b.objects.every(validObj)),
    drawStyles: record<Style>(d.drawStyles, style),
  };
}

let seq = 0;
export const newId = (p = "d") => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`;

/** Everything a command can see. Segments leave out the untouched starter rectangle. */
export interface World extends Drawing {
  segments: FieldSegment[]; obstacles: Obstacle[]; walkways: Walkway[];
  modules: TurnedBox[];
  /** How far the canvas is turned from north up. */
  north: number;
}

type Patch<T> = Record<string, T | null> | undefined;
/** The drawing with a change applied; null removes. */
export function patchDrawing(d: Drawing, p: { objects?: Patch<Obj>; layers?: Patch<Layer>; blocks?: Patch<Block>; styles?: Patch<Style> }): Drawing {
  const merge = <T,>(all: Record<string, T>, by: Patch<T>): Record<string, T> => {
    if (!by || !Object.keys(by).length) return all;
    const next = { ...all };
    for (const [id, v] of Object.entries(by)) if (v === null) delete next[id]; else next[id] = v;
    return next;
  };
  const drawObjects = merge(d.drawObjects, p.objects), drawLayers = merge(d.drawLayers, p.layers), drawBlocks = merge(d.drawBlocks, p.blocks), drawStyles = merge(d.drawStyles, p.styles);
  return drawObjects === d.drawObjects && drawLayers === d.drawLayers && drawBlocks === d.drawBlocks && drawStyles === d.drawStyles ? d : { drawObjects, drawLayers, drawBlocks, drawStyles };
}
