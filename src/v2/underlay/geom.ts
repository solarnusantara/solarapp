// The line work of an underlay, kept beside its picture: whole numbers in a frame that matches the picture
// exactly, so placing, turning and scaling the picture places the lines too.
import type { DxfDrawing } from "../dxf";

export interface GeomPath { l: number; p: Int32Array; /** Centre and radius of a true circle or arc. */ round?: [number, number, number] }
export interface GeomText { l: number; x: number; y: number; h: number; /** Degrees, clockwise on screen. */ rot: number; ax: number; ay: number; t: string }
export interface Geom {
  /** Size of the frame; x right, y down. */
  w: number; h: number;
  /** DXF and DWG lines are drawn as vectors. Those of a PDF only serve snapping and taking over. */
  drawn: boolean;
  /** Millimetres on the printed page per grid step; PDF only. */
  mm?: number;
  layers: string[]; paths: GeomPath[]; texts: GeomText[];
}

/** Grid steps along the long side: 0.05 mm on a 500 m drawing, and whole numbers a canvas still holds exactly. */
export const GRID = 10_000_000;
const MAX_SEGMENTS = 1_000_000;

/** Same frame as the picture painted from this drawing: its box and a 1 % margin. */
export function fromDxf(d: DxfDrawing): Geom {
  const pad = Math.max(d.box.w, d.box.h) * 0.01, w = d.box.w + 2 * pad, h = d.box.h + 2 * pad, k = GRID / Math.max(w, h);
  const X = (x: number) => Math.round((x - d.box.x + pad) * k), Y = (y: number) => Math.round((d.box.y + d.box.h + pad - y) * k);
  const layers: string[] = [], at = new Map<string, number>();
  const layer = (name: string) => { let i = at.get(name); if (i === undefined) { i = layers.push(name) - 1; at.set(name, i); } return i; };
  const paths = d.paths.map(({ layer: l, pts, round }): GeomPath => {
    const p = new Int32Array(pts.length * 2);
    pts.forEach(([x, y], i) => { p[2 * i] = X(x); p[2 * i + 1] = Y(y); });
    return { l: layer(l), p, ...(round && { round: [X(round[0]), Y(round[1]), Math.round(round[2] * k)] as [number, number, number] }) };
  });
  const texts = d.texts.map((t): GeomText => ({ l: layer(t.layer), x: X(t.x), y: Y(t.y), h: Math.round(t.h * k), rot: -t.rot || 0, ax: t.ax, ay: t.ay, t: t.t }));
  return { w: Math.round(w * k), h: Math.round(h * k), drawn: true, layers, paths, texts };
}

/** The frame's top left corner and width in millimetres of the CAD file, to lay a second file over the first. */
export function originMm(d: DxfDrawing): [number, number, number] | undefined {
  if (!d.mmPerUnit) return undefined;
  const pad = Math.max(d.box.w, d.box.h) * 0.01;
  return [(d.box.x - pad) * d.mmPerUnit, (d.box.y + d.box.h + pad) * d.mmPerUnit, (d.box.w + 2 * pad) * d.mmPerUnit];
}

type M = [number, number, number, number, number, number];
const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

export interface PdfPage {
  /** pdf.js OPS. */
  ops: Record<string, number>;
  fnArray: ArrayLike<number>; argsArray: unknown[];
  /** The page at scale 1: its transform and size. */
  view: { transform: number[]; width: number; height: number };
  text?: Array<{ str: string; transform: number[] }>;
}

