// Finds places on a picture that look like one marked box, by normalised cross-correlation.
import type { Overlay } from "../pv/overlayModel";
import { overlayBox } from "./draft";

export interface Grey { data: Float32Array; w: number; h: number }
export interface Hit { x: number; y: number; w: number; h: number; /** 1 is identical, 0 is unrelated. */ score: number }
/** More than this is a pattern, not a set of obstacles. */
const MOST = 300;
interface Box { x: number; y: number; w: number; h: number }

export function greyOf(rgba: Uint8ClampedArray, w: number, h: number): Grey {
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2];
  return { data, w, h };
}
const quarter = (g: Grey): Grey => {
  const data = new Float32Array(g.data.length);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) data[x * g.h + (g.h - 1 - y)] = g.data[y * g.w + x];
  return { data, w: g.h, h: g.w };
};
function cut(g: Grey, b: Box): Grey {
  const data = new Float32Array(b.w * b.h);
  for (let y = 0; y < b.h; y++) data.set(g.data.subarray((b.y + y) * g.w + b.x, (b.y + y) * g.w + b.x + b.w), y * b.w);
  return { data, w: b.w, h: b.h };
}

function scan(g: Grey, t: Grey, least: number, out: Hit[]) {
  const n = t.w * t.h;
  let mean = 0;
  for (const v of t.data) mean += v / n;
  const flat = t.data.map((v) => v - mean);
  let power = 0;
  for (const v of flat) power += v * v;
  // Running sums give the brightness and contrast under every position at once.
  const W = g.w + 1, sum = new Float64Array(W * (g.h + 1)), sq = new Float64Array(W * (g.h + 1));
  for (let y = 0; y < g.h; y++) for (let x = 0, a = 0, b = 0; x < g.w; x++) {
    const v = g.data[y * g.w + x], i = (y + 1) * W + x + 1;
    a += v; b += v * v;
    sum[i] = sum[i - W] + a; sq[i] = sq[i - W] + b;
  }
  const area = (s: Float64Array, x: number, y: number) => s[(y + t.h) * W + x + t.w] - s[y * W + x + t.w] - s[(y + t.h) * W + x] + s[y * W + x];
  for (let y = 0; y + t.h <= g.h; y++) for (let x = 0; x + t.w <= g.w; x++) {
    const m = area(sum, x, y), spread = area(sq, x, y) - (m * m) / n;
    // Much flatter than the example: bare roof, whatever its pattern.
    if (spread < power * 0.1 || spread > power * 10) continue;
    let dot = 0;
    for (let j = 0, k = 0; j < t.h; j++) { const row = (y + j) * g.w + x; for (let i = 0; i < t.w; i++, k++) dot += g.data[row + i] * flat[k]; }
    const score = dot / Math.sqrt(spread * power);
    if (score >= least) out.push({ x, y, w: t.w, h: t.h, score });
  }
}

/** Boxes that look like `box`, also a quarter turn round, best first. The example itself is left out. */
export function findSimilar(g: Grey, box: Box, least = 0.5): Hit[] {
  // Some of the surroundings are part of the look: an edge says more than the inside of a hatch.
  const pad = Math.max(2, Math.round(Math.min(box.w, box.h) * 0.25));
  const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
  const t = cut(g, { x, y, w: Math.min(g.w, box.x + box.w + pad) - x, h: Math.min(g.h, box.y + box.h + pad) - y });
  let mean = 0, power = 0;
  for (const v of t.data) mean += v / t.data.length;
  for (const v of t.data) power += (v - mean) ** 2;
  if (power / t.data.length < 4) return [];
  const all: Hit[] = [], round: Hit[] = [];
  scan(g, t, least, all);
  if (Math.abs(box.w - box.h) > 0.15 * Math.max(box.w, box.h)) scan(g, quarter(t), least, round);
  const at = (h: Hit, w: number, d: number): Hit => ({ x: h.x + (h.w - w) / 2, y: h.y + (h.h - d) / 2, w, h: d, score: h.score });
  const list = [...all.map((h) => at(h, box.w, box.h)), ...round.map((h) => at(h, box.h, box.w))].sort((a, b) => b.score - a.score);
  // Keep the best of each cluster. Boxes are filed by square, so only neighbours are compared.
  const kept: Hit[] = [], near = Math.min(box.w, box.h) * 0.2, side = Math.max(box.w, box.h), files = new Map<number, Hit[]>(), wide = Math.ceil(g.w / side) + 3;
  const square = (v: number) => Math.floor(v / side) + 1;
  for (const h of [{ ...box, score: 1 }, ...list]) {
    const cx = square(h.x), cy = square(h.y);
    let free = true;
    for (let j = -1; j <= 1 && free; j++) for (let i = -1; i <= 1 && free; i++) free = !files.get((cy + j) * wide + cx + i)?.some((k) => h.x < k.x + k.w - near && h.x + h.w > k.x + near && h.y < k.y + k.h - near && h.y + h.h > k.y + near);
    if (!free) continue;
    const id = cy * wide + cx, file = files.get(id);
    if (file) file.push(h); else files.set(id, [h]);
    if (kept.push(h) > MOST) break;
  }
  return kept.slice(1);
}

/** Searches the draft picture for boxes that look like `box`. Everything is in canvas millimetres. */
export async function searchDraft(o: Overlay, box: Box): Promise<Hit[]> {
  const img = new Image();
  img.src = o.dataUrl;
  await img.decode().catch(() => { throw new Error("Draft tidak terbaca. Muat ulang halaman, lalu coba lagi."); });
  const area = overlayBox(o), k = Math.min(img.naturalWidth / o.w, 14 / Math.max(box.w, box.h), 1000 / Math.max(area.w, area.h));
  if (Math.min(box.w, box.h) * k < 4) throw new Error("Penghalang ini terlalu kecil untuk dicari di draft.");
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true })!;
  c.width = Math.ceil(area.w * k); c.height = Math.ceil(area.h * k);
  g.imageSmoothingQuality = "high";
  g.translate(c.width / 2, c.height / 2);
  g.rotate(((o.rot ?? 0) * Math.PI) / 180);
  g.drawImage(img, (-o.w * k) / 2, (-o.h * k) / 2, o.w * k, o.h * k);
  const px = { x: Math.round((box.x - area.x) * k), y: Math.round((box.y - area.y) * k), w: Math.round(box.w * k), h: Math.round(box.h * k) };
  if (px.x < 0 || px.y < 0 || px.x + px.w > c.width || px.y + px.h > c.height) throw new Error("Penghalang ini berada di luar draft.");
  const found = findSimilar(greyOf(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), px);
  return found.map((h) => {
    const w = h.w === px.w && h.h === px.h ? box.w : box.h, d = w === box.w ? box.h : box.w;
    return { x: Math.round(area.x + (h.x + h.w / 2) / k - w / 2), y: Math.round(area.y + (h.y + h.h / 2) / k - d / 2), w, h: d, score: h.score };
  });
}
