// Reads the line work of an ASCII DXF so a roof plan from CAD can lie under the drawing at its true size.
import { paragraph, singleLine, splinePoints, type DxfText } from "./dxfText";

export interface DxfPath { layer: string; pts: Array<[number, number]>; /** Centre and radius, when the line is a true circle or arc. */ round?: [number, number, number] }
export interface DxfDrawing {
  paths: DxfPath[];
  texts: DxfText[];
  /** Files this one refers to that did not come with it. */
  absent: string[];
  /** Millimetres per drawing unit; null when the file does not say. */
  mmPerUnit: number | null;
  box: { x: number; y: number; w: number; h: number };
  /** Entity types that were not drawn, with their count. */
  skipped: Record<string, number>;
}
type Pair = [number, string];
type M = [number, number, number, number, number, number];

/** $INSUNITS codes that a building drawing uses. */
const UNIT_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 10: 914.4, 14: 100 };
/** Kinds that show nothing on the drawing itself. */
const IGNORED = new Set(["VIEWPORT", "SEQEND", "VERTEX"]);
/** Not drawn here, so they are named. Inside a block an ATTDEF only shows when constant: elsewhere it is the template of the text beside each insert. */
const UNDRAWN = new Set(["ATTDEF", "POINT", "WIPEOUT"]);
const H_ALIGN = [0, 0.5, 1, 0.5, 0.5, 0], DEG = Math.PI / 180;
const MAX_DEPTH = 8, MAX_POINTS = 2_000_000, MAX_TEXTS = 50_000;

const times = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const arc = (cx: number, cy: number, r: number, from: number, sweep: number): Array<[number, number]> => {
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + (sweep * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
};
/** Joins corners; a bulge is the tangent of a quarter of the arc angle to the next corner. */
function joined(v: Array<{ x: number; y: number; bulge: number }>, closed: boolean): Array<[number, number]> {
  const out: Array<[number, number]> = v.length ? [[v[0].x, v[0].y]] : [];
  for (let i = 0; i < v.length - (closed ? 0 : 1); i++) {
    const a = v[i], b = v[(i + 1) % v.length], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (a.bulge && d) {
      const sweep = 4 * Math.atan(a.bulge), h = (1 - a.bulge ** 2) / (4 * a.bulge);
      const cx = (a.x + b.x) / 2 - (b.y - a.y) * h, cy = (a.y + b.y) / 2 + (b.x - a.x) * h;
      out.push(...arc(cx, cy, Math.hypot(a.x - cx, a.y - cy), Math.atan2(a.y - cy, a.x - cx), sweep).slice(1));
    } else out.push([b.x, b.y]);
  }
  return out;
}

type Def = { base: [number, number]; items: Pair[][]; xref: boolean; path: string; /** Units of the file it came from, over those of this one. */ scale?: number };

/** A file name without its folders and ending: how a reference and the file that answers it are matched. */
export const stemOf = (path: string): string => path.replace(/^.*[\\/]/, "").replace(/\.(dwg|dxf)$/i, "").toLowerCase();
const fileOf = (d: Def, name: string) => d.path.replace(/^.*[\\/]/, "") || name;

/** The entities, block definitions and switched off layers of one file. */
function sections(text: string) {
  const lines = text.split(/\r\n|\r|\n/), pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1].trim()]);

  let units = 0, section = "", block = "";
  const base: [number, number] = [0, 0];
  const entities: Pair[][] = [], blocks = new Map<string, Def>(), hidden = new Set<string>();
  let current: Pair[] | null = null;
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i];
    if (code === 9 && value === "$INSUNITS") units = Number(pairs[i + 1]?.[1]) || 0;
    if (code === 9 && value === "$INSBASE") for (let j = i + 1; j < pairs.length && (pairs[j][0] === 10 || pairs[j][0] === 20 || pairs[j][0] === 30); j++) { if (pairs[j][0] !== 30) base[pairs[j][0] === 10 ? 0 : 1] = Number(pairs[j][1]) || 0; }
    if (code !== 0) {
      if (section === "?" && code === 2) section = value;
      else current?.push(pairs[i]);
      continue;
    }
    current = null;
    if (value === "SECTION") { section = "?"; continue; }
    if (value === "ENDSEC") { section = ""; continue; }
    if (section === "TABLES" && value === "LAYER") {
      // A frozen layer, or one with a negative colour (switched off), is not shown in CAD either.
      const rec: Pair[] = [];
      for (let j = i + 1; j < pairs.length && pairs[j][0] !== 0; j++) rec.push(pairs[j]);
      const get = (c: number) => rec.find((p) => p[0] === c)?.[1];
      if ((Number(get(70)) & 1) === 1 || Number(get(62)) < 0) hidden.add(get(2) ?? "");
    } else if (section === "BLOCKS") {
      if (value === "BLOCK") {
        const rec: Pair[] = [];
        for (let j = i + 1; j < pairs.length && pairs[j][0] !== 0; j++) rec.push(pairs[j]);
        const get = (c: number) => rec.find((p) => p[0] === c)?.[1];
        block = get(2) ?? "";
        blocks.set(block, { base: [Number(get(10)) || 0, Number(get(20)) || 0], items: [], xref: (Number(get(70)) & 12) !== 0, path: get(1) ?? "" });
      } else if (value !== "ENDBLK") blocks.get(block)?.items.push((current = [pairs[i]]));
    } else if (section === "ENTITIES") entities.push((current = [pairs[i]]));
  }

  return { units, base, entities, blocks, hidden };
}

