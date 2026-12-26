// A client's own title block, read from a CAD file: its lines and lettering are drawn as they are, and the
// drafter says where the values of each sheet stand on it.
import { parseDxf } from "../dxf";
import { PAPERS } from "./paper";
import type { Pen } from "./pen";

export const CLIENT_FIELDS = { project: "Proyek", client: "Klien", address: "Alamat proyek", title: "Judul gambar", no: "Nomor gambar", sheet: "Lembar ke", scale: "Skala", rev: "Revisi", date: "Tanggal terbit", status: "Status", made: "Dibuat oleh", checked: "Diperiksa oleh", approved: "Disetujui oleh", capacity: "Kapasitas", history: "Tabel revisi" } as const;
export type ClientField = keyof typeof CLIENT_FIELDS;
/** Where a value stands: fractions of the drawing from its top left, and the letter height in mm on A3. */
export interface Mark { x: number; y: number; h: number }
/**
 * `sheet`: the file is a whole frame and takes the place of ours. `box`: it is the title block alone and takes
 * the place of ours in the corner. Lines are x, y in ten thousandths of the drawing; `aspect` is width over height.
 */
export interface ClientKop { name: string; mode: "sheet" | "box"; aspect: number; lines: number[][]; texts: Array<{ x: number; y: number; h: number; t: string; rot?: number; a?: "m" | "e" }>; marks: Partial<Record<ClientField, Mark>> }

/** The layout document carries the drawing, so it has to stay small. */
export const MAX_POINTS = 6000, MAX_TEXTS = 400;
const F = 10000;

export function clientFromDxf(dxf: string, name: string): ClientKop {
  const d = parseDxf(dxf), { x, y, w, h } = d.box;
  const points = d.paths.reduce((n, p) => n + p.pts.length, 0);
  if (points > MAX_POINTS || d.texts.length > MAX_TEXTS) throw new Error("Gambar kop ini terlalu rinci. Sisakan garis dan tulisan kop saja di CAD, simpan ulang, lalu unggah lagi.");
  const mm = d.mmPerUnit ?? 1, aspect = w / h;
  // A frame is the shape of an A sheet and at least as large as A4.
  const mode = aspect > 1.33 && aspect < 1.5 && w * mm >= 250 ? "sheet" : "box";
  const u = (v: number) => Math.round(((v - x) / w) * F), down = (v: number) => Math.round(((y + h - v) / h) * F);
  return {
    name: name.slice(0, 120), mode, aspect, marks: {},
    lines: d.paths.map((p) => p.pts.flatMap(([a, b]) => [u(a), down(b)])),
    // Letter height as a share of the drawing's height; the point of a text is put on its baseline.
    texts: d.texts.map((t) => ({ x: u(t.x), y: down(t.y - t.h * t.ay), h: Math.round((t.h / h) * F * 10) / 10, t: t.t.slice(0, 200), ...(t.rot && { rot: -t.rot }), ...(t.ax && { a: t.ax === 1 ? ("e" as const) : ("m" as const) }) })),
  };
}

const n = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function clientKopOf(v: any): ClientKop | null {
  if (!v || !Array.isArray(v.lines) || !Array.isArray(v.texts) || !(v.aspect > 0) || (v.mode !== "sheet" && v.mode !== "box")) return null;
  const marks: ClientKop["marks"] = {};
  for (const k of Object.keys(CLIENT_FIELDS) as ClientField[]) { const m = v.marks?.[k]; if (m && n(m.x) && n(m.y) && n(m.h) && m.h > 0) marks[k] = { x: m.x, y: m.y, h: m.h }; }
  return {
    name: String(v.name ?? "").slice(0, 120), mode: v.mode, aspect: v.aspect, marks,
    lines: v.lines.filter((l: unknown) => Array.isArray(l) && l.length >= 4 && l.length % 2 === 0 && l.every(n)).slice(0, MAX_POINTS),
    texts: v.texts.filter((t: any) => t && n(t.x) && n(t.y) && n(t.h) && t.h > 0 && typeof t.t === "string").slice(0, MAX_TEXTS),
  };
}

export interface Box { x: number; y: number; w: number; h: number }
/** Where the drawing lies on a sheet: all of it for a frame, else in the corner where our block stands. */
export function placeOf(k: ClientKop, sheet: { w: number; h: number }, block: Box): Box {
  if (k.mode === "sheet") { const w = Math.min(sheet.w, sheet.h * k.aspect), h = w / k.aspect; return { x: (sheet.w - w) / 2, y: (sheet.h - h) / 2, w, h }; }
  const w = Math.min(block.w, block.h * k.aspect), h = w / k.aspect;
  return { x: block.x + block.w - w, y: block.y + block.h - h, w, h };
}

export function drawClientKop(p: Pen, k: ClientKop, at: Box, values: Partial<Record<ClientField, string>>, history: string[][] = []) {
  const X = (v: number) => at.x + (v / F) * at.w, Y = (v: number) => at.y + (v / F) * at.h;
  for (const l of k.lines) p.ents.push({ k: "line", l: "KOP", pts: Array.from({ length: l.length / 2 }, (_, i) => ({ x: X(l[2 * i]), y: Y(l[2 * i + 1]) })) });
  for (const t of k.texts) p.text(X(t.x), Y(t.y), t.t, { h: (t.h / F) * at.h, a: t.a, rot: t.rot });
  // Letter heights were chosen on A3; a larger frame takes them along.
  const grow = k.mode === "sheet" ? at.w / PAPERS.A3.w : 1;
  for (const [key, m] of Object.entries(k.marks) as Array<[ClientField, Mark]>) {
    const x = at.x + m.x * at.w, y = at.y + m.y * at.h, h = m.h * grow;
    if (key === "history") history.forEach((r, i) => p.text(x, y + i * h * 1.65, r.filter(Boolean).join("  "), { h }));
    else p.text(x, y, values[key] ?? "", { h });
  }
}
