// What the drafter puts in the title block: company, logo, address, own fields, who checked and approved.
import type { SavedLayout } from "../../engine/layoutStore";
import { clientKopOf, type ClientKop } from "./clientKop";

/** `data` is a PNG the browser drew from the upload, so nothing of an SVG file is ever put in the page. */
export interface Logo { data: string; w: number; h: number; rings?: number[][] }
export interface Signer { name: string; date: string }
export interface Kop { company: string; address: string; logo: Logo | null; fields: Array<{ label: string; value: string }>; checked: Signer; approved: Signer; /** Their title block in place of ours. */ own: ClientKop | null }
export const MAX_FIELDS = 4, LOGO_MAX = 90_000;
export const NO_KOP: Kop = { company: "", address: "", logo: null, fields: [], checked: { name: "", date: "" }, approved: { name: "", date: "" }, own: null };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
export const isPicture = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v);

export function kopOf(layout: SavedLayout | null | undefined): Kop {
  const k = (layout as any)?.kop ?? {}, l = k.logo;
  const signer = (v: any): Signer => ({ name: str(v?.name, 60).trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(v?.date) ? v.date : "" });
  return {
    company: str(k.company, 80).trim(), address: str(k.address, 160).trim(),
    logo: l && isPicture(l.data, LOGO_MAX) && l.w > 0 && l.h > 0 ? { data: l.data, w: l.w, h: l.h, ...(Array.isArray(l.rings) && { rings: l.rings.filter((r: unknown) => Array.isArray(r) && r.length >= 6 && r.every((n) => Number.isFinite(n))) }) } : null,
    fields: (Array.isArray(k.fields) ? k.fields : []).map((f: any) => ({ label: str(f?.label, 30).trim(), value: str(f?.value, 60).trim() })).filter((f: { label: string; value: string }) => f.label || f.value).slice(0, MAX_FIELDS),
    checked: signer(k.checked), approved: signer(k.approved), own: clientKopOf(k.own),
  };
}

export const dateText = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

/** Outlines of the inked cells of a picture, 0 to 1 within it. `ink` has `w * h` cells. */
export function traceOutlines(ink: Uint8Array, w: number, h: number): number[][] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && ink[y * w + x] === 1;
  // Edges between an inked cell and a bare one, directed so the ink is on the right.
  const next = new Map<number, number[]>(), key = (x: number, y: number) => y * (w + 1) + x;
  const edge = (ax: number, ay: number, bx: number, by: number) => { const k = key(ax, ay), l = next.get(k); if (l) l.push(key(bx, by)); else next.set(k, [key(bx, by)]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) edge(x, y, x + 1, y);
    if (!on(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
    if (!on(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
    if (!on(x - 1, y)) edge(x, y + 1, x, y);
  }
  const rings: number[][] = [];
  for (const [start, list] of next) {
    while (list.length) {
      const pts: Array<[number, number]> = [];
      let at = start;
      do { pts.push([at % (w + 1), Math.floor(at / (w + 1))]); const l = next.get(at)!; at = l.pop()!; } while (at !== start && next.get(at)?.length);
      const ring = simplify(pts, 0.8);
      // Specks of a pixel or two are noise of the drawing.
      if (ring.length >= 3 && pts.length > 6) rings.push(ring.flatMap(([x, y]) => [Math.round((x / w) * 10000) / 10000, Math.round((y / h) * 10000) / 10000]));
    }
  }
  return rings;
}

/** Douglas-Peucker on a closed ring, so a pixel staircase becomes a slope. */
function simplify(pts: Array<[number, number]>, tol: number): Array<[number, number]> {
  if (pts.length < 5) return pts;
  let far = 0;
  pts.forEach((p, i) => { if (Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) > Math.hypot(pts[far][0] - pts[0][0], pts[far][1] - pts[0][1])) far = i; });
  const cut = (part: Array<[number, number]>): Array<[number, number]> => {
    const [a, b] = [part[0], part[part.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let best = 0, at = 0;
    for (let i = 1; i < part.length - 1; i++) { const d = Math.abs((part[i][0] - a[0]) * dy - (part[i][1] - a[1]) * dx) / len; if (d > best) { best = d; at = i; } }
    return best > tol ? [...cut(part.slice(0, at + 1)).slice(0, -1), ...cut(part.slice(at))] : [a, b];
  };
  return [...cut(pts.slice(0, far + 1)).slice(0, -1), ...cut([...pts.slice(far), pts[0]]).slice(0, -1)];
}
