// Free strips that divide a roof into blocks of modules, laid while the roof is filled. As few strips as the block size
// needs, blocks of even size, and each strip straight across the roof. Where something already stands on the roof, or
// a purlin runs underneath, the strips move to it as far as that costs no module.
import type { FieldSegment } from "../PVLayout";
import { corners, spin, type TurnedBox } from "./turned";

type P = { x: number; y: number };
/** Largest block and free strip between two blocks: X along a row, Y across the rows, mm in the plane of the roof. */
export interface Aisles { blockXMm: number; blockYMm: number; aisleXMm: number; aisleYMm: number }
export const AISLE_KEYS = ["blockXMm", "blockYMm", "aisleXMm", "aisleYMm"] as const;

export interface AislePreset extends Aisles { id: "rawat" | "akses"; label: string; note: string; sources: Array<{ title: string; by: string; url: string; says: string }> }
export const AISLE_PRESETS: AislePreset[] = [
  { id: "rawat", label: "Perawatan", blockXMm: 25000, blockYMm: 5000, aisleXMm: 600, aisleYMm: 600,
    note: "Lebar 5 m, dua modul tegak, adalah pilihan Sonus supaya tiap modul bisa dijangkau dari jalur. Belum ada sumber untuk angka itu.",
    sources: [
      { title: "Site Assessment and Layout Optimization for Rooftop Solar Energy Generation in Worldview-3 Imagery", by: "Awwad dkk., Remote Sensing 2023", url: "https://arxiv.org/abs/2212.03516", says: "jalur akses 0,6 m" },
      { title: "Rooftop Solar Walkway", by: "XMT Energy, 2024 (pabrikan)", url: "https://www.xmtopenergy.com/blog/solar-walkway-for-rooftop_bk_11", says: "jalur melintang tiap 20 sampai 30 m" },
    ] },
  { id: "akses", label: "Akses pemadam", blockXMm: 40000, blockYMm: 40000, aisleXMm: 1500, aisleYMm: 1500,
    note: "Aturan luar negeri. Belum ditemukan aturan Indonesia untuk jalur di atap.",
    sources: [
      { title: "Fire Code 2023, Clause 10.2", by: "Singapore Civil Defence Force, 2023", url: "https://www.scdf.gov.sg/fire-safety-services-listing/fire-code-2023/table-of-content/chapter-10-requirements-for-special-installations/clause-10.2-solar-photo-voltaic-pv-installation", says: "blok paling besar 60 × 40 m, lorong paling sempit 1,5 m" },
      { title: "Fire Safety Guideline for Building Applied Photovoltaic Systems on Flat Roofs", by: "ZAG, FRISSBE, 2024", url: "https://nbco.nbco.localgov.ie/sites/default/files/4567776/2025-03/2024%20Fire%20Safety%20Guideline%20for%20Building%20Applied%20photvoltaic%20Systems%20on%20Flat%20Roofs.pdf", says: "blok 40 × 40 m" },
    ] },
];
/** The maintenance size comes from a range, a path every 20 to 30 m, so any length in it is as good. */
export const stretchable = (a: Partial<Aisles>): boolean => {
  const long = Math.max(a.blockXMm ?? 0, a.blockYMm ?? 0), p = AISLE_PRESETS[0];
  return Math.min(a.blockXMm ?? 0, a.blockYMm ?? 0) === p.blockYMm && a.aisleXMm === p.aisleXMm && a.aisleYMm === p.aisleYMm && long >= 20000 && long <= 30000;
};
/** Somebody chose to have none; an absent value means nobody chose yet. */
export const NO_AISLES: Aisles = { blockXMm: 0, blockYMm: 0, aisleXMm: 0, aisleYMm: 0 };
const pick = (a: Aisles): Aisles => ({ blockXMm: a.blockXMm, blockYMm: a.blockYMm, aisleXMm: a.aisleXMm, aisleYMm: a.aisleYMm });
export const STANDARD: Aisles = pick(AISLE_PRESETS[0]);

