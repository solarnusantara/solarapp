// The commands of the drawing tools as a state machine: points, picks and typed words go in, changes come
// out. Nothing here touches the screen, so every command can be tested as it is used.
import { along as alongDir } from "../draft";
import { apply, arcBy3, dist, edges, extendPath, fillet, joinPaths, mirrorOver, offsetPath, along as pointAlong, pathLength, round, shift, signedArea, trimArc, trimPath, turn, angleOf, norm360, type Curve, type Move } from "./geom";
import { allRefs, anchorAt, blockOf, curvesOf, curvesOfObj, dimGeom, insertMove, objectOf, ringOf, stateOf } from "./items";
import { layerOf, newId, refKey, type Anchor, type DimMode, type Obj, type Pattern, type Pt, type Ref, type World } from "./model";
import { erase, moveObj, settled, stretch, transform, type Change, type Generate, type Result } from "./ops";
import { curved, flatten, headingAt, sides, tangentBulge } from "./arcs";
import { alignRefs, bent, breakAt, chainBent, chamfer, lengthen, pieces, scaleRefs } from "./edit";
import { fence, lasso } from "./select";

export type Cmd = "line" | "pline" | "rect" | "circle" | "arc" | "text" | "leader" | "dim" | "hatch" | "insert" | "move" | "copy" | "rotate" | "mirror" | "array" | "offset" | "trim" | "extend" | "fillet" | "join" | "explode" | "match" | "stretch" | "block" | "erase" | "area" | "zoom" | "scale" | "align" | "break" | "chamfer" | "lengthen" | "wipeout" | "table" | "schedule" | "lasso" | "fence";
export interface Ctx { world: World; generate: Generate; layer: string; /** Millimetres of one screen pixel. */ px: number; symbol: string; pattern: Pattern; spacing: number; textH: number; dimMode: DimMode | "linear"; textStyle?: string; dimStyle?: string }
export interface State {
  cmd: Cmd; phase: string; sel: Ref[]; pts: Anchor[];
  /** Typed radius, distance or turn that stays for the rest of the command. */ n?: number;
  mode?: DimMode | "linear"; text?: string; from?: Ref; at?: Pt; box?: [Pt, Pt]; count?: number; sweep?: number;
  /** A paste: placed once, and the copy is what stays chosen. */ once?: boolean;
  /** Arcs of the sides of a polyline being drawn, and its width in mm. */ bulge?: number[]; wide?: number;
}
export type Ev =
  | { type: "point"; at: Anchor }
  | { type: "pick"; ref: Ref; at: Pt; add?: boolean }
  | { type: "box"; refs: Ref[]; from: Pt; to: Pt }
  | { type: "text"; s: string; toward?: Pt }
  | { type: "enter" };
export interface Out { state: State | null; change?: Change; error?: string }

const MODIFY: Cmd[] = ["move", "copy", "rotate", "mirror", "array", "join", "explode", "stretch", "block", "erase", "scale", "align"];
/** Commands that only reach drawn objects, not the roof. */
const DRAWN: Cmd[] = ["join", "explode", "block", "match", "scale"];
const value = (s: string) => Number(s.replace(",", "."));
const NUM = "-?\\d+(?:[.,]\\d+)?";
const oneNum = (s: string): number | null => (new RegExp(`^\\s*${NUM}\\s*$`).test(s) ? value(s) : null);

/**
 * A typed point in metres, up is north: "12.5,3" or "12,5;3" from the origin, "@5,0" and "8<45" from the last
 * point. A comma separates only when a point, a semicolon or @ shows it cannot be a decimal comma.
 */
export function typedPoint(text: string, last: Pt | null): Pt | null {
  let s = text.replace(/\s+/g, "");
  const rel = s.startsWith("@"), abs = s.startsWith("#");
  if (rel || abs) s = s.slice(1);
  const polar = new RegExp(`^(\\d+(?:[.,]\\d+)?)<(${NUM})$`).exec(s);
  if (polar) {
    const base = abs || !last ? { x: 0, y: 0 } : last, r = value(polar[1]) * 1000, a = (value(polar[2]) * Math.PI) / 180;
    return r > 0 && (abs || last) ? { x: Math.round(base.x + r * Math.cos(a)), y: Math.round(base.y - r * Math.sin(a)) + 0 } : null;
  }
  // "2,3" after a first point can be a length of 2.3 m; as a first point it can only be a point.
  const parts = s.includes(";") ? s.split(";") : rel || abs || !last || s.includes(".") || s.includes(",-") ? s.split(",") : [];
  if (parts.length !== 2 || parts.some((p) => !new RegExp(`^${NUM}$`).test(p))) return null;
  if (rel && !last) return null;
  const base = rel ? last! : { x: 0, y: 0 };
  return { x: Math.round(base.x + value(parts[0]) * 1000), y: Math.round(base.y - value(parts[1]) * 1000) + 0 };
}

export function start(cmd: Cmd, sel: Ref[], c: Ctx): Out {
  const usable = sel.filter((r) => stateOf(c.world, r).shown && !stateOf(c.world, r).locked && (!DRAWN.includes(cmd) || r.k === "o"));
  const s: State = { cmd, phase: "first", sel: usable, pts: [] };
  if (cmd === "dim") s.mode = c.dimMode;
  if (cmd === "hatch" && usable.some((r) => ringOf(c.world, r))) return hatchThem(s, usable, c);
  // Stretch needs the box it was chosen with.
  if (MODIFY.includes(cmd)) {
    s.phase = "select";
    if (usable.length && cmd !== "stretch") return advance(s, c);
  }
  if (cmd === "wipeout" && usable.some((r) => ringOf(c.world, r))) return wipeThem(s, usable, c);
  if (["trim", "extend", "area", "match", "fillet", "chamfer", "break", "hatch"].includes(cmd)) s.phase = "object";
  if (cmd === "lengthen") s.phase = "amount";
  if (cmd === "table") s.phase = "size";
  if (cmd === "schedule" && !Object.values(c.world.drawObjects).some((o) => o.t === "insert" && o.attrs && Object.keys(o.attrs).length)) return { state: null, error: "Belum ada simbol berisian. Pilih sebuah simbol, lalu tambahkan isian di panel Terpilih." };
  if (cmd === "offset") s.phase = "distance";
  return { state: s };
}

/** What the next click or key is for. */
export type Wants = "point" | "object" | "select" | "string" | "number";
export function wants(s: State): Wants {
  if (s.phase === "select") return "select";
  if (s.phase === "object" || s.phase === "side-object") return "object";
  if (s.phase === "string") return "string";
  if (["distance", "params", "keep", "factor", "amount", "size"].includes(s.phase)) return "number";
  return "point";
}