/**
 * Puts the files a drawing refers to where it refers to them. Their layers and blocks are named after the
 * reference, as CAD does, so nothing of theirs is taken for something of the host.
 */
function resolve(host: ReturnType<typeof sections>, refs: Map<string, string>) {
  const read = new Map<string, ReturnType<typeof sections>>(), queue = [...host.blocks.keys()];
  for (let n = 0; n < queue.length; n++) {
    const name = queue[n], def = host.blocks.get(name)!;
    // A file that refers back to itself would go on for ever.
    if (!def.xref || def.items.length || name.split("|").length > MAX_DEPTH) continue;
    const key = stemOf(def.path || name), text = refs.get(key);
    if (text === undefined) continue;
    const file = read.get(key) ?? sections(text);
    read.set(key, file);
    const within = (items: Pair[][]) => items.map((e) => e.map(([c, v]): Pair => [c, c === 8 && v !== "0" ? `${name}|${v}` : c === 2 && (e[0][1] === "INSERT" || e[0][1] === "DIMENSION") && file.blocks.has(v) ? `${name}|${v}` : v]));
    for (const [n2, d] of file.blocks) { host.blocks.set(`${name}|${n2}`, { ...d, items: within(d.items) }); queue.push(`${name}|${n2}`); }
    for (const l of file.hidden) host.hidden.add(`${name}|${l}`);
    const from = UNIT_MM[file.units], to = UNIT_MM[host.units];
    host.blocks.set(name, { ...def, xref: false, items: within(file.entities), base: file.base, ...(from && to && from !== to && { scale: from / to }) });
  }
}

