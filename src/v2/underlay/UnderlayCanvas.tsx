// All underlays on one canvas behind the drawing, in their order. Lines are cut into tiles so that only the
// ones in view are stroked, and while the view moves over a large file the last picture is moved with it.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Overlay } from "../../pv/overlayModel";
import { placeOf, roundCurve, type Place } from "./find";
import type { Geom } from "./geom";

export const TINTS = ["#dfe6e1", "#8fc7d8", "#d8b98f", "#c3a6d8", "#a9d18e"];
export interface Item { o: Overlay; g?: Geom }

export interface Tile { l: number; x0: number; y0: number; x1: number; y1: number; path: Path2D }
const TILES = 24;
const built = new WeakMap<Geom, Tile[]>();

/** One path per layer and tile, built once per file. */
export function tilesOf(g: Geom): Tile[] {
  let tiles = built.get(g);
  if (tiles) return tiles;
  const size = Math.max(g.w, g.h) / TILES, by = new Map<string, Tile>();
  for (const path of g.paths) {
    const p = path.p;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; }
    // A line longer than a tile goes in its own set, so it does not stretch the tiles of the short ones.
    const key = x1 - x0 > size || y1 - y0 > size ? `${path.l}:long:${by.size}` : `${path.l}:${Math.floor(x0 / size)}:${Math.floor(y0 / size)}`;
    let t = by.get(key);
    if (!t) by.set(key, (t = { l: path.l, x0, y0, x1, y1, path: new Path2D() }));
    else { t.x0 = Math.min(t.x0, x0); t.y0 = Math.min(t.y0, y0); t.x1 = Math.max(t.x1, x1); t.y1 = Math.max(t.y1, y1); }
    if (path.round) {
      // Drawn as a true arc, so it stays round however far one zooms in.
      const c = roundCurve(path, [1, 0, 0, 1, 0, 0]), a = (c.a0 * Math.PI) / 180;
      t.path.moveTo(c.c.x + c.r * Math.cos(a), c.c.y + c.r * Math.sin(a));
      t.path.arc(c.c.x, c.c.y, c.r, a, a + (c.sweep * Math.PI) / 180);
    } else {
      t.path.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) t.path.lineTo(p[i], p[i + 1]);
    }
  }
  built.set(g, (tiles = [...by.values()]));
  return tiles;
}

const then = (a: Place, b: Place): Place => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const invert = ([a, b, c, d, e, f]: Place): Place => { const n = a * d - b * c; return [d / n, -b / n, -c / n, a / n, (c * f - d * e) / n, (b * e - a * f) / n]; };
/** The part of the canvas seen, in the coordinates of one file. */
export function seen(t: Place, w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const i = invert(t), xs: number[] = [], ys: number[] = [];
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { xs.push(i[0] * x + i[2] * y + i[4]); ys.push(i[1] * x + i[3] * y + i[5]); }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

const pictures = new Map<string, HTMLImageElement>();
function picture(src: string, ready: () => void): HTMLImageElement | null {
  let img = pictures.get(src);
  if (!img) { img = new Image(); pictures.set(src, img); img.src = src; }
  if (img.complete && img.naturalWidth) return img;
  img.addEventListener("load", ready, { once: true });
  return null;
}

/** `view` takes canvas millimetres to device pixels. */
function paint(c: CanvasRenderingContext2D, items: Item[], view: Place, dpr: number, ready: () => void) {
  const { width, height } = c.canvas;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, width, height);
  for (const { o, g } of items) {
    if (!o.visible) continue;
    c.globalAlpha = o.opacity;
    if (!g?.drawn) {
      const img = picture(o.dataUrl, ready);
      if (!img) continue;
      c.setTransform(...then(view, placeOf(o, { w: img.naturalWidth, h: img.naturalHeight })));
      c.drawImage(img, 0, 0);
      continue;
    }
    const t = then(view, placeOf(o, g)), k = Math.hypot(t[0], t[1]), box = seen(t, width, height), off = new Set(o.off), color = TINTS[(o.tint ?? 0) % TINTS.length];
    c.setTransform(...t);
    c.strokeStyle = color; c.lineWidth = dpr / k; c.lineJoin = "bevel";
    for (const tile of tilesOf(g)) if (!(tile.x1 < box.x0 || tile.x0 > box.x1 || tile.y1 < box.y0 || tile.y0 > box.y1) && !off.has(g.layers[tile.l])) c.stroke(tile.path);
    c.fillStyle = color;
    const turn = Math.atan2(t[1], t[0]);
    let size = 0;
    for (const s of g.texts) {
      // Capital height on screen; below three pixels it is only a smudge.
      const tall = s.h * k, reach = s.h * s.t.length;
      if (tall < 3 * dpr || off.has(g.layers[s.l]) || s.x + reach < box.x0 || s.x - reach > box.x1 || s.y + reach < box.y0 || s.y - reach > box.y1) continue;
      const a = turn + (s.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
      c.setTransform(cos, sin, -sin, cos, t[0] * s.x + t[2] * s.y + t[4], t[1] * s.x + t[3] * s.y + t[5]);
      const px = Math.round(tall / 0.7);
      if (px !== size) { size = px; c.font = `${px}px "DM Sans",Arial,sans-serif`; }
      c.textAlign = s.ax === 0.5 ? "center" : s.ax ? "right" : "left";
      c.fillText(s.t, 0, s.ay * tall);
    }
  }
  c.globalAlpha = 1;
}

/** Above this many points a redraw is put off until the view rests. */
const HEAVY = 30_000;

export function UnderlayCanvas({ items, originX, originY, scale, view, group }: {
  items: Item[]; originX: number; originY: number; scale: number;
  /** Changes whenever the canvas is panned or zoomed. */
  view: string;
  group: RefObject<SVGGElement>;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ buf: HTMLCanvasElement; at: Place; items: Item[] } | null>(null);
  const [size, setSize] = useState("");
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(() => setSize(`${el.clientWidth}x${el.clientHeight}`));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current, m = group.current?.getScreenCTM(), c = el?.getContext("2d");
    if (!el || !m || !c) return;
    const r = el.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h) return;
    const at: Place = [m.a * scale * dpr, m.b * scale * dpr, m.c * scale * dpr, m.d * scale * dpr, (m.a * originX + m.c * originY + m.e - r.left) * dpr, (m.b * originX + m.d * originY + m.f - r.top) * dpr];
    const full = () => {
      const buf = last.current?.buf ?? document.createElement("canvas");
      if (buf.width !== w || buf.height !== h) { buf.width = w; buf.height = h; }
      paint(buf.getContext("2d")!, items, at, dpr, () => setLoaded((n) => n + 1));
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.drawImage(buf, 0, 0);
      last.current = { buf, at, items };
      el.dataset.drawn = String(Number(el.dataset.drawn ?? 0) + 1);
    };
    const was = last.current, heavy = items.reduce((n, i) => n + (i.o.visible && i.g?.drawn ? i.g.paths.length : 0), 0) > HEAVY / 2;
    if (!heavy || !was || was.items !== items || el.width !== w || el.height !== h) { full(); return; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    c.setTransform(...then(at, invert(was.at))); c.drawImage(was.buf, 0, 0);
    const t = window.setTimeout(full, 200);
    return () => window.clearTimeout(t);
  }, [items, originX, originY, scale, view, size, loaded]);
  return <canvas ref={ref} className="s2-under-canvas" aria-hidden="true" />;
}