const M = (mm: number) => (mm / 1000).toLocaleString("id-ID", { maximumFractionDigits: 3 });
export function prompt(s: State): string {
  const n = s.pts.length;
  if (s.phase === "select") return s.cmd === "stretch" ? `Seret kotak dari kanan ke kiri melewati sudut yang mau digeser${s.sel.length ? `, ${s.sel.length} terpilih, Enter untuk lanjut` : ""}` : `Pilih objek${s.sel.length ? `: ${s.sel.length} terpilih, Enter untuk lanjut` : ", klik atau seret kotak"}`;
  switch (s.cmd) {
    case "scale": return s.phase === "factor" ? "Ketik faktor (2 = dua kali), atau r untuk acuan panjang" : s.phase === "ref" ? (n > 1 ? "Titik kedua panjang acuan" : "Titik pertama panjang acuan") : s.phase === "new" ? "Panjang yang benar dalam meter, atau klik" : "Titik tetap";
    case "align": return s.phase === "keep" ? "Ubah ukuran supaya kedua pasang titik bertemu? ketik y, atau Enter untuk tidak" : ["Titik asal pertama", "Tujuannya", "Titik asal kedua, atau Enter untuk geser saja", "Tujuannya"][n];
    case "break": return s.phase === "object" ? "Klik garis di titik putus pertama" : s.phase === "cut1" ? "Titik putus pertama" : "Titik putus kedua (f untuk mengulang titik pertama)";
    case "chamfer": return `${s.from ? "Klik garis kedua" : "Klik garis pertama"} pada sisi yang dipertahankan. Potongan ${M(s.n ?? 0)} m, ubah dengan d 0,5`;
    case "lengthen": return s.phase === "amount" ? "Ketik tambahan panjang (+0,5 atau -0,5 m), atau t 5 untuk panjang total" : "Klik dekat ujung yang diubah, Esc selesai";
    case "wipeout": return n ? "Titik berikutnya, Enter selesai" : "Titik pertama daerah yang ditutup";
    case "table": return s.phase === "size" ? "Kolom x baris, misalnya 3x4, lalu Enter" : "Klik sudut kiri atas tabel";
    case "schedule": return "Klik sudut kiri atas tabel daftar simbol";
    case "lasso": return n ? "Titik berikutnya, Enter untuk memilih yang ada di dalam" : "Klik titik-titik mengelilingi yang dipilih";
    case "fence": return n ? "Titik berikutnya, Enter untuk memilih yang dilewati garis" : "Klik titik-titik garis yang melintasi objek";
    case "line": return n ? "Titik berikutnya, c untuk menutup, Enter selesai" : "Titik pertama (klik, atau ketik 12.5,3)";
    case "pline": return n ? `${s.text === "arc" ? "Ujung busur, l kembali lurus" : "Titik berikutnya (@5,0, 8<45, panjang), a busur"}, w 0,1 lebar, c menutup, Enter selesai` : "Titik pertama (w 0,1 untuk garis lebar)";
    case "rect": return n ? "Sudut seberang, atau ketik 12x6" : "Sudut pertama";
    case "zoom": return n ? "Sudut seberang" : "Sudut pertama bagian yang diperbesar";
    case "circle": return n ? "Jari-jari (m), atau d 1,2 untuk diameter" : "Pusat lingkaran";
    case "arc": return s.text === "p" ? ["Pusat busur", "Titik awal", "Titik akhir, searah jarum jam"][n] : ["Titik awal (ketik p untuk mulai dari pusat)", "Titik yang dilewati", "Titik akhir"][n];
    case "text": return s.phase === "string" ? "Tulis catatan" : "Tempat catatan";
    case "leader": return s.phase === "string" ? "Tulis keterangan" : n ? "Titik belok berikutnya, Enter untuk menulis" : "Ujung panah";
    case "dim":
      if (s.mode === "radius") return s.phase === "first" ? "Klik lingkaran atau busur" : "Tempat angkanya";
      if (s.mode === "angle") return ["Titik sudut", "Titik di sisi pertama", "Titik di sisi kedua", "Tempat busur ukuran"][n];
      return ["Titik pertama (h datar, v tegak, s sejajar, r jari-jari, sudut)", "Titik kedua", "Tempat garis ukuran"][n];
    case "hatch": return "Klik bentuk tertutup yang diarsir, Esc selesai";
    case "insert": return "Klik tempat simbol, r 90 untuk memutar, Esc selesai";
    case "move": case "copy": return n ? `Titik tujuan, atau ketik @x,y atau panjang${s.cmd === "copy" && !s.once ? ", Enter selesai" : ""}` : "Titik dasar";
    case "rotate": return s.phase === "ref" ? (n ? "Titik kedua garis acuan" : "Titik pertama garis acuan") : s.phase === "new" ? "Sudut baru: ketik derajat atau klik arahnya" : n ? "Sudut putar dalam derajat (berlawanan jarum jam), klik, atau r untuk acuan" : "Pusat putaran";
    case "mirror": return s.phase === "keep" ? "Hapus aslinya? ketik y untuk hapus, Enter untuk simpan keduanya" : n ? "Titik kedua garis cermin" : "Titik pertama garis cermin";
    case "array": return s.phase === "centre" ? "Pusat susunan melingkar" : s.phase === "side-object" ? "Klik garis jalur" : "Ketik kolom x baris @ jarak, misalnya 4x3@2 atau 4x3@2;3. Melingkar: p 6. Sepanjang garis: j 8";
    case "offset": return s.phase === "distance" ? "Jarak offset (m)" : s.phase === "object" ? "Klik garis atau tepi yang disalin, Esc selesai" : "Klik sisi tempat salinannya";
    case "trim": return "Klik bagian yang mau dipotong, Esc selesai";
    case "extend": return "Klik dekat ujung yang mau dipanjangkan, Esc selesai";
    case "fillet": return `${s.from ? "Klik garis kedua" : "Klik garis pertama"} pada sisi yang dipertahankan. Jari-jari ${M(s.n ?? 0)} m, ubah dengan r 0,5`;
    case "match": return s.from ? "Klik objek yang disamakan, Esc selesai" : "Klik objek contoh";
    case "area": return "Klik objek untuk melihat luas dan panjangnya";
    case "stretch": return n ? "Titik tujuan, atau ketik @x,y" : "Titik dasar";
    case "block": return s.phase === "string" ? "Nama blok (nama yang sama mengganti isinya di semua tempat)" : "Titik dasar blok";
    case "join": case "explode": case "erase": return "Enter untuk lanjut";
  }
}