export const aislesOf = (s: Partial<Aisles> | null | undefined): Aisles | null => (s && AISLE_KEYS.every((k) => typeof s[k] === "number" && s[k]! >= 0) ? pick(s as Aisles) : null);
export const hasAisles = (s: Partial<Aisles>): boolean => (!!s.blockXMm && !!s.aisleXMm) || (!!s.blockYMm && !!s.aisleYMm);
export const sameAisles = (a: Aisles, b: Aisles) => AISLE_KEYS.every((k) => a[k] === b[k]);
/** Whether the project or the company set a size of its own, which is then a limit. */
export const ownStandard = (settings: unknown, company?: Partial<Aisles> | null) => !!(aislesOf((settings as { aisles?: Partial<Aisles> } | null | undefined)?.aisles) ?? aislesOf(company));
/** What a new roof gets: the project's own standard, then the company's, then the one above. Tables on the ground already stand apart. */
export const standardOf = (settings: unknown, company?: Partial<Aisles> | null): Aisles => {
  const s = settings as { system?: string; aisles?: Partial<Aisles> } | null | undefined;
  return s?.system === "Ground-mounted" ? NO_AISLES : aislesOf(s?.aisles) ?? aislesOf(company) ?? STANDARD;
};

export interface Axis {
  lo: number; hi: number; /** Module size, and the joint between two modules. */ size: number; gap: number;
  /** Modules that stand together on one table, and the extra room after it. */ per: number; extra: number;
  /** Largest block and strip, 0 for none. */ block: number; aisle: number;
  /** The project's rule: no block longer than `max` without a path of `path`. */ max?: number; path?: number;
  /** Blocks of a multiple of this many modules, so that whole strings fit in them. Never at the cost of a strip more. */ step?: number;
  eps: number;
}
/** Modules lost when one stands from `a` to `b`. */
type Cost = (a: number, b: number) => number;

const plain = ({ lo, hi, size, gap, per, extra, max, path, eps }: Axis): number[] => {
  const out: number[] = [];
  let block = lo, last = -Infinity;
  for (let v = lo, n = 1; v <= hi - size + eps; v += size + gap + (n % per ? 0 : extra), n++) {
    if (max && v + size - block > max + eps) block = v = Math.max(v, last + path!);
    if (v > hi - size + eps) break;
    last = v + size;
    out.push(v);
  }
  return out;
};