export function parseDxf(text: string, refs?: Map<string, string>): DxfDrawing {
  const file = sections(text);
  if (refs?.size) resolve(file, refs);
  const { units, entities, blocks, hidden } = file;

  const paths: DxfPath[] = [], texts: DxfText[] = [], absent = new Set<string>(), skipped: Record<string, number> = {};
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, total = 0;
  const walk = (items: Pair[][], m: M, depth: number, parent: string) => {
    for (let i = 0; i < items.length; i++) {
      const e = items[i], kind = e[0][1], num = (c: number, or = 0) => { const v = Number(e.find((p) => p[0] === c)?.[1]); return Number.isFinite(v) ? v : or; };
      const own = e.find((p) => p[0] === 8)?.[1] ?? "0", layer = own === "0" && parent ? parent : own;
      // The extrusion direction points down on mirrored objects: their x runs the other way.
      const flip = num(230, 1) < 0 ? -1 : 1, at: M = flip < 0 && kind !== "LINE" ? times(m, [-1, 0, 0, 1, 0, 0]) : m;
      let pts: Array<[number, number]> = [];
      let round: [number, number, number] | null = null;
      const extra: Array<typeof pts> = [];
      if (kind === "POLYLINE") {
        const v: Array<{ x: number; y: number; bulge: number }> = [];
        while (items[i + 1]?.[0][1] === "VERTEX") {
          const g = items[++i], n = (c: number) => Number(g.find((p) => p[0] === c)?.[1]) || 0;
          v.push({ x: n(10), y: n(20), bulge: n(42) });
        }
        pts = joined(v, (num(70) & 1) === 1);
      } else if (IGNORED.has(kind) || (UNDRAWN.has(kind) && (num(67) === 1 || hidden.has(layer) || (kind === "ATTDEF" && depth > 0 && !(num(70) & 2))))) continue;
      else if (kind === "LINE") pts = [[num(10), num(20)], [num(11), num(21)]];
      else if (kind === "LWPOLYLINE") {
        const v: Array<{ x: number; y: number; bulge: number }> = [];
        for (const [c, s] of e) { if (c === 10) v.push({ x: Number(s), y: 0, bulge: 0 }); else if (v.length && c === 20) v[v.length - 1].y = Number(s); else if (v.length && c === 42) v[v.length - 1].bulge = Number(s); }
        pts = joined(v, (num(70) & 1) === 1);
      } else if (kind === "CIRCLE") { round = [num(10), num(20), num(40)]; pts = arc(num(10), num(20), num(40), 0, 2 * Math.PI); }
      else if (kind === "ARC") {
        round = [num(10), num(20), num(40)];
        const a = (num(50) * Math.PI) / 180, b = (num(51) * Math.PI) / 180;
        pts = arc(num(10), num(20), num(40), a, (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI);
      } else if (kind === "INSERT") {
        const b = blocks.get(e.find((p) => p[0] === 2)?.[1] ?? "");
        if (num(67) === 1 || hidden.has(layer)) continue;
        const name = e.find((p) => p[0] === 2)?.[1] ?? "?";
        if (!b || (b.xref && !b.items.length)) { absent.add(b ? fileOf(b, name) : name); continue; }
        if (depth >= MAX_DEPTH) continue;
        const r = (num(50) * Math.PI) / 180, sx = num(41, 1) * (b.scale ?? 1), sy = num(42, 1) * (b.scale ?? 1), cols = Math.max(1, num(70, 1)), rows = Math.max(1, num(71, 1));
        for (let c = 0; c < cols; c++) for (let q = 0; q < rows; q++) {
          const place = times([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), num(10), num(20)], [sx, 0, 0, sy, c * num(44) - b.base[0] * sx, q * num(45) - b.base[1] * sy]);
          walk(b.items, times(at, place), depth + 1, layer);
        }
        continue;
      } else if (kind === "TEXT" || kind === "ATTRIB" || kind === "MTEXT") {
        const many = kind === "MTEXT", h = num(40);
        if (num(67) === 1 || hidden.has(layer) || !h || (kind === "ATTRIB" && num(70) & 1)) continue;
        const across = num(72), up = num(kind === "ATTRIB" ? 74 : 73), moved = !many && (across || up) && e.some((p) => p[0] === 11), attach = num(71, 1) - 1;
        const [x, y] = moved ? [num(11), num(21)] : [num(10), num(20)], turn = many && e.some((p) => p[0] === 11) ? Math.atan2(num(21), num(11)) : num(50) * DEG;
        const lines = many ? paragraph(e.filter((p) => p[0] === 3).map((p) => p[1]).join("") + (e.find((p) => p[0] === 1)?.[1] ?? "")) : [singleLine(e.find((p) => p[0] === 1)?.[1] ?? "")];
        const ax = many ? (attach % 3) / 2 : H_ALIGN[across] ?? 0, step = h * 1.66 * num(44, 1), tall = h + (lines.length - 1) * step, top = many ? [0, tall / 2, tall][Math.floor(attach / 3)] ?? 0 : 0;
        const k = Math.sqrt(Math.abs(at[0] * at[3] - at[1] * at[2])), dx = Math.cos(turn), dy = Math.sin(turn), way = Math.atan2(at[1] * dx + at[3] * dy, at[0] * dx + at[2] * dy) / DEG;
        lines.forEach((t, j) => {
          if (!t) return;
          // Down from the anchor, square to the direction of writing.
          const d = many ? top - h - j * step : 0, px = x - dy * d, py = y + dx * d, X = at[0] * px + at[2] * py + at[4], Y = at[1] * px + at[3] * py + at[5];
          if (![X, Y, h * k, way].every(Number.isFinite) || texts.length >= MAX_TEXTS) return;
          texts.push({ layer, x: X, y: Y, h: h * k, rot: way, ax, ay: many ? 0 : [0, 0, 0.5, 1][up] ?? 0, t });
        });
        continue;
      } else if (kind === "DIMENSION") {
        // The CAD program keeps a drawn copy of every dimension in a block of its own.
        const b = blocks.get(e.find((p) => p[0] === 2)?.[1] ?? "");
        if (!b) skipped[kind] = (skipped[kind] ?? 0) + 1; else if (depth < MAX_DEPTH && num(67) !== 1 && !hidden.has(layer)) walk(b.items, m, depth + 1, layer);
        continue;
      } else if (kind === "LEADER") {
        for (const [c, s] of e) { if (c === 10) pts.push([Number(s), 0]); else if (c === 20 && pts.length) pts[pts.length - 1][1] = Number(s); }
      } else if (kind === "ELLIPSE") {
        const a = num(41), b = num(42, 2 * Math.PI), sweep = b - a || 2 * Math.PI, mx = num(11), my = num(21), q = num(40, 1), n = Math.max(12, Math.ceil(Math.abs(sweep) / (Math.PI / 36)));
        pts = Array.from({ length: n + 1 }, (_, j) => { const t = a + (sweep * j) / n; return [num(10) + mx * Math.cos(t) - my * q * Math.sin(t), num(20) + my * Math.cos(t) + mx * q * Math.sin(t)]; });
      } else if (kind === "SPLINE") {
        const all = (c: number) => e.filter((p) => p[0] === c).map((p) => Number(p[1])), y = all(20), fy = all(21), ctrl = all(10).map((x, j): [number, number] => [x, y[j] ?? 0]);
        pts = ctrl.length ? splinePoints(num(71, 3), all(40), ctrl, all(41)) : all(11).map((x, j): [number, number] => [x, fy[j] ?? 0]);
        if (pts.length < 2) skipped[kind] = (skipped[kind] ?? 0) + 1;
      } else if (kind === "SOLID" || kind === "TRACE" || kind === "3DFACE") {
        const c = [10, 11, kind === "3DFACE" ? 12 : 13, kind === "3DFACE" ? 13 : 12].filter((g) => e.some((p) => p[0] === g)).map((g): [number, number] => [num(g), num(g + 10)]);
        pts = [...c, c[0]];
      } else if (kind === "HATCH") {
        // Its edge says where the filled area is; the pattern itself would only hide the lines under it.
        let ring: Array<{ x: number; y: number; bulge: number }> = [], poly = false, on = false;
        const rings: Array<typeof ring> = [], done = () => { if (ring.length > 2) rings.push(ring); ring = []; };
        for (const [c, s] of e) {
          if (c === 92) { done(); poly = (Number(s) & 2) === 2; on = true; } else if (c === 97 || c === 75) { done(); on = false; }
          else if (on && poly && c === 10) ring.push({ x: Number(s), y: 0, bulge: 0 }); else if (on && poly && c === 20 && ring.length) ring[ring.length - 1].y = Number(s); else if (on && poly && c === 42 && ring.length) ring[ring.length - 1].bulge = Number(s);
        }
        done();
        if (!rings.length) { skipped[kind] = (skipped[kind] ?? 0) + 1; continue; }
        pts = joined(rings[0], true); rings.slice(1).forEach((q) => extra.push(joined(q, true)));
      } else { skipped[kind] = (skipped[kind] ?? 0) + 1; continue; }
      if (num(67) === 1 || hidden.has(layer) || pts.length < 2) continue;
      for (const one of [pts, ...extra]) {
        const real = one.map(([x, y]): [number, number] => [at[0] * x + at[2] * y + at[4], at[1] * x + at[3] * y + at[5]]);
        if (!real.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) continue;
        if ((total += real.length) > MAX_POINTS) throw new Error("Gambar DXF ini terlalu rinci. Simpan hanya layer atapnya, lalu coba lagi.");
        for (const [x, y] of real) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
        // Stretched by its block unevenly it is an ellipse and no longer has one radius.
        const k = Math.hypot(at[0], at[1]), even = round && Math.abs(Math.hypot(at[2], at[3]) - k) < 1e-6 * k && Math.abs(at[0] * at[2] + at[1] * at[3]) < 1e-6 * k * k;
        paths.push({ layer, pts: real, ...(even && { round: [at[0] * round![0] + at[2] * round![1] + at[4], at[1] * round![0] + at[3] * round![1] + at[5], round![2] * k] as [number, number, number] }) });
      }
    }
  };
  walk(entities, [1, 0, 0, 1, 0, 0], 0, "");
  if (!paths.length || !(x1 - x0 > 0 && y1 - y0 > 0)) throw new Error("Tidak ada garis yang bisa dibaca di DXF ini.");
  return { paths, texts, absent: [...absent], mmPerUnit: UNIT_MM[units] ?? null, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, skipped };
}