const add = (c: Ctx, o: Record<string, unknown>): Obj => ({ id: newId(), layer: c.layer, ...o }) as Obj;
const put = (...objs: Obj[]): Change => ({ objects: Object.fromEntries(objs.map((o) => [o.id, o])) });
/** Nothing is drawn on a locked or hidden layer. */
function blocked(c: Ctx): string | null {
  const l = layerOf(c.world, c.layer);
  return l.locked ? `Lapisan ${l.name} terkunci. Buka kuncinya atau pilih lapisan lain.` : !l.visible ? `Lapisan ${l.name} disembunyikan. Tampilkan atau pilih lapisan lain.` : null;
}
const draws: Cmd[] = ["line", "pline", "rect", "circle", "arc", "text", "leader", "dim", "hatch", "insert", "wipeout", "table", "schedule"];
/** On top of everything drawn so far. */
const top = (w: World) => Math.max(0, ...Object.values(w.drawObjects).map((o) => o.z ?? 0));
function wipeThem(s: State, refs: Ref[], c: Ctx): Out {
  const why = blocked(c);
  if (why) return { state: s, error: why };
  const made = refs.flatMap((r) => { const ring = ringOf(c.world, r); return ring ? [add(c, { t: "wipe", pts: ring, z: top(c.world) })] : []; });
  return { state: null, change: put(...made) };
}

const finish = (s: State, r: Result, next: State | null = null): Out => ("why" in r ? { state: s, error: r.why } : { state: next, change: r });
const last = (s: State) => s.pts[s.pts.length - 1];
const delta = (a: Pt, b: Pt) => shift(b.x - a.x, b.y - a.y);

/** After the selection is made. */
function advance(s: State, c: Ctx): Out {
  if (!s.sel.length) return { state: s, error: "Belum ada objek yang dipilih." };
  if (s.cmd === "erase") return { state: null, change: erase(c.world, s.sel, c.generate) };
  if (s.cmd === "join") return joinThem(s, c);
  if (s.cmd === "explode") return explodeThem(s, c);
  return { state: { ...s, phase: s.cmd === "array" ? "params" : "base" } };
}

function hatchThem(s: State, refs: Ref[], c: Ctx): Out {
  const why = blocked(c);
  if (why) return { state: s, error: why };
  const made: Obj[] = [];
  for (const r of refs) {
    const ring = ringOf(c.world, r);
    if (!ring) continue;
    const size = Math.hypot(Math.max(...ring.map((p) => p.x)) - Math.min(...ring.map((p) => p.x)), Math.max(...ring.map((p) => p.y)) - Math.min(...ring.map((p) => p.y)));
    if (c.pattern !== "penuh" && size / c.spacing > 2000) return { state: s, error: "Jarak arsiran terlalu rapat untuk bentuk sebesar ini. Besarkan jaraknya." };
    made.push(add(c, { t: "hatch", pts: ring, of: r, pattern: c.pattern, spacing: c.spacing }));
  }
  return { state: s.sel.length ? null : s, change: put(...made) };
}

function joinThem(s: State, c: Ctx): Out {
  const list = s.sel.flatMap((r) => { const o = objectOf(c.world, r), path = bent(o); return o && path ? [{ o, path }] : []; });
  const done = chainBent(list.map((x) => x.path)).filter((j) => j.used.length > 1 || (j.closed && list[j.used[0]].o.t === "line"));
  if (!done.length) return { state: null, error: "Tidak ada garis yang ujungnya bertemu." };
  const objects: Record<string, Obj | null> = {}, select: Ref[] = [], areas: number[] = [];
  for (const j of done) {
    for (const i of j.used) objects[list[i].o.id] = null;
    const { id, layer, line, weight, z } = list[j.used[0]].o;
    objects[id] = { id, layer, line, weight, z, t: "line", pts: j.pts, closed: j.closed || undefined, bulge: curved(j.bulge) ? j.bulge : undefined };
    if (j.closed) areas.push(Math.abs(signedArea(flatten(j.pts, true, j.bulge))));
    select.push({ k: "o", id });
  }
  return { state: null, change: { objects, select, note: areas.length ? `Jadi bentuk tertutup, luas ${(areas.reduce((n, a) => n + a, 0) / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 })} m².` : "Garis disambung." } };
}

function explodeThem(s: State, c: Ctx): Out {
  const objects: Record<string, Obj | null> = {};
  for (const r of s.sel) {
    const o = objectOf(c.world, r);
    if (o?.t === "line" && (o.pts.length > 2 || o.closed || curved(o.bulge))) {
      objects[o.id] = null;
      for (const x of pieces(o)) objects[x.id] = x;
    } else if (o?.t === "insert") {
      const b = blockOf(c.world, o.block);
      if (!b) continue;
      objects[o.id] = null;
      const m = insertMove(o);
      // Symbols keep their size, so a scaled one is scaled point by point.
      for (const x of b.objects) {
        const id = newId(), n = moveObj(x, m);
        objects[id] = { ...(n.t === "circle" || n.t === "arc" ? { ...n, r: n.r * o.scale } : n), id, layer: o.layer };
      }
    }
  }
  return Object.keys(objects).length ? { state: null, change: { objects, select: [] } } : { state: null, error: "Tidak ada yang bisa dipecah." };
}

/** Copies at a pitch, round a centre, or along a line. */
function arrayMoves(c: Ctx, s: State): Move[] {
  const n = s.count!;
  if (s.text === "p") return Array.from({ length: n - 1 }, (_, i) => turn(s.at!, (s.sweep! * (i + 1)) / (Math.abs(s.sweep!) >= 360 ? n : n - 1)));
  const path = objectOf(c.world, s.from!);
  if (path?.t !== "line") return [];
  const pts = s.sel.flatMap((r) => curvesOf(c.world, r)).flatMap((k) => (k.k === "s" ? [k.a, k.b] : [{ x: k.c.x - k.r, y: k.c.y - k.r }, { x: k.c.x + k.r, y: k.c.y + k.r }]));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const total = pathLength(path.pts, path.closed);
  return Array.from({ length: n }, (_, i) => delta(mid, round(pointAlong(path.pts, !!path.closed, (total * i) / (path.closed ? n : Math.max(1, n - 1))))));
}
const MAX_COPIES = 500;

function typedArray(s: State, text: string, c: Ctx): Out {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  const rect = /^(\d+) ?[x*×] ?(\d+) ?@ ?(-?\d+(?:[.,]\d+)?)(?: ?[; ] ?(-?\d+(?:[.,]\d+)?))?$/.exec(t);
  if (rect) {
    const cols = Number(rect[1]), rows = Number(rect[2]), dx = value(rect[3]) * 1000, dy = rect[4] === undefined ? dx : value(rect[4]) * 1000;
    if (cols < 1 || rows < 1 || cols * rows < 2 || cols * rows > MAX_COPIES || (cols > 1 && !dx) || (rows > 1 && !dy)) return { state: s, error: `Isi 2 sampai ${MAX_COPIES} buah, dengan jarak bukan nol.` };
    const moves: Move[] = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (i || j) moves.push(shift(i * dx, -j * dy));
    return finish(s, transform(c.world, s.sel, moves, true, c.generate));
  }
  const other = /^([pj]) ?(\d+)(?: (-?\d+(?:[.,]\d+)?))?$/.exec(t);
  if (other) {
    const count = Number(other[2]);
    if (count < 2 || count > MAX_COPIES) return { state: s, error: `Jumlahnya 2 sampai ${MAX_COPIES}.` };
    // A typed turn is counter-clockwise, as in CAD.
    return { state: { ...s, text: other[1], count, sweep: -(other[3] ? value(other[3]) : 360), phase: other[1] === "p" ? "centre" : "side-object" } };
  }
  return { state: s, error: "Tulis seperti 4x3@2, p 6, atau j 8." };
}

