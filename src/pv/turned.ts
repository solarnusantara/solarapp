import type { Pt } from "../v2/draft";

/** A box in canvas millimetres (y down), turned `rot` degrees clockwise around its own centre. */
export interface TurnedBox { x: number; y: number; w: number; h: number; rot?: number }

const RAD = Math.PI / 180;
/** Turns a point clockwise around the canvas origin. */
export function spin(p: Pt, deg: number): Pt {
  if (!deg) return p;
  const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}
const centre = (b: TurnedBox): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Corners in drawing order, starting with the one that is top left before turning. */
export function corners(b: TurnedBox): Pt[] {
  if (!b.rot) return [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
  const m = centre(b);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const d = spin({ x: (i * b.w) / 2, y: (j * b.h) / 2 }, b.rot!); return { x: m.x + d.x, y: m.y + d.y }; });
}
const n = (v: number) => Math.round(v * 100) / 100;
/** SVG path of the outline. */
export const outline = (b: TurnedBox): string => (b.rot ? `M${corners(b).map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}z` : `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}z`);

/** The upright box around all of them. */
export function around(boxes: TurnedBox[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) for (const p of corners(b)) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function covers(b: TurnedBox, at: Pt): boolean {
  const m = centre(b), d = b.rot ? spin({ x: at.x - m.x, y: at.y - m.y }, -b.rot) : { x: at.x - m.x, y: at.y - m.y };
  return Math.abs(d.x) <= b.w / 2 && Math.abs(d.y) <= b.h / 2;
}

/** Whether two boxes share more than `slack` millimetres in every direction. */
export function overlap(a: TurnedBox, b: TurnedBox, slack = 0): boolean {
  if (!a.rot && !b.rot) return a.x < b.x + b.w - slack && a.x + a.w > b.x + slack && a.y < b.y + b.h - slack && a.y + a.h > b.y + slack;
  const p = centre(a), q = centre(b), dx = q.x - p.x, dy = q.y - p.y;
  if (Math.hypot(dx, dy) >= (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2) return false;
  // Two rectangles are apart when they are apart along a side of either one.
  for (const deg of [a.rot ?? 0, (a.rot ?? 0) + 90, b.rot ?? 0, (b.rot ?? 0) + 90]) {
    const ux = Math.cos(deg * RAD), uy = Math.sin(deg * RAD);
    const reach = (r: TurnedBox) => { const c = Math.cos((deg - (r.rot ?? 0)) * RAD), s = Math.sin((deg - (r.rot ?? 0)) * RAD); return (Math.abs(r.w * c) + Math.abs(r.h * s)) / 2; };
    if (Math.abs(dx * ux + dy * uy) >= reach(a) + reach(b) - slack) return false;
  }
  return true;
}

/** The box as it lies when the canvas is turned back by its angle: rows are level again. */
export function levelled<T extends TurnedBox>(b: T): T {
  if (!b.rot) return b;
  const m = spin(centre(b), -b.rot);
  return { ...b, x: m.x - b.w / 2, y: m.y - b.h / 2, rot: undefined };
}
/** The other way: a level box placed on a canvas turned by `rot`. */
export function placed<T extends TurnedBox>(b: T, rot: number): T {
  if (!rot) return b;
  const m = spin(centre(b), rot);
  return { ...b, x: n(m.x - b.w / 2), y: n(m.y - b.h / 2), rot };
}

/** Same line, so between -90 (left out) and 90 degrees. */
export const asLine = (deg: number): number => { const d = ((deg % 180) + 180) % 180; return Number((d > 90 ? d - 180 : d).toFixed(6)); };
export const lineOf = (a: Pt, b: Pt): number => asLine(Math.atan2(b.y - a.y, b.x - a.x) / RAD);
/** The two compass directions rows face when turned by `rot`; `north` is how far the canvas is turned from north up. */
export const faces = (rot: number, north: number): [number, number] => { const a = (((rot - north) % 360) + 360) % 360; return [a, (a + 180) % 360]; };
/** Degrees between two compass directions, 0 to 180. */
export const apart = (a: number, b: number): number => { const d = (((a - b) % 360) + 360) % 360; return d > 180 ? 360 - d : d; };