/** The straight and curved lines a PDF page paints. A scanned page paints only a picture and gives none. */
export function fromPdf({ ops, fnArray, argsArray, view, text = [] }: PdfPage): Geom {
  const k = GRID / Math.max(view.width, view.height), paths: GeomPath[] = [];
  let m = [...view.transform] as M, total = 0;
  const stack: M[] = [];
  let pending: number[][] = [];
  // One path may arrive in several pieces, so where the pen stands outlives each piece.
  let start: [number, number] = [0, 0], cur: [number, number] = [0, 0];
  const painting = new Set([ops.stroke, ops.closeStroke, ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]);
  const at = (x: number, y: number): [number, number] => [Math.round((m[0] * x + m[2] * y + m[4]) * k), Math.round((m[1] * x + m[3] * y + m[5]) * k)];
  for (let i = 0; i < fnArray.length && total < MAX_SEGMENTS; i++) {
    const fn = fnArray[i], args = argsArray[i] as any;
    if (fn === ops.save) stack.push(m);
    else if (fn === ops.restore) m = stack.pop() ?? m;
    else if (fn === ops.transform) m = times(m, args as M);
    else if (fn === ops.paintFormXObjectBegin) { stack.push(m); if (args?.[0]) m = times(m, Array.from(args[0]) as M); }
    else if (fn === ops.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === ops.constructPath) {
      const [codes, c] = args as [ArrayLike<number>, ArrayLike<number>];
      let j = 0, run: number[] = [];
      const done = () => { if (run.length >= 4) pending.push(run); run = []; };
      const to = (x: number, y: number) => { if (!run.length) run.push(...at(...cur)); cur = [x, y]; run.push(...at(x, y)); };
      for (let n = 0; n < codes.length; n++) {
        const op = codes[n];
        if (op === ops.moveTo) { done(); cur = start = [c[j], c[j + 1]]; j += 2; }
        else if (op === ops.lineTo) { to(c[j], c[j + 1]); j += 2; }
        else if (op === ops.curveTo || op === ops.curveTo2 || op === ops.curveTo3) {
          const p0 = cur, a: [number, number] = op === ops.curveTo2 ? p0 : [c[j], c[j + 1]], at2 = op === ops.curveTo ? j + 2 : op === ops.curveTo2 ? j : j + 2;
          const end: [number, number] = op === ops.curveTo ? [c[j + 4], c[j + 5]] : [c[j + 2], c[j + 3]];
          const b: [number, number] = op === ops.curveTo3 ? end : [c[at2], c[at2 + 1]];
          for (let s = 1; s <= 8; s++) { const t = s / 8, u = 1 - t; to(u * u * u * p0[0] + 3 * u * u * t * a[0] + 3 * u * t * t * b[0] + t * t * t * end[0], u * u * u * p0[1] + 3 * u * u * t * a[1] + 3 * u * t * t * b[1] + t * t * t * end[1]); }
          j += op === ops.curveTo ? 6 : 4;
        } else if (op === ops.closePath) { if (run.length) to(...start); done(); cur = start; }
        else if (op === ops.rectangle) {
          done();
          const [x, y, w, h] = [c[j], c[j + 1], c[j + 2], c[j + 3]]; j += 4;
          pending.push([...at(x, y), ...at(x + w, y), ...at(x + w, y + h), ...at(x, y + h), ...at(x, y)]);
          cur = start = [x, y];
        }
      }
      done();
    } else if (painting.has(fn)) {
      for (const run of pending) { total += run.length / 2; paths.push({ l: 0, p: Int32Array.from(run) }); }
      pending = [];
    } else if (fn === ops.endPath) pending = []; // Only a clipping outline, nothing on the page.
  }
  m = [...view.transform] as M;
  const texts = text.filter((t) => t.str.trim()).map((t): GeomText => {
    const [a, b, c, d, e, f] = times(m, t.transform as M), [x, y] = [Math.round(e * k), Math.round(f * k)];
    // The em height of the file; capitals are about 0.7 of it.
    return { l: 1, x, y, h: Math.round(Math.hypot(c, d) * 0.7 * k), rot: (Math.atan2(b, a) * 180) / Math.PI, ax: 0, ay: 0, t: t.str };
  });
  return { w: Math.round(view.width * k), h: Math.round(view.height * k), drawn: false, mm: 25.4 / 72 / k, layers: ["Garis PDF", "Teks PDF"], paths, texts };
}

// Stored form -------------------------------------------------------------------------------------
/** Each file stays under the 4 MB the server takes. */
const PART = 3_500_000;

async function pipe(data: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Bytes gzipped and cut into base64 pieces the server takes. */
export async function pack(data: Uint8Array): Promise<string[]> {
  const bytes = await pipe(data, new CompressionStream("gzip"));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const z = btoa(bin);
  return Array.from({ length: Math.ceil(z.length / PART) }, (_, i) => z.slice(i * PART, (i + 1) * PART));
}
export const unpack = (parts: string[]) => pipe(Uint8Array.from(atob(parts.join("")), (c) => c.charCodeAt(0)), new DecompressionStream("gzip"));

/** JSON parts of one underlay, gzipped. */
export async function encodeGeom(g: Geom): Promise<string[]> {
  const paths = g.paths.map(({ l, p, round }) => {
    const d = new Array<number>(p.length + 1);
    d[0] = l;
    for (let i = 0; i < p.length; i++) d[i + 1] = i < 2 ? p[i] : p[i] - p[i - 2];
    return round ? { d, r: round } : d;
  });
  const parts = await pack(new TextEncoder().encode(JSON.stringify({ ...g, paths })));
  return parts.map((z, i) => JSON.stringify({ underlay: 1, i, n: parts.length, z }));
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** Stored files are data from outside: whatever is not the expected shape is left out. */
export async function decodeGeom(parts: string[]): Promise<Geom> {
  const raw = JSON.parse(new TextDecoder().decode(await unpack(parts.map((s) => JSON.parse(s) as { i: number; z: string }).sort((a, b) => a.i - b.i).map((x) => x.z))));
  if (!num(raw?.w) || !num(raw.h) || !Array.isArray(raw.layers) || !Array.isArray(raw.paths) || !Array.isArray(raw.texts)) throw new Error("underlay file not readable");
  const paths: GeomPath[] = [];
  for (const q of raw.paths) {
    const d: number[] = Array.isArray(q) ? q : q?.d;
    if (!Array.isArray(d) || d.length < 5 || !d.every(num)) continue;
    const p = Int32Array.from(d.slice(1));
    for (let i = 2; i < p.length; i++) p[i] += p[i - 2];
    paths.push({ l: d[0], p, ...(Array.isArray(q?.r) && q.r.length === 3 && q.r.every(num) && { round: q.r as [number, number, number] }) });
  }
  const texts = (raw.texts as GeomText[]).filter((t) => t && [t.l, t.x, t.y, t.h, t.rot, t.ax, t.ay].every(num) && typeof t.t === "string");
  return { w: raw.w, h: raw.h, drawn: raw.drawn === true, ...(num(raw.mm) && raw.mm > 0 && { mm: raw.mm }), layers: raw.layers.map(String), paths, texts };
}