function offsetOf(c: Ctx, from: Ref, d: number, side: Pt): Obj | string {
  const o = objectOf(c.world, from);
  if (o?.t === "circle" || o?.t === "arc") {
    const r = o.r + (dist(o.c, side) > o.r ? d : -d);
    return r > 0 ? { ...o, id: newId(), layer: c.layer, r } : "Jaraknya lebih besar dari jari-jarinya.";
  }
  if (o?.t === "line" && curved(o.bulge)) return "Garis berbusur belum bisa di-offset. Pecah dulu dengan X.";
  const v = o?.t === "line" ? { pts: o.pts, closed: !!o.closed } : from.k === "o" ? null : { pts: curvesOf(c.world, from).map((k) => (k as { a: Pt }).a), closed: true };
  if (!v) return "Objek ini tidak bisa di-offset.";
  const pts = offsetPath(v.pts, v.closed, d, side);
  return pts ? add(c, { t: "line", pts, closed: v.closed || undefined }) : "Bentuknya terlalu kecil untuk jarak itu.";
}

/** Curves of everything else that can cut or stop a line. */
function cutters(c: Ctx, not: string): Curve[] {
  return allRefs(c.world).filter((r) => !(r.k === "o" && (r.id === not || ["dim", "leader", "hatch"].includes(c.world.drawObjects[r.id].t)))).flatMap((r) => curvesOf(c.world, r));
}
function trimOrExtend(s: State, ref: Ref, at: Pt, c: Ctx): Out {
  const o = objectOf(c.world, ref), extend = s.cmd === "extend";
  if (!o || !(o.t === "line" || (!extend && (o.t === "circle" || o.t === "arc")))) return { state: s, error: extend ? "Hanya garis gambar yang bisa dipanjangkan." : "Hanya garis, lingkaran, dan busur gambar yang bisa dipotong." };
  if (o.t === "line" && curved(o.bulge)) return { state: s, error: "Garis berbusur belum bisa dipotong. Pecah dulu dengan X." };
  const others = cutters(c, o.id);
  if (extend && o.t === "line") {
    const pts = o.closed ? null : extendPath(o.pts, others, at);
    return pts ? { state: s, change: put({ ...o, pts }) } : { state: s, error: "Tidak ada batas di depan ujung itu." };
  }
  const pieces: Array<Record<string, unknown>> | null = o.t === "line" ? trimPath(o.pts, !!o.closed, others, at)?.map((p) => ({ t: "line", pts: p.pts, closed: undefined })) ?? null
    : trimArc(curvesOfObj(o, c.world)[0] as Extract<Curve, { k: "c" }>, others, at)?.map((p) => ({ t: "arc", c: (o as { c: Pt }).c, r: (o as { r: number }).r, ...p })) ?? null;
  if (!pieces) return { state: s, error: "Tidak ada garis yang memotongnya di situ." };
  const objects: Record<string, Obj | null> = { [o.id]: null };
  pieces.forEach((p, i) => { const id = i ? newId() : o.id; objects[id] = { ...o, ...p, id } as Obj; });
  return { state: s, change: { objects } };
}

function filletPick(s: State, ref: Ref, at: Pt, c: Ctx): Out {
  const o = objectOf(c.world, ref);
  const word = s.cmd === "chamfer" ? "Chamfer" : "Fillet";
  if (o?.t !== "line" || curved(o.bulge)) return { state: s, error: `${word} hanya untuk garis gambar lurus.` };
  if (!s.from) return { state: { ...s, from: ref, at } };
  const first = objectOf(c.world, s.from) as Extract<Obj, { t: "line" }> | null;
  if (!first || first.id === o.id) return { state: s, error: "Pilih garis lain." };
  // Of a polyline, the segment that was clicked, and only an end one can move.
  const end = (l: Extract<Obj, { t: "line" }>, p: Pt): [Pt, Pt, number] | null => {
    const list = edges(l.pts, l.closed), i = list.reduce((b, e, k) => (distTo(e.a, e.b, p) < distTo(list[b].a, list[b].b, p) ? k : b), 0);
    return l.pts.length === 2 || (!l.closed && (i === 0 || i === list.length - 1)) ? [list[i].a, list[i].b, i] : null;
  };
  const A = end(first, s.at!), B = end(o, at);
  if (!A || !B) return { state: s, error: `Hanya ruas ujung dari garis terbuka yang bisa di-${word.toLowerCase()}. Pecah dulu dengan X.` };
  const made = s.cmd === "chamfer" ? chamfer([A[0], A[1]], s.at!, [B[0], B[1]], at, s.n ?? 0) : fillet([A[0], A[1]], s.at!, [B[0], B[1]], at, s.n ?? 0);
  if (!made) return { state: s, error: s.cmd === "chamfer" ? "Kedua garis sejajar, atau potongannya terlalu panjang." : "Kedua garis sejajar, atau jari-jarinya terlalu besar." };
  const set = (l: Extract<Obj, { t: "line" }>, i: number, to: [Pt, Pt]): Obj => ({ ...l, pts: l.pts.map((p, k) => (k === i ? to[0] : k === i + 1 ? to[1] : p)) });
  const change = put(set(first, A[2], made.a), set(o, B[2], made.b));
  if ("cut" in made) { if (made.cut) { const id = newId(); change.objects![id] = { id, layer: first.layer, t: "line", pts: made.cut }; } }
  else if (made.arc) { const { c: centre, r, a0, sweep } = made.arc, id = newId(); change.objects![id] = { id, layer: first.layer, t: "arc", c: centre, r, a0, sweep }; }
  return { state: null, change };
}
const distTo = (a: Pt, b: Pt, p: Pt) => { const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2)) : 0; return Math.hypot(p.x - a.x - (b.x - a.x) * t, p.y - a.y - (b.y - a.y) * t); };

export function measureText(c: Ctx, ref: Ref): string {
  const o = objectOf(c.world, ref), m = (v: number) => (v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 3 }), a = (v: number) => (v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 });
  if (o?.t === "circle") return `Jari-jari ${m(o.r)} m, keliling ${m(2 * Math.PI * o.r)} m, luas ${a(Math.PI * o.r * o.r)} m²`;
  if (o?.t === "arc") return `Jari-jari ${m(o.r)} m, sudut ${Math.round(o.sweep * 10) / 10}°, panjang busur ${m((o.r * o.sweep * Math.PI) / 180)} m`;
  const ring = ringOf(c.world, ref);
  if (ring) return `Luas ${a(Math.abs(signedArea(ring)))} m², keliling ${m(pathLength(ring, true))} m`;
  const curves = curvesOf(c.world, ref);
  return curves.length ? `Panjang ${m(curves.reduce((n, k) => n + (k.k === "s" ? dist(k.a, k.b) : (k.r * k.sweep * Math.PI) / 180), 0))} m` : "Tidak ada ukuran untuk objek ini.";
}

