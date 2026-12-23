// The nearest place beside the modules for a piece of equipment. A coarse map of the roof keeps it quick for tens of thousands of modules.
import { around, type TurnedBox } from "./turned";

const CELL = 500;
export function freeSpots(blocked: TurnedBox[], margin = 12000): (x: number, y: number, w?: number, h?: number) => { x: number; y: number } {
  const all = blocked.length ? around(blocked) : { x: 0, y: 0, w: 0, h: 0 }, x0 = all.x - margin, y0 = all.y - margin, nx = Math.ceil((all.w + 2 * margin) / CELL), ny = Math.ceil((all.h + 2 * margin) / CELL), used = new Uint8Array(nx * ny);
  const cell = (x: number, y: number): [number, number] => [Math.floor((x - x0) / CELL), Math.floor((y - y0) / CELL)];
  const mark = (b: TurnedBox) => { const r = around([b]), [a, c] = cell(r.x, r.y), [e, f] = cell(r.x + r.w - 1, r.y + r.h - 1); for (let j = Math.max(0, c); j <= Math.min(ny - 1, f); j++) used.fill(1, j * nx + Math.max(0, a), j * nx + Math.min(nx - 1, e) + 1); };
  blocked.forEach(mark);
  return (x, y, w = 1000, h = 700) => {
    const [cx, cy] = cell(x, y), rw = Math.ceil(w / 2 / CELL), rh = Math.ceil(h / 2 / CELL);
    const free = (i: number, j: number) => { if (i - rw < 0 || j - rh < 0 || i + rw >= nx || j + rh >= ny) return false; for (let b = j - rh; b <= j + rh; b++) for (let a = i - rw; a <= i + rw; a++) if (used[b * nx + a]) return false; return true; };
    for (let r = 0; r < nx + ny; r++) {
      let best: { i: number; j: number; d: number } | null = null;
      const look = (i: number, j: number) => { const d = (i - cx) ** 2 + (j - cy) ** 2; if ((!best || d < best.d) && free(i, j)) best = { i, j, d }; };
      for (let k = -r; k <= r; k++) { look(cx + k, cy - r); look(cx + k, cy + r); look(cx - r, cy + k); look(cx + r, cy + k); }
      if (best) { const { i, j } = best as { i: number; j: number }, at = { x: Math.round(x0 + (i + 0.5) * CELL), y: Math.round(y0 + (j + 0.5) * CELL) }; mark({ x: at.x - w / 2 - 500, y: at.y - h / 2 - 500, w: w + 1000, h: h + 1000 }); return at; }
    }
    return { x: Math.round(x), y: Math.round(y) };
  };
}
