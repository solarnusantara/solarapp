// Writing on a sheet takes the same gestures and words as drawing on the roof (draw/tools.ts): points are
// clicked, Enter ends, and words are typed once their place is known.
import type { ArrowItem } from "./own";
import type { Pt } from "./pen";

export type PointTool = "text" | "arrow" | "line" | "dim" | "table";

export function promptOf(tool: PointTool, n: number): string {
  if (tool === "text") return "Tempat catatan";
  if (tool === "arrow") return n ? "Titik belok berikutnya, Enter untuk menulis" : "Ujung panah";
  if (tool === "line") return n ? "Titik berikutnya, c untuk menutup, Enter selesai" : "Titik pertama";
  if (tool === "dim") return ["Titik pertama", "Titik kedua", "Tempat garis ukuran"][n] ?? "Tempat garis ukuran";
  return "Klik sudut kiri atas tabel";
}

/** A click closer than this to the point before it, in mm of paper, is the same point. */
const SAME = 1;
export const addPoint = (pts: Pt[], p: Pt): Pt[] => (pts.length && Math.hypot(p.x - pts.at(-1)!.x, p.y - pts.at(-1)!.y) < SAME ? pts : [...pts, p]);

/** A leader is clicked from what it points at to where its words stand; it is stored the other way round. */
export function arrowOf(pts: Pt[]): Pick<ArrowItem, "a" | "b" | "via"> | null {
  if (pts.length < 2) return null;
  const via = pts.slice(1, -1).reverse();
  return { a: pts.at(-1)!, b: pts[0], ...(via.length && { via }) };
}

/** "3x4" is three columns by four rows; nothing typed is three by three. */
export function tableRows(typed: string): string[][] | null {
  const m = /^\s*(\d{1,2})\s*[x×*]\s*(\d{1,2})\s*$/i.exec(typed.trim() || "3x3");
  const cols = Number(m?.[1]), rows = Number(m?.[2]);
  return cols >= 1 && cols <= 12 && rows >= 1 && rows <= 40 ? Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (r ? "" : `Kolom ${c + 1}`))) : null;
}