function dimPoint(s: State, at: Anchor, c: Ctx): Out {
  const pts = [...s.pts, at], need = s.mode === "angle" ? 4 : 3;
  if (s.mode === "radius") {
    const o = objectOf(c.world, s.from!);
    if (o?.t !== "circle" && o?.t !== "arc") return { state: { ...s, phase: "first", pts: [] } };
    return { state: null, change: put(add(c, { t: "dim", ...(c.dimStyle && { style: c.dimStyle }), mode: "radius", a: { ...o.c, ref: s.from, i: -1 }, b: { ...anchorAt({ ...o.c, ref: s.from, i: 0 }, c.world), ref: s.from, i: 0 }, at: { x: at.x, y: at.y } })) };
  }
  if (pts.length < need) return { state: { ...s, pts } };
  const [a, b, third] = pts;
  let mode = s.mode as DimMode | "linear";
  // A linear dimension is level or plumb, after where its line was put.
  if (mode === "linear") { const out = (v: number, p: number, q: number) => Math.max(0, Math.min(p, q) - v, v - Math.max(p, q)); mode = out(at.y, a.y, b.y) >= out(at.x, a.x, b.x) ? "x" : "y"; }
  return { state: null, change: put(add(c, { t: "dim", ...(c.dimStyle && { style: c.dimStyle }), mode, a, b, ...(mode === "angle" && { c: third }), at: { x: at.x, y: at.y } })) };
}

function point(s: State, at: Anchor, c: Ctx): Out {
  const prev = last(s), plain = { x: at.x, y: at.y }, n = s.pts.length;
  const more = (): Out => ({ state: { ...s, pts: [...s.pts, at] } });
  if (s.phase === "centre") { const next = { ...s, at: plain }; return finish(s, transform(c.world, s.sel, arrayMoves(c, next), true, c.generate)); }
  if (s.phase === "side") {
    const made = offsetOf(c, s.from!, s.n!, plain);
    return typeof made === "string" ? { state: { ...s, phase: "object" }, error: made } : { state: { ...s, phase: "object" }, change: put(made) };
  }
  switch (s.cmd) {
    case "scale": {
      if (s.phase === "base") return { state: { ...s, pts: [at], phase: "factor" } };
      if (s.phase === "ref") return n < 2 ? more() : dist(prev!, at) < 1 ? { state: s } : { state: { ...s, pts: [...s.pts, at], phase: "new" } };
      return finish(s, scaleRefs(c.world, s.sel, s.pts[0], dist(s.pts[0], at) / dist(s.pts[1], s.pts[2])));
    }
    case "align": return n < 3 ? (n && n % 2 === 0 && dist(s.pts[0], at) < 1 ? { state: s } : more()) : { state: { ...s, pts: [...s.pts, at], phase: "keep" } };
    case "break": return s.phase === "cut1" ? { state: { ...s, at: plain, phase: "cut2" } } : finish(s, breakAt(c.world, s.from!, s.at!, plain), { ...s, phase: "object", from: undefined });
    case "wipeout": case "lasso": case "fence": return prev && dist(prev, at) < 1 ? { state: s } : more();
    case "table": {
      const rows = Array.from({ length: s.n! }, () => Array.from({ length: s.count! }, () => "")), o = add(c, { t: "table", at: round(plain), rows, h: c.textH });
      return { state: null, change: { ...put(o), select: [{ k: "o", id: o.id }], note: "Tabel dibuat. Isi selnya di panel Terpilih." } };
    }
    case "schedule": { const o = add(c, { t: "table", at: round(plain), rows: [], h: c.textH, auto: "attrs" }); return { state: null, change: { ...put(o), select: [{ k: "o", id: o.id }] } }; }
    case "line":
      if (!prev) return more();
      if (dist(prev, at) < 1) return { state: s };
      return { state: { ...s, pts: [...s.pts, at] }, change: put(add(c, { t: "line", pts: [round(prev), round(at)] })) };
    case "pline": {
      if (!prev) return more();
      if (dist(prev, at) < 1) return { state: s };
      const bend = s.text === "arc" && n > 1 ? tangentBulge(prev, at, headingAt(s.pts[n - 2], prev, s.bulge?.[n - 2])) : 0;
      return { state: { ...s, pts: [...s.pts, at], bulge: [...(s.bulge ?? []), bend] } };
    }
    case "zoom": return !prev ? more() : dist(prev, at) < 1 ? { state: s } : { state: null, change: { zoom: [plainOf(prev), plain] } };
    case "rect": {
      if (!prev) return more();
      if (Math.abs(at.x - prev.x) < 1 || Math.abs(at.y - prev.y) < 1) return { state: s, error: "Panjang dan lebarnya tidak boleh nol." };
      return { state: null, change: put(add(c, { t: "line", pts: [plainOf(prev), { x: at.x, y: prev.y }, plain, { x: prev.x, y: at.y }].map(round), closed: true })) };
    }
    case "circle": {
      if (!prev) return more();
      const r = Math.round(dist(prev, at) * 10) / 10;
      return r > 0 ? { state: null, change: put(add(c, { t: "circle", c: round(prev), r })) } : { state: s };
    }
    case "arc": {
      if (n < 2) return more();
      const [a, b] = s.pts;
      const made = s.text === "p" ? { k: "c" as const, c: round(a), r: Math.round(dist(a, b) * 10) / 10, a0: angleOf(a, b), sweep: norm360(angleOf(a, at) - angleOf(a, b)) } : arcBy3(a, b, at);
      if (!made || !made.r || !made.sweep) return { state: s, error: "Tiga titik itu segaris." };
      const { c: centre, r, a0, sweep } = made;
      return { state: null, change: put(add(c, { t: "arc", c: centre, r, a0, sweep })) };
    }
    case "text": return { state: { ...s, pts: [at], phase: "string" } };
    case "leader": return prev && dist(prev, at) < 1 ? { state: s } : more();
    case "dim": return dimPoint(s, at, c);
    case "insert": {
      // A new one takes the same tags as those of its kind, empty.
      const like = Object.values(c.world.drawObjects).find((o) => o.t === "insert" && o.block === c.symbol && o.attrs) as Extract<Obj, { t: "insert" }> | undefined;
      return { state: s, change: put(add(c, { t: "insert", block: c.symbol, at: round(plain), rot: s.n ?? 0, scale: 1, ...(like && { attrs: Object.fromEntries(Object.keys(like.attrs!).map((k) => [k, ""])) }) })) };
    }
    case "move": case "copy": {
      if (!prev) return more();
      const done = transform(c.world, s.sel, delta(prev, at), s.cmd === "copy", c.generate);
      // The copies are not chosen: the next one is made of the originals again.
      return s.cmd === "copy" && !s.once ? finish(s, "why" in done ? done : { ...done, select: undefined }, s) : finish(s, done);
    }
    case "stretch": return !prev ? more() : finish(s, stretch(c.world, s.sel, s.box![0], s.box![1], { x: at.x - prev.x, y: at.y - prev.y }, c.generate));
    case "rotate": {
      if (s.phase === "ref") return n < 1 ? more() : { state: { ...s, phase: "new", n: angleOf(s.pts[0], at), pts: [s.from ? at : s.pts[0]], text: s.text, at: s.at } };
      if (s.phase === "new") return rotate(s, norm360(angleOf(s.at!, at) - s.n!), c);
      if (!prev) return { state: { ...s, pts: [at], at: plain } };
      return rotate(s, angleOf(prev, at), c);
    }
    case "mirror": {
      if (!prev) return more();
      return dist(prev, at) < 1 ? { state: s } : { state: { ...s, pts: [prev, at], phase: "keep" } };
    }
    case "block": return { state: { ...s, pts: [at], phase: "string" } };
    default: return { state: s };
  }
}
const plainOf = (p: Pt): Pt => ({ x: p.x, y: p.y });
/** `deg` clockwise on screen. */
const rotate = (s: State, deg: number, c: Ctx): Out => finish(s, transform(c.world, s.sel, turn(s.at!, deg), false, c.generate));

