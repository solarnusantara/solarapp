// Commands that change the shape or size of drawn objects: scale, align, break, chamfer, lengthen, join.
import { arcOf, curved } from "./arcs";
import { angleOf, dist, fillet, lerp, norm360, onCircle, paramOf, pathLength, round, slice, turn, type Move } from "./geom";
import { objectOf } from "./items";
import { newId, type Anchor, type Obj, type Pt, type Ref, type World } from "./model";
import { settled, transform, type Generate, type Result } from "./ops";

type Line = Extract<Obj, { t: "line" }>;

/** One object grown or shrunk from `base`. Letter heights and line widths on paper stay as they are. */
function scaled(o: Obj, base: Pt, k: number, keep: Set<string>): Obj {
  const to = (p: Pt): Pt => round({ x: base.x + (p.x - base.x) * k, y: base.y + (p.y - base.y) * k });
  const hung = (a: Anchor): Anchor => { const p = to(a); return a.ref && keep.has(a.ref.id) ? { ...p, ref: a.ref, i: a.i } : p; };
  switch (o.t) {
    case "line": return { ...o, pts: o.pts.map(to), ...(o.width && { width: o.width * k }) };
    case "circle": case "arc": return { ...o, c: to(o.c), r: o.r * k };
    case "text": case "table": return { ...o, at: to(o.at) };
    case "insert": return { ...o, at: to(o.at), scale: o.scale * k };
    case "leader": return { ...o, pts: o.pts.map(hung) };
    case "dim": return { ...o, a: hung(o.a), b: hung(o.b), c: o.c && hung(o.c), at: to(o.at), textAt: o.textAt && to(o.textAt) };
    case "hatch": return { ...o, pts: o.pts.map(to), of: o.of && keep.has(o.of.id) ? o.of : undefined };
    case "wipe": return { ...o, pts: o.pts.map(to) };
  }
}
/** Only drawn objects: the roof keeps its measured size. */
export function scaleRefs(w: World, refs: Ref[], base: Pt, k: number): Result {
  if (!(k > 0.001 && k < 1000)) return { why: "Faktor skalanya harus di antara 0,001 dan 1000." };
  const keep = new Set(refs.filter((r) => r.k === "o").map((r) => r.id));
  const objects = Object.fromEntries(refs.flatMap((r) => { const o = r.k === "o" ? w.drawObjects[r.id] : null; return o ? [[o.id, scaled(settled(o, w), base, k, keep)]] : []; }));
  return { objects, select: refs, note: `${Object.keys(objects).length.toLocaleString("id-ID")} objek diskalakan ${k.toLocaleString("id-ID", { maximumFractionDigits: 4 })} kali.` };
}

/** The move and turn that lays `p` onto `q`, the turn in degrees clockwise, and how much larger `q`'s pair is. */
export function alignment(p: [Pt, Pt], q: [Pt, Pt]): { move: Move; deg: number; k: number } | { why: string } {
  if (dist(p[0], p[1]) < 1 || dist(q[0], q[1]) < 1) return { why: "Dua titik satu pasangan tidak boleh sama." };
  const deg = angleOf(q[0], q[1]) - angleOf(p[0], p[1]), t = turn(p[0], deg);
  return { move: { ...t, e: t.e + q[0].x - p[0].x, f: t.f + q[0].y - p[0].y }, deg, k: dist(q[0], q[1]) / dist(p[0], p[1]) };
}

/** Moves and turns `p` onto `q`; with `fit`, also sizes so both pairs meet. */
export function alignRefs(w: World, refs: Ref[], p: [Pt, Pt], q: [Pt, Pt], fit: boolean, generate: Generate): Result {
  const a = alignment(p, q);
  if ("why" in a) return a;
  if (fit && refs.some((r) => r.k !== "o")) return { why: "Atap, penghalang, dan jalur jalan punya ukuran nyata. Samakan tanpa mengubah ukuran, atau pilih objek gambar saja." };
  const done = transform(w, refs, a.move, false, generate);
  if ("why" in done || !fit) return done;
  const after = { ...w, drawObjects: { ...w.drawObjects, ...done.objects } as World["drawObjects"] };
  const sized = scaleRefs(after, refs, q[0], a.k);
  return "why" in sized ? sized : { ...done, objects: { ...done.objects, ...sized.objects } };
}