/** Where modules start along one axis. `cost` moves the strips, `under` widens them onto a line below. */
export function starts(a: Axis, cost?: Cost, under: number[] = []): number[] {
  const { lo, hi, size, gap, per, extra, eps } = a, joint = gap + extra;
  // Tables that already stand further apart than the strip need no strip.
  if (!(a.block > 0) || !(a.aisle > joint)) return plain(a);
  const table = per * size + (per - 1) * gap, pitch = table + joint, longest = a.max ? Math.min(a.block, a.max) : a.block;
  const most = Math.max(1, Math.floor((longest - table + eps) / pitch) + 1);
  const lay = (rows: number, sizes: number[]): number[] => {
    const out: number[] = [];
    let at = lo, since = lo;
    sizes.forEach((n, b) => {
      for (let t = 0; t < n; t++, at += pitch) for (let r = 0; r < per && out.length < rows; r++) out.push(at + r * (size + gap));
      if (b + 1 === sizes.length) return;
      at += a.aisle - joint;
      const next = at + sizes[b + 1] * pitch - joint;
      if (!a.path || a.aisle >= a.path - eps) since = at;
      else if (next - since > a.max! + eps) since = at += a.path - a.aisle;
    });
    return out;
  };
  const fits = (s: number[]) => s[s.length - 1] + size <= hi + eps;
  for (let rows = Math.max(0, Math.floor((hi - lo - size + eps) / (size + gap)) + 1); rows > 0; rows--) {
    const tables = Math.ceil(rows / per), blocks = Math.ceil(tables / most), base = Math.floor(tables / blocks), more = tables % blocks;
    const even = Array.from({ length: blocks }, (_, b) => base + (b < more ? 1 : 0)), at = lay(rows, even);
    if (!fits(at)) continue;
    if (blocks === 1) return at;
    const whole = a.step ? wholeSteps(tables, blocks, most, a.step / gcd(a.step, per)) : null, stepped = whole && lay(rows, whole);
    if (stepped && fits(stepped)) return onLines(stepped, whole.map((n) => n * per), size, hi + eps, under);
    const simple = !a.path || a.aisle >= a.path - eps, sizes = cost && simple ? cheapest(tables, blocks, most, (t, b) => { const s = lo + t * pitch + b * (a.aisle - joint); return cost(s, s + table); }) : even;
    return onLines(sizes === even ? at : lay(rows, sizes), sizes.map((n) => n * per), size, hi + eps, under);
  }
  return [];
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** The same number of blocks, all but the last a multiple of `step` tables; null when that does not fit. */
export function wholeSteps(tables: number, blocks: number, most: number, step: number): number[] | null {
  const steps = Math.floor(tables / step), base = Math.floor(steps / blocks), more = steps % blocks;
  const out = Array.from({ length: blocks }, (_, b) => (base + (b < more ? 1 : 0)) * step);
  out[blocks - 1] += tables % step;
  return out.every((n) => n > 0 && n <= most) ? out : null;
}

/** Block sizes that lose the fewest modules; among those the most even. */
function cheapest(tables: number, blocks: number, most: number, cost: Cost): number[] {
  const mean = tables / blocks, least = Math.max(1, Math.ceil(mean / 2));
  let best = new Array<number>(tables + 1).fill(Infinity);
  best[0] = 0;
  const from: number[][] = [];
  for (let b = 0; b < blocks; b++) {
    const sum = [0], next = new Array<number>(tables + 1).fill(Infinity), took = new Array<number>(tables + 1).fill(0);
    for (let t = 0; t < tables; t++) sum.push(sum[t] + cost(t, b));
    for (let end = 1; end <= tables; end++) for (let n = least; n <= Math.min(most, end); n++) {
      const c = best[end - n] + sum[end] - sum[end - n] + 1e-4 * (n - mean) ** 2;
      if (c < next[end] - 1e-12) { next[end] = c; took[end] = n; }
    }
    best = next; from.push(took);
  }
  const out: number[] = [];
  for (let b = blocks - 1, end = tables; b >= 0; b--) { out.unshift(from[b][end]); end -= from[b][end]; }
  return out;
}

/** Room for a boot on either side of the line. */
const STEP_MM = 100;
/** Widens a strip until a purlin runs under it, out of the room left at the far side only. */
function onLines(at: number[], sizes: number[], size: number, hi: number, under: number[]): number[] {
  if (!under.length) return at;
  const lines = [...under].sort((a, b) => a - b), out = [...at];
  let room = hi - (at[at.length - 1] + size), first = 0;
  for (const n of sizes.slice(0, -1)) {
    first += n;
    const from = out[first - 1] + size, line = lines.find((v) => v >= from + STEP_MM);
    const by = line === undefined ? 0 : Math.max(0, line + STEP_MM - out[first]);
    if (by > 0 && by <= room) { room -= by; for (let i = first; i < out.length; i++) out[i] += by; }
  }
  return out;
}

/** Modules side by side in the largest block along one axis. */
function longestRun(at: number[], a: Axis): number {
  const strip = a.size + a.gap + a.extra + Math.max(1, (a.aisle - a.gap - a.extra) / 2);
  let most = 1, run = 1;
  for (let i = 1; i < at.length; i++) { run = at[i] - at[i - 1] < strip ? run + 1 : 1; most = Math.max(most, run); }
  return most;
}
/** Modules that cannot be in a string of their own block: what is left over in each block, added up. */
export function spill(seg: Parameters<typeof blockOf>[0], panels: TurnedBox[], string: number): number {
  const count = new Map<number, number>();
  for (const b of blockOf(seg, panels) ?? []) count.set(b, (count.get(b) ?? 0) + 1);
  return [...count.values()].reduce((n, c) => n + (c % string), 0);
}

export interface Box { x0: number; x1: number; y0: number; y1: number }
/** The upright box round points or a turned box, on a canvas turned back by `rot`. */
export function levelBox(points: P[], rot: number, more = 0): Box {
  const q = points.map((p) => spin(p, -rot)), xs = q.map((p) => p.x), ys = q.map((p) => p.y);
  return { x0: Math.min(...xs) - more, x1: Math.max(...xs) + more, y0: Math.min(...ys) - more, y1: Math.max(...ys) + more };
}
/** Every pair of layouts worth counting: the even one, and those with the strips moved to what stands on the roof. */
export function grids(x: Axis, y: Axis, inTheWay: Box[], under: { x: number[]; y: number[] }, /** Modules in one string. */ string = 0): Array<{ xs: number[]; ys: number[] }> {
  const xs = starts(x, undefined, under.x), ys = starts(y, undefined, under.y), out = [{ xs, ys }];
  if (string > 1) {
    const inX = string / gcd(string, longestRun(ys, y)), inY = string / gcd(string, longestRun(xs, x));
    if (inX > 1) out.push({ xs: starts({ ...x, step: inX }, undefined, under.x), ys });
    if (inY > 1) out.push({ xs, ys: starts({ ...y, step: inY }, undefined, under.y) });
  }
  const near = inTheWay.filter((b) => b.x1 > x.lo && b.x0 < x.hi && b.y1 > y.lo && b.y0 < y.hi);
  if (!near.length) return out;
  // A wide thing on the roof costs a module in every row or column it reaches.
  const cost = (from: "x0" | "y0", to: "x1" | "y1", a: "x0" | "y0", b: "x1" | "y1"): Cost => (s, e) => near.reduce((n, o) => n + (o[to] > s + 1 && o[from] < e - 1 ? o[b] - o[a] : 0), 0) / 1000;
  const mx = starts(x, cost("x0", "x1", "y0", "y1"), under.x), my = starts(y, cost("y0", "y1", "x0", "x1"), under.y);
  const same = (p: number[], q: number[]) => p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) < 1);
  if (!same(mx, xs)) out.push({ xs: mx, ys });
  if (!same(my, ys)) out.push({ xs, ys: my });
  if (!same(mx, xs) && !same(my, ys)) out.push({ xs: mx, ys: my });
  return out;
}