function makeBlock(s: State, name: string, c: Ctx): Out {
  const base = s.pts[0], back = shift(-base.x, -base.y), refs = s.sel.filter((r) => r.k === "o");
  const inner = refs.map((r) => c.world.drawObjects[r.id]).filter((o) => !(o.t === "insert" && c.world.drawBlocks[o.block]?.name === name));
  if (!inner.length) return { state: s, error: "Pilih objek gambar lebih dulu." };
  const id = Object.values(c.world.drawBlocks).find((b) => b.name.toLowerCase() === name.toLowerCase())?.id ?? newId("blk");
  const objects: Record<string, Obj | null> = Object.fromEntries(refs.map((r) => [r.id, null]));
  const at = newId();
  objects[at] = { id: at, layer: c.layer, t: "insert", block: id, at: round(base), rot: 0, scale: 1 };
  // What is inside a block cannot hang on things outside it.
  return { state: null, change: { objects, blocks: { [id]: { id, name, objects: inner.map((o) => moveObj(settled(o, c.world), back)) } }, select: [{ k: "o", id: at }] } };
}

const polyline = (s: State, c: Ctx, bulge: number[], closed?: boolean): Obj => add(c, { t: "line", pts: s.pts.map(round), ...(closed && { closed }), ...(curved(bulge) && { bulge: s.pts.map((_, i) => bulge[i] ?? 0).slice(0, closed ? undefined : -1) }), ...(s.wide && { width: s.wide }) });

function typed(s: State, raw: string, toward: Pt | undefined, c: Ctx): Out {
  const t = raw.trim(), low = t.toLowerCase(), prev = last(s) ?? null, num = oneNum(t);
  if (s.phase === "string") {
    if (!t) return { state: null };
    if (s.cmd === "block") return makeBlock(s, t, c);
    const style = c.textStyle && { style: c.textStyle };
    if (s.cmd === "text") return { state: null, change: put(add(c, { t: "text", at: round(s.pts[0]), text: t, h: c.textH, ...style })) };
    return { state: null, change: put(add(c, { t: "leader", pts: s.pts, text: t, h: c.textH, ...style })) };
  }
  if (s.phase === "size") {
    const m = /^(\d+)\s*[x×*]\s*(\d+)$/.exec(low), cols = m ? Number(m[1]) : t ? 0 : 3, rows = m ? Number(m[2]) : t ? 0 : 3;
    return cols >= 1 && cols <= 12 && rows >= 1 && rows <= 60 ? { state: { ...s, count: cols, n: rows, phase: "place" } } : { state: s, error: "Tulis kolom x baris, misalnya 3x4. Paling banyak 12 kolom dan 60 baris." };
  }
  if (s.cmd === "scale" && s.phase === "factor") {
    if (low === "r") return { state: { ...s, phase: "ref" } };
    return num !== null ? finish(s, scaleRefs(c.world, s.sel, s.pts[0], num)) : { state: s, error: "Tulis angka faktor, misalnya 2 atau 0,5, atau r." };
  }
  if (s.cmd === "scale" && s.phase === "new") return num !== null && num > 0 ? finish(s, scaleRefs(c.world, s.sel, s.pts[0], (num * 1000) / dist(s.pts[1], s.pts[2]))) : { state: s, error: "Tulis panjang yang benar dalam meter." };
  if (s.cmd === "align" && s.phase === "keep") return finish(s, alignRefs(c.world, s.sel, [s.pts[0], s.pts[2]], [s.pts[1], s.pts[3]], /^y/.test(low), c.generate));
  if (s.cmd === "break" && s.phase === "cut2" && low === "f") return { state: { ...s, phase: "cut1" } };
  if (s.cmd === "lengthen" && s.phase === "amount") {
    const m = /^(t)?\s*([+-]?\d+(?:[.,]\d+)?)$/.exec(low), v = m ? value(m[2].replace("+", "")) * 1000 : 0;
    return m && v && (!m[1] || v > 0) ? { state: { ...s, n: v, text: m[1] ? "total" : "add", phase: "object" } } : { state: s, error: "Tulis +0,5, -0,5, atau t 5." };
  }
  const chamferBy = /^d\s*(\d+(?:[.,]\d+)?)$/.exec(low);
  if (s.cmd === "chamfer" && chamferBy) return { state: { ...s, n: value(chamferBy[1]) * 1000 } };
  const wide = /^w\s*(\d+(?:[.,]\d+)?)$/.exec(low);
  if (s.cmd === "pline" && wide) return { state: { ...s, wide: value(wide[1]) * 1000 } };
  if (s.cmd === "pline" && (low === "a" || low === "l")) return low === "a" && s.pts.length < 2 ? { state: s, error: "Tarik satu ruas lurus dulu, busur menyambung arahnya." } : { state: { ...s, text: low === "a" ? "arc" : undefined } };
  if (s.cmd === "array" && s.phase === "params") return typedArray(s, t, c);
  if (s.cmd === "mirror" && s.phase === "keep") {
    const keep = !/^y/.test(low);
    return finish(s, transform(c.world, s.sel, mirrorOver(s.pts[0], s.pts[1]), keep, c.generate));
  }
  if (s.phase === "distance") return num !== null && num > 0 ? { state: { ...s, n: num * 1000, phase: "object" } } : { state: s, error: "Tulis jarak dalam meter, misalnya 0,5." };
  const radius = /^r\s*(\d+(?:[.,]\d+)?)$/.exec(low);
  if (s.cmd === "fillet" && radius) return { state: { ...s, n: value(radius[1]) * 1000 } };
  if (s.cmd === "insert" && radius) return { state: { ...s, n: norm360(-value(radius[1])) } };
  if (s.cmd === "line" && low === "c" && s.pts.length >= 3) return { state: null, change: put(add(c, { t: "line", pts: [round(prev!), round(s.pts[0])] })) };
  if (s.cmd === "pline" && low === "c" && s.pts.length >= (curved(s.bulge) ? 2 : 3)) {
    const n = s.pts.length, last_ = s.text === "arc" && n > 1 ? tangentBulge(s.pts[n - 1], s.pts[0], headingAt(s.pts[n - 2], s.pts[n - 1], s.bulge?.[n - 2])) : 0;
    return { state: null, change: put(polyline(s, c, [...(s.bulge ?? []), last_], true)) };
  }
  if (s.cmd === "arc" && low === "p" && !s.pts.length) return { state: { ...s, text: "p" } };
  if (s.cmd === "dim" && !s.pts.length) {
    const mode = ({ h: "x", v: "y", s: "aligned", r: "radius", sudut: "angle", a: "angle" } as Record<string, DimMode>)[low];
    if (mode) return { state: { ...s, mode, phase: "first" } };
  }
  if (s.cmd === "rect" && prev) {
    const m = /^(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)$/.exec(low);
    if (m) {
      const to = toward ?? { x: prev.x + 1, y: prev.y - 1 };
      return point(s, { x: prev.x + (to.x < prev.x ? -1 : 1) * value(m[1]) * 1000, y: prev.y + (to.y > prev.y ? 1 : -1) * value(m[2]) * 1000 }, c);
    }
  }
  if (s.cmd === "circle" && prev) {
    const d = /^d\s*(\d+(?:[.,]\d+)?)$/.exec(low), r = d ? (value(d[1]) * 1000) / 2 : num !== null ? num * 1000 : null;
    if (r !== null) return r > 0 ? { state: null, change: put(add(c, { t: "circle", c: round(prev), r })) } : { state: s, error: "Jari-jarinya harus lebih dari nol." };
  }
  if (s.cmd === "rotate" && s.at && (s.phase === "base" || s.phase === "new")) {
    if (low === "r" && s.phase === "base") return { state: { ...s, phase: "ref", pts: [] } };
    // Typed angles count counter-clockwise; with a reference line, the number is where that line ends up.
    if (num !== null) return rotate(s, s.phase === "new" ? norm360(-num - s.n!) : -num, c);
  }
  const p = typedPoint(t, prev);
  if (p && wants(s) === "point") return point(s, p, c);
  if (num !== null && prev && toward && wants(s) === "point" && num > 0) return point(s, alongDir(prev, toward, num * 1000), c);
  return { state: s, error: prev ? "Tulis titik (@5,0 atau 8<45) atau panjang dalam meter." : "Tulis titik, misalnya 12.5,3 atau 0,0." };
}