const whole = (o: Obj | null): o is Line => o?.t === "line" && !curved(o.bulge);
const straightOnly = "Garis berbusur belum bisa diubah begini. Pecah dulu dengan X.";

/** Takes out what lies between two points of a line, circle or arc. */
export function breakAt(w: World, ref: Ref, a: Pt, b: Pt): Result {
  const o = objectOf(w, ref);
  if (o?.t === "circle") {
    const from = angleOf(o.c, a), sweep = norm360(angleOf(o.c, b) - from);
    return sweep > 0.1 ? { objects: { [o.id]: { ...o, t: "arc", a0: from, sweep } as Obj } } : { why: "Dua titiknya terlalu dekat." };
  }
  if (o?.t === "arc") {
    const at = (p: Pt) => { const d = norm360(angleOf(o.c, p) - o.a0); return d <= o.sweep ? d : d - o.sweep < 360 - d ? o.sweep : 0; };
    const [lo, hi] = [at(a), at(b)].sort((x, y) => x - y);
    const parts = [{ a0: o.a0, sweep: lo }, { a0: norm360(o.a0 + hi), sweep: o.sweep - hi }].filter((x) => x.sweep > 0.1);
    if (!parts.length || hi - lo < 0.01) return { why: parts.length ? "Dua titiknya terlalu dekat." : "Tidak ada yang tersisa. Pakai Hapus." };
    const objects: Record<string, Obj | null> = { [o.id]: null };
    parts.forEach((x, i) => { const id = i ? newId() : o.id; objects[id] = { ...o, ...x, id }; });
    return { objects };
  }
  if (o?.t !== "line") return { why: "Hanya garis, lingkaran, dan busur gambar yang bisa diputus." };
  if (!whole(o)) return { why: straightOnly };
  const closed = !!o.closed, total = pathLength(o.pts, closed), s = paramOf(o.pts, closed, a), e = paramOf(o.pts, closed, b);
  const parts = closed ? [slice(o.pts, true, e, s > e ? s : s + total)] : [slice(o.pts, false, 0, Math.min(s, e)), slice(o.pts, false, Math.max(s, e), total)];
  const kept = parts.map((p) => p.map(round)).filter((p) => pathLength(p) > 1);
  if (!kept.length) return { why: "Tidak ada yang tersisa. Pakai Hapus." };
  const objects: Record<string, Obj | null> = { [o.id]: null };
  kept.forEach((pts, i) => { const id = i ? newId() : o.id; objects[id] = { ...o, id, pts, closed: undefined, bulge: undefined }; });
  return { objects };
}

/** Cuts the corner of two lines straight, `d` from where they meet on each. */
export function chamfer(first: [Pt, Pt], pa: Pt, second: [Pt, Pt], pb: Pt, d: number): { a: [Pt, Pt]; b: [Pt, Pt]; cut: [Pt, Pt] | null } | null {
  const sharp = fillet(first, pa, second, pb, 0);
  if (!sharp) return null;
  // The corner is the point the two trimmed lines share.
  const tip = sharp.a.findIndex((p) => sharp.b.some((q) => dist(p, q) < 1));
  if (tip < 0) return null;
  const X = sharp.a[tip], other = sharp.b.findIndex((q) => dist(q, X) < 1);
  const back = (l: [Pt, Pt], i: number): [Pt, Pt] | null => {
    const far = l[1 - i], len = dist(X, far);
    if (d >= len) return null;
    const p = round(lerp(X, far, d / len));
    return i === 0 ? [p, far] : [far, p];
  };
  const a = back(sharp.a, tip), b = back(sharp.b, other);
  return a && b ? { a, b, cut: d > 0 ? [a[tip], b[other]] : null } : null;
}

