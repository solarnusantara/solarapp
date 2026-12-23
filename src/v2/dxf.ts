// Reads the line work of an ASCII DXF so a roof plan from CAD can lie under the drawing at its true size.
export interface DxfPath { layer: string; pts: Array<[number, number]> }
export interface DxfDrawing {
  paths: DxfPath[];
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
/** Kinds that carry no roof geometry. */
const IGNORED = new Set(["TEXT", "MTEXT", "ATTRIB", "ATTDEF", "DIMENSION", "LEADER", "MULTILEADER", "VIEWPORT", "POINT", "SEQEND", "VERTEX", "IMAGE", "HATCH"]);
const MAX_DEPTH = 8, MAX_POINTS = 2_000_000;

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

export function parseDxf(text: string): DxfDrawing {
  if (text.startsWith("AutoCAD Binary DXF")) throw new Error("DXF ini berformat biner. Simpan ulang dari CAD sebagai DXF ASCII.");
  const lines = text.split(/\r\n|\r|\n/), pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1].trim()]);

  let units = 0, section = "", block = "";
  const entities: Pair[][] = [], blocks = new Map<string, { base: [number, number]; items: Pair[][] }>(), hidden = new Set<string>();
  let current: Pair[] | null = null;
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i];
    if (code === 9 && value === "$INSUNITS") units = Number(pairs[i + 1]?.[1]) || 0;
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
        blocks.set(block, { base: [Number(get(10)) || 0, Number(get(20)) || 0], items: [] });
      } else if (value !== "ENDBLK") blocks.get(block)?.items.push((current = [pairs[i]]));
    } else if (section === "ENTITIES") entities.push((current = [pairs[i]]));
  }

  const paths: DxfPath[] = [], skipped: Record<string, number> = {};
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, total = 0;
  const walk = (items: Pair[][], m: M, depth: number, parent: string) => {
    for (let i = 0; i < items.length; i++) {
      const e = items[i], kind = e[0][1], num = (c: number, or = 0) => { const v = Number(e.find((p) => p[0] === c)?.[1]); return Number.isFinite(v) ? v : or; };
      const own = e.find((p) => p[0] === 8)?.[1] ?? "0", layer = own === "0" && parent ? parent : own;
      // The extrusion direction points down on mirrored objects: their x runs the other way.
      const flip = num(230, 1) < 0 ? -1 : 1, at: M = flip < 0 && kind !== "LINE" ? times(m, [-1, 0, 0, 1, 0, 0]) : m;
      let pts: Array<[number, number]> = [];
      if (kind === "POLYLINE") {
        const v: Array<{ x: number; y: number; bulge: number }> = [];
        while (items[i + 1]?.[0][1] === "VERTEX") {
          const g = items[++i], n = (c: number) => Number(g.find((p) => p[0] === c)?.[1]) || 0;
          v.push({ x: n(10), y: n(20), bulge: n(42) });
        }
        pts = joined(v, (num(70) & 1) === 1);
      } else if (IGNORED.has(kind)) continue;
      else if (kind === "LINE") pts = [[num(10), num(20)], [num(11), num(21)]];
      else if (kind === "LWPOLYLINE") {
        const v: Array<{ x: number; y: number; bulge: number }> = [];
        for (const [c, s] of e) { if (c === 10) v.push({ x: Number(s), y: 0, bulge: 0 }); else if (v.length && c === 20) v[v.length - 1].y = Number(s); else if (v.length && c === 42) v[v.length - 1].bulge = Number(s); }
        pts = joined(v, (num(70) & 1) === 1);
      } else if (kind === "CIRCLE") pts = arc(num(10), num(20), num(40), 0, 2 * Math.PI);
      else if (kind === "ARC") {
        const a = (num(50) * Math.PI) / 180, b = (num(51) * Math.PI) / 180;
        pts = arc(num(10), num(20), num(40), a, (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI);
      } else if (kind === "INSERT") {
        const b = blocks.get(e.find((p) => p[0] === 2)?.[1] ?? "");
        if (!b || depth >= MAX_DEPTH || num(67) === 1 || hidden.has(layer)) continue;
        const r = (num(50) * Math.PI) / 180, sx = num(41, 1), sy = num(42, 1), cols = Math.max(1, num(70, 1)), rows = Math.max(1, num(71, 1));
        for (let c = 0; c < cols; c++) for (let q = 0; q < rows; q++) {
          const place = times([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), num(10), num(20)], [sx, 0, 0, sy, c * num(44) - b.base[0] * sx, q * num(45) - b.base[1] * sy]);
          walk(b.items, times(at, place), depth + 1, layer);
        }
        continue;
      } else { skipped[kind] = (skipped[kind] ?? 0) + 1; continue; }
      if (num(67) === 1 || hidden.has(layer) || pts.length < 2) continue;
      const real = pts.map(([x, y]): [number, number] => [at[0] * x + at[2] * y + at[4], at[1] * x + at[3] * y + at[5]]);
      if (!real.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) continue;
      if ((total += real.length) > MAX_POINTS) throw new Error("Gambar DXF ini terlalu rinci. Simpan hanya layer atapnya, lalu coba lagi.");
      for (const [x, y] of real) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      paths.push({ layer, pts: real });
    }
  };
  walk(entities, [1, 0, 0, 1, 0, 0], 0, "");
  if (!paths.length || !(x1 - x0 > 0 && y1 - y0 > 0)) throw new Error("Tidak ada garis yang bisa dibaca di DXF ini.");
  return { paths, mmPerUnit: UNIT_MM[units] ?? null, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, skipped };
}