export function step(s: State, ev: Ev, c: Ctx): Out {
  const why = draws.includes(s.cmd) && (ev.type === "point" || ev.type === "pick") ? blocked(c) : null;
  if (why) return { state: s, error: why };
  if (ev.type === "text") return s.phase === "select" ? { state: s, error: "Pilih objeknya dulu, lalu Enter." } : typed(s, ev.s, ev.toward, c);
  if (ev.type === "point") return wants(s) === "point" ? point(s, ev.at, c) : { state: s };
  if (ev.type === "box") {
    if (s.phase !== "select") return { state: s };
    const refs = ev.refs.filter((r) => !DRAWN.includes(s.cmd) || r.k === "o");
    const sel = [...s.sel, ...refs.filter((r) => !s.sel.some((x) => refKey(x) === refKey(r)))];
    return { state: { ...s, sel, box: s.cmd === "stretch" ? [ev.from, ev.to] : s.box } };
  }
  if (ev.type === "pick") {
    if (s.phase === "select") {
      if (DRAWN.includes(s.cmd) && ev.ref.k !== "o") return { state: s };
      const has = s.sel.some((x) => refKey(x) === refKey(ev.ref));
      return { state: { ...s, sel: has ? s.sel.filter((x) => refKey(x) !== refKey(ev.ref)) : [...s.sel, ev.ref] } };
    }
    if (s.cmd === "dim" && s.mode === "radius" && s.phase === "first") {
      const o = objectOf(c.world, ev.ref);
      return o?.t === "circle" || o?.t === "arc" ? { state: { ...s, from: ev.ref, phase: "place" } } : { state: s, error: "Klik lingkaran atau busur." };
    }
    if (s.phase === "side-object") {
      if (objectOf(c.world, ev.ref)?.t !== "line") return { state: s, error: "Jalurnya harus garis gambar." };
      const next = { ...s, from: ev.ref };
      return finish(s, transform(c.world, s.sel.filter((r) => refKey(r) !== refKey(ev.ref)), arrayMoves(c, next), true, c.generate));
    }
    switch (s.cmd) {
      case "offset": return { state: { ...s, from: ev.ref, phase: "side" } };
      case "trim": case "extend": return trimOrExtend(s, ev.ref, ev.at, c);
      case "fillet": case "chamfer": return filletPick(s, ev.ref, ev.at, c);
      case "break": return ["line", "circle", "arc"].includes(objectOf(c.world, ev.ref)?.t ?? "") ? { state: { ...s, from: ev.ref, at: ev.at, phase: "cut2" } } : { state: s, error: "Hanya garis, lingkaran, dan busur gambar yang bisa diputus." };
      case "lengthen": { const r = lengthen(c.world, ev.ref, ev.at, s.text === "total" ? { total: s.n } : { add: s.n }); return "why" in r ? { state: s, error: r.why } : { state: s, change: r }; }
      case "hatch": return ringOf(c.world, ev.ref) ? { ...hatchThem({ ...s, sel: [] }, [ev.ref], c), state: s } : { state: s, error: "Bentuknya harus tertutup." };
      case "area": return { state: s, change: { select: [ev.ref], note: measureText(c, ev.ref) } };
      case "match": {
        if (!s.from) return { state: { ...s, from: ev.ref } };
        const a = objectOf(c.world, s.from), b = objectOf(c.world, ev.ref);
        if (!a || !b) return { state: s };
        const same = a.t === b.t ? (a.t === "hatch" ? { pattern: a.pattern, spacing: a.spacing } : a.t === "text" || a.t === "leader" ? { h: a.h, style: a.style } : a.t === "dim" ? { style: a.style, h: a.h, dp: a.dp, unit: a.unit, tick: a.tick } : {}) : {};
        return { state: s, change: put({ ...b, ...same, layer: a.layer, line: a.line, weight: a.weight, color: a.color } as Obj) };
      }
      default: return { state: s };
    }
  }
  // Enter, Space or the right button.
  if (s.phase === "select") return advance(s, c);
  if (s.phase === "keep") return typed(s, "", undefined, c);
  if (s.cmd === "pline") return s.pts.length >= 2 ? { state: null, change: put(polyline(s, c, s.bulge ?? [])) } : { state: null };
  if (s.cmd === "wipeout") return s.pts.length >= 3 ? { state: null, change: put(add(c, { t: "wipe", pts: s.pts.map(round), z: top(c.world) })) } : { state: null };
  if (s.cmd === "lasso" || s.cmd === "fence") {
    if (s.pts.length < (s.cmd === "lasso" ? 3 : 2)) return { state: null };
    const found = (s.cmd === "lasso" ? lasso : fence)(c.world, s.pts);
    // With modules taken, the roof areas under them are not meant.
    const refs = found.modules.length ? found.refs.filter((r) => r.k !== "s") : found.refs;
    return { state: null, change: { select: refs, modules: found.modules, note: `${refs.length.toLocaleString("id-ID")} objek${found.modules.length ? ` dan ${found.modules.length.toLocaleString("id-ID")} modul` : ""} terpilih.` } };
  }
  if (s.phase === "size") return typed(s, "", undefined, c);
  if (s.cmd === "align" && s.phase === "base" && s.pts.length === 2) return finish(s, transform(c.world, s.sel, delta(s.pts[0], s.pts[1]), false, c.generate));
  if (s.cmd === "leader" && s.phase === "first") return s.pts.length >= 2 ? { state: { ...s, phase: "string" } } : { state: null };
  return { state: null };
}