/** Which block each module of a segment is in, or null when the segment has no strips. Blocks count row by row, there and back. */
export function blockOf(seg: Partial<Pick<FieldSegment, "blockXMm" | "blockYMm" | "aisleXMm" | "aisleYMm">>, panels: TurnedBox[]): number[] | null {
  if (!hasAisles(seg) || !panels.length) return null;
  const rot = panels[0].rot ?? 0, boxes = panels.map((p) => levelBox(corners(p), rot));
  const strip = (from: "x0" | "y0", to: "x1" | "y1", least: number): number[] => {
    const cuts: number[] = [], order = [...boxes].sort((a, b) => a[from] - b[from]);
    let end = order[0][to];
    for (const b of order) { if (b[from] - end >= least) cuts.push(b[from] - 1); end = Math.max(end, b[to]); }
    return boxes.map((b) => cuts.filter((c) => c < b[from]).length);
  };
  // A slope makes a strip look narrower from above; nothing else leaves half of it free right through the field.
  const cols = seg.aisleXMm ? strip("x0", "x1", seg.aisleXMm / 2) : boxes.map(() => 0), rows = seg.aisleYMm ? strip("y0", "y1", seg.aisleYMm / 2) : boxes.map(() => 0);
  const wide = Math.max(...cols) + 1;
  return boxes.map((_, i) => rows[i] * wide + (rows[i] % 2 ? wide - 1 - cols[i] : cols[i]));
}