/** Makes the end nearest the click longer by `add` mm, or the whole `total` mm long. */
export function lengthen(w: World, ref: Ref, at: Pt, o: { add?: number; total?: number }): Result {
  const x = objectOf(w, ref);
  if (x?.t === "arc") {
    const now = (x.r * x.sweep * Math.PI) / 180, want = o.total ?? now + o.add!, sweep = (want / x.r) * (180 / Math.PI);
    if (!(sweep > 0.1 && sweep <= 360)) return { why: "Panjang itu tidak muat di busur ini." };
    const start = dist(at, onCircle(x.c, x.r, x.a0)) < dist(at, onCircle(x.c, x.r, x.a0 + x.sweep));
    return { objects: { [x.id]: { ...x, sweep, a0: start ? norm360(x.a0 + x.sweep - sweep) : x.a0 } } };
  }
  if (x?.t !== "line" || x.closed) return { why: "Hanya garis terbuka dan busur yang bisa diubah panjangnya." };
  if (!whole(x)) return { why: straightOnly };
  const total = pathLength(x.pts), add = o.total !== undefined ? o.total - total : o.add!;
  if (!(total + add > 1)) return { why: "Panjangnya harus lebih dari nol." };
  const start = paramOf(x.pts, false, at) < total / 2, pts = start ? [...x.pts].reverse() : x.pts;
  let out: Pt[];
  if (add < 0) out = slice(pts, false, 0, total + add);
  else { const end = pts[pts.length - 1], prev = pts[pts.length - 2], len = dist(prev, end) || 1; out = [...pts.slice(0, -1), lerp(prev, end, 1 + add / len)]; }
  out = out.map(round);
  return { objects: { [x.id]: { ...x, pts: start ? out.reverse() : out } } };
}

export interface Bent { pts: Pt[]; bulge: number[] }
const turned = (p: Bent): Bent => ({ pts: [...p.pts].reverse(), bulge: [...p.bulge].reverse().map((b) => -b) });
/** An open line or arc as points and bulges. */
export function bent(o: Obj | null): Bent | null {
  if (o?.t === "line" && !o.closed) return { pts: o.pts, bulge: o.pts.slice(1).map((_, i) => o.bulge?.[i] ?? 0) };
  if (o?.t === "arc" && o.sweep < 360) return { pts: [onCircle(o.c, o.r, o.a0), onCircle(o.c, o.r, o.a0 + o.sweep)].map(round), bulge: [-Math.tan((o.sweep * Math.PI) / 720)] };
  return null;
}
/** Chains pieces whose ends meet. `used` tells which inputs went into each result. */
export function chainBent(list: Bent[], tol = 1): Array<Bent & { closed: boolean; used: number[] }> {
  const left = new Set(list.map((_, i) => i)), out: Array<Bent & { closed: boolean; used: number[] }> = [];
  const glue = (a: Bent, b: Bent): Bent => ({ pts: [...a.pts, ...b.pts.slice(1)], bulge: [...a.bulge, ...b.bulge] });
  while (left.size) {
    const first = left.values().next().value as number, used = [first];
    let path = list[first];
    left.delete(first);
    for (let grown = true; grown; ) {
      grown = false;
      for (const i of left) {
        const p = list[i], head = path.pts[0], tail = path.pts[path.pts.length - 1], start = p.pts[0], end = p.pts[p.pts.length - 1];
        if (dist(start, tail) <= tol) path = glue(path, p);
        else if (dist(end, tail) <= tol) path = glue(path, turned(p));
        else if (dist(end, head) <= tol) path = glue(p, path);
        else if (dist(start, head) <= tol) path = glue(turned(p), path);
        else continue;
        left.delete(i); used.push(i); grown = true;
      }
    }
    const closed = (path.pts.length > 3 || (path.pts.length === 3 && curved(path.bulge))) && dist(path.pts[0], path.pts[path.pts.length - 1]) <= tol;
    out.push({ pts: closed ? path.pts.slice(0, -1) : path.pts, bulge: path.bulge, closed, used });
  }
  return out;
}

/** The sides of a polyline as objects of their own: lines and arcs. */
export function pieces(o: Line): Obj[] {
  const { bulge, width, pts, closed, ...rest } = o;
  return pts.slice(0, closed ? pts.length : -1).map((a, i): Obj => {
    const b = pts[(i + 1) % pts.length], bend = bulge?.[i];
    if (!bend) return { ...rest, id: newId(), t: "line", pts: [a, b], ...(width && { width }) };
    const { c, r, a0, sweep } = arcOf(a, b, bend);
    return { ...rest, id: newId(), t: "arc", c: round(c), r, a0, sweep };
  });
}