/** Undo inside a command: the last point goes. Null when there is nothing left to take back here. */
export function back(s: State): State | null {
  if (s.phase === "string") return { ...s, phase: "first", pts: s.cmd === "block" ? [] : s.pts.slice(0, -1) };
  // Lines are saved as they are drawn, so ordinary undo takes those back.
  return ["pline", "leader", "arc", "dim", "wipeout", "lasso", "fence"].includes(s.cmd) && s.pts.length ? { ...s, pts: s.pts.slice(0, -1), bulge: s.bulge?.slice(0, -1) } : null;
}

/** What the next click would make, drawn under the pointer. */
export function preview(s: State, at: Pt, c: Ctx): { curves: Curve[]; text?: string } {
  const prev = last(s), line = (pts: Pt[], closed = false): Curve[] => edges(pts, closed);
  const ghost = (m: Move) => {
    const out: Curve[] = [];
    for (const r of s.sel) {
      // Enough to see where it goes; a whole roof would not move smoothly.
      if (out.length > 600) break;
      for (const k of curvesOf(c.world, r)) out.push(k.k === "s" ? { k: "s", a: apply(m, k.a), b: apply(m, k.b) } : { ...k, c: apply(m, k.c), a0: angleOf(apply(m, k.c), apply(m, { x: k.c.x + Math.cos((k.a0 * Math.PI) / 180), y: k.c.y + Math.sin((k.a0 * Math.PI) / 180) })) });
    }
    return out;
  };
  if (s.phase === "side") { const made = offsetOf(c, s.from!, s.n!, at); return { curves: typeof made === "string" ? [] : curvesOfObj(made, c.world) }; }
  if (!prev) return { curves: s.cmd === "insert" ? curvesOfObj({ id: "", layer: "0", t: "insert", block: c.symbol, at, rot: s.n ?? 0, scale: 1 }, c.world) : [] };
  switch (s.cmd) {
    case "line": return { curves: line([prev, at]), text: `${M(dist(prev, at))} m` };
    case "leader": case "wipeout": case "lasso": case "fence": return { curves: line([...s.pts, at], s.cmd === "lasso" && s.pts.length > 1), ...(s.cmd === "leader" && { text: `${M(dist(prev, at))} m` }) };
    case "pline": {
      const n = s.pts.length, bend = s.text === "arc" && n > 1 ? tangentBulge(prev, at, headingAt(s.pts[n - 2], prev, s.bulge?.[n - 2])) : 0;
      return { curves: sides([...s.pts, at], false, [...(s.bulge ?? []), bend]), text: `${M(dist(prev, at))} m` };
    }
    case "zoom": return { curves: line([prev, { x: at.x, y: prev.y }, at, { x: prev.x, y: at.y }], true) };
    case "rect": return { curves: line([prev, { x: at.x, y: prev.y }, at, { x: prev.x, y: at.y }], true), text: `${M(Math.abs(at.x - prev.x))} × ${M(Math.abs(at.y - prev.y))} m` };
    case "circle": return { curves: [{ k: "c", c: prev, r: dist(prev, at), a0: 0, sweep: 360 }], text: `r ${M(dist(prev, at))} m` };
    case "arc": {
      if (s.pts.length < 2) return { curves: line([prev, at]) };
      const [a, b] = s.pts, made = s.text === "p" ? { k: "c" as const, c: a, r: dist(a, b), a0: angleOf(a, b), sweep: norm360(angleOf(a, at) - angleOf(a, b)) || 360 } : arcBy3(a, b, at);
      return { curves: made ? [made] : line([prev, at]) };
    }
    case "dim": {
      if (s.pts.length < (s.mode === "angle" ? 3 : 2)) return { curves: line([prev, at]) };
      let mode = s.mode === "linear" ? "aligned" : (s.mode as DimMode);
      if (s.mode === "linear") mode = Math.abs(at.y - (s.pts[0].y + s.pts[1].y) / 2) >= Math.abs(at.x - (s.pts[0].x + s.pts[1].x) / 2) ? "x" : "y";
      const g = dimGeom({ id: "", layer: "0", t: "dim", mode, a: s.pts[0], b: s.pts[1], c: s.pts[2], at }, c.world);
      return { curves: [...g.lines.flatMap((l) => line(l)), ...(g.arc ? [g.arc] : [])], text: g.text };
    }
    case "move": case "copy": case "stretch": return { curves: s.cmd === "stretch" ? line([prev, at]) : ghost(delta(prev, at)), text: `${M(dist(prev, at))} m` };
    case "rotate": {
      if (s.phase === "ref" || !s.at) return { curves: line([prev, at]) };
      const deg = s.phase === "new" ? norm360(angleOf(s.at, at) - s.n!) : angleOf(s.at, at);
      return { curves: [...ghost(turn(s.at, deg)), ...line([s.at, at])], text: `${Math.round(norm360(-deg) * 10) / 10}°` };
    }
    case "mirror": { const q = s.phase === "keep" ? s.pts[1] : at, p = s.pts[0]; return { curves: [...ghost(mirrorOver(p, q)), ...line([p, q])] }; }
    default: return { curves: line([prev, at]) };
  }
}
