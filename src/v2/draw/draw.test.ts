import { describe, expect, it } from "vitest";
import { generatePanelsForSegment as gen, type FieldSegment } from "../../PVLayout";
import { applyOps, diff } from "../../collab/ops";
import { modulesIn } from "../../pv/pick";
import { toDxf } from "../cad/dxfOut";
import { Pen } from "../cad/pen";
import { drawPlan, planView } from "../cad/plan";
import { fill, rectOf } from "../draft";
import { layoutDxf, planOf } from "../drawings";
import { emit, worldOf } from "./emit";
import { offsetPath, nearestOn, edges, dist, signedArea } from "./geom";
import { dragGrip, gripsOf } from "./grips";
import { dimGeom, outlineOf } from "./items";
import { patchDrawing, readDrawing, type Obj, type Pt, type Ref, type World } from "./model";
import { transform, erase } from "./ops";
import { Index, SNAPS, type SnapKind } from "./snap";
import { back, start, step, typedPoint, type Cmd, type Ctx, type Ev, type State } from "./tools";

const seg = (polygon: Pt[], x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "s1", name: "Segmen A", color: "#fff", polygon, orientation: "landscape", tilt: 10, azimuth: 180, gap: 20, setback: 0, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, ...x });
const empty = (): World => ({ ...readDrawing(null), segments: [], obstacles: [], walkways: [], modules: [], north: 0 });
const apply = (w: World, c: any): World => ({ ...w, ...patchDrawing(w, c), ...(c.segments && { segments: c.segments }), ...(c.obstacles && { obstacles: c.obstacles }), ...(c.walkways && { walkways: c.walkways }) });
const pt = (x: number, y: number): Ev => ({ type: "point", at: { x, y } });
const say = (s: string, toward?: Pt): Ev => ({ type: "text", s, toward });
const enter: Ev = { type: "enter" };
const pick = (id: string, x = 0, y = 0, k: Ref["k"] = "o"): Ev => ({ type: "pick", ref: { k, id }, at: { x, y } });

/** Runs a command the way a person does, applying every change. */
function run(w: World, cmd: Cmd, events: Ev[], sel: Ref[] = [], o: Partial<Ctx> = {}) {
  const ctx = (): Ctx => ({ world: w, generate: gen, layer: "0", px: 10, symbol: "sym-arah", pattern: "miring", spacing: 250, textH: 2.5, dimMode: "aligned", ...o });
  let out = start(cmd, sel, ctx()), state: State | null = out.state;
  const errors: string[] = [], notes: string[] = [];
  const take = () => { if (out.error) errors.push(out.error); if (out.change) { if (out.change.note) notes.push(out.change.note); w = apply(w, out.change); } state = out.state; };
  take();
  for (const e of events) { expect(state, `perintah sudah selesai sebelum ${JSON.stringify(e)}`).not.toBeNull(); out = step(state!, e, ctx()); take(); }
  return { w, state: state as State | null, errors, notes, objs: Object.values(w.drawObjects) };
}
const line = (id: string, ...pts: Array<[number, number]>): Obj => ({ id, layer: "0", t: "line", pts: pts.map(([x, y]) => ({ x, y })) });
const withObjs = (...o: Obj[]): World => ({ ...empty(), drawObjects: Object.fromEntries(o.map((x) => [x.id, x])) });
const all = new Set(SNAPS.map((s) => s[0]));

describe("menggambar", () => {
  it("A01 garis sambung terbuka tersimpan, terbaca lagi, dan ada di DXF", () => {
    const r = run(empty(), "pline", [pt(0, 0), say("@5,0"), say("@0,3"), say("8<0"), enter]);
    expect(r.objs).toHaveLength(1);
    expect((r.objs[0] as any).pts).toEqual([{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: -3000 }, { x: 13000, y: -3000 }]);
    // Saved the way the session sends it, then read back.
    const doc = applyOps({ segments: [] } as any, diff({ segments: [] }, { drawObjects: r.w.drawObjects }));
    expect(readDrawing(JSON.parse(JSON.stringify(doc))).drawObjects).toEqual(r.w.drawObjects);
    const dxf = layoutDxf({ modules: [], areas: [], site: null, obstacles: [], walkways: [], draw: r.w });
    expect(dxf).toContain("AcDbEntity\r\n8\r\nGambar");
    expect(dxf).toContain("10\r\n13000\r\n20\r\n3000");
  });
  it("proyek lama tanpa gambar tetap kosong, dan isian rusak diabaikan", () => {
    expect(readDrawing({ segments: [] })).toEqual({ drawObjects: {}, drawLayers: {}, drawBlocks: {}, drawStyles: {} });
    expect(readDrawing({ drawObjects: { a: { id: "a", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: -1 }, b: null, c: { id: "lain" } }, drawLayers: 5 }).drawObjects).toEqual({});
  });
  it("A02 persegi dari ukuran 12x6, bukan area modul", () => {
    const r = run(empty(), "rect", [pt(0, 0), say("12x6", { x: 1, y: 1 })]);
    expect(r.objs[0]).toMatchObject({ t: "line", closed: true, pts: [{ x: 0, y: 0 }, { x: 12000, y: 0 }, { x: 12000, y: 6000 }, { x: 0, y: 6000 }] });
    expect(r.w.segments).toEqual([]);
  });
  it("A03 lingkaran dan busur; lingkaran keluar sebagai CIRCLE", () => {
    const c = run(empty(), "circle", [pt(1000, 1000), say("0,6")]);
    expect(c.objs[0]).toMatchObject({ t: "circle", r: 600 });
    expect(layoutDxf({ modules: [], areas: [], site: null, obstacles: [], walkways: [], draw: c.w })).toMatch(/CIRCLE\r\n[\s\S]*?8\r\nGambar[\s\S]*?40\r\n600\r\n/);
    const a = run(empty(), "arc", [pt(1000, 0), pt(0, 1000), pt(-1000, 0)]).objs[0] as any;
    expect([a.c.x, a.c.y, a.r, a.a0, a.sweep]).toEqual([0, 0, 1000, 0, 180]);
  });
  it("A35 koordinat: mutlak, relatif, sudut, dan panjang searah penunjuk; koma desimal tetap panjang", () => {
    expect(typedPoint("12.5,3", null)).toEqual({ x: 12500, y: -3000 });
    expect(typedPoint("12,5;3", null)).toEqual({ x: 12500, y: -3000 });
    expect(typedPoint("@3,4", { x: 1000, y: 1000 })).toEqual({ x: 4000, y: -3000 });
    expect(typedPoint("8<45", { x: 0, y: 0 })).toEqual({ x: 5657, y: -5657 });
    expect(typedPoint("#0,0", { x: 9, y: 9 })).toEqual({ x: 0, y: 0 });
    expect([typedPoint("12,5", { x: 0, y: 0 }), typedPoint("@3,4", null), typedPoint("8<45", null)]).toEqual([null, null, null]);
    const r = run(empty(), "line", [pt(0, 0), say("9,5", { x: 0, y: 100 })]);
    expect(r.objs[0]).toMatchObject({ pts: [{ x: 0, y: 0 }, { x: 0, y: 9500 }] });
  });
  it("Esc, Enter dan urungkan titik terakhir", () => {
    const r = run(empty(), "pline", [pt(0, 0), pt(1000, 0), pt(1000, 1000)]);
    expect(back(r.state!)!.pts).toHaveLength(2);
    const l = run(empty(), "line", [pt(0, 0), pt(1000, 0), pt(1000, 1000), say("c")]);
    expect([l.objs.length, l.state]).toEqual([3, null]);
  });
  it("A45 A47 teks bebas dan penunjuk", () => {
    const t = run(empty(), "text", [pt(100, 100), say("Catatan satu\nbaris dua")]);
    const l = run(t.w, "leader", [{ type: "point", at: { x: 0, y: 0 } }, pt(2000, -1000), enter, say("Inverter 1")]);
    expect(l.objs.map((o) => o.t)).toEqual(["text", "leader"]);
    const p = new Pen();
    emit(p, l.w, undefined, 100);
    expect(p.ents.filter((e) => e.k === "text").map((e) => (e as any).t)).toEqual(["Catatan satu", "baris dua", "Inverter 1"]);
  });
  it("A05 arsir mengikuti bentuk tertutupnya dan tidak keluar dari garisnya", () => {
    const r = run(withObjs({ ...line("a", [0, 0], [2000, 0], [2000, 1000], [0, 1000]), closed: true } as Obj), "hatch", [pick("a")]);
    const h = r.objs.find((o) => o.t === "hatch")!;
    const p = new Pen();
    emit(p, r.w, [h]);
    const pts = p.ents.flatMap((e) => (e.k === "line" ? e.pts : []));
    expect(p.ents.length).toBeGreaterThan(5);
    expect(pts.every((q) => q.x >= -1 && q.x <= 2001 && q.y >= -1 && q.y <= 1001)).toBe(true);
    const bigger = transform(r.w, [{ k: "o", id: "a" }, { k: "o", id: h.id }], { a: 1, b: 0, c: 0, d: 1, e: 500, f: 0 }, false, gen) as any;
    expect(bigger.objects[h.id].of).toEqual({ k: "o", id: "a" });
    const locked = run({ ...r.w, drawLayers: { "0": { id: "0", name: "Gambar", color: 7, line: "solid", visible: true, locked: true } } }, "hatch", [pick("a")]);
    expect(locked.errors[0]).toMatch(/terkunci/);
  });
});

describe("mengubah", () => {
  const obstacle = { id: 1, x: 1000, y: 1000, w: 2000, h: 1000, label: "Penghalang 1", heightM: 1 };
  const roof = () => { const s = seg(rectOf({ x: 0, y: 0 }, { x: 12000, y: 8000 })); return { ...empty(), segments: [{ ...s, panels: fill(s, [], { obstacles: [], walkways: [] }, gen) }] }; };
  it("A07 geser dari titik dasar: sudut mendarat tepat", () => {
    const r = run({ ...empty(), obstacles: [obstacle] }, "move", [pt(1000, 1000), pt(5123, 4567)], [{ k: "b", id: "1" }]);
    expect(r.w.obstacles[0]).toMatchObject({ x: 5123, y: 4567, w: 2000, h: 1000 });
  });
  it("A08 salin berulang sampai Enter", () => {
    const r = run({ ...empty(), obstacles: [obstacle] }, "copy", [pt(1000, 1000), pt(5000, 1000), pt(9000, 1000), pt(13000, 1000), enter], [{ k: "b", id: "1" }]);
    expect(r.w.obstacles.map((o) => [o.id, o.x, o.heightM])).toEqual([[1, 1000, 1], [2, 5000, 1], [3, 9000, 1], [4, 13000, 1]]);
    expect(r.state).toBeNull();
  });
  it("A09 putar 17,5 derajat berlawanan jarum jam, dan dengan garis acuan", () => {
    const a = run(withObjs(line("a", [0, 0], [1000, 0])), "rotate", [pt(0, 0), say("17,5")], [{ k: "o", id: "a" }]);
    expect((a.objs[0] as any).pts[1]).toEqual({ x: 953.7, y: -300.7 });
    // A line at 30 degrees brought to level.
    const b = run(withObjs(line("a", [0, 0], [866, -500])), "rotate", [pt(0, 0), say("r"), pt(0, 0), pt(866, -500), say("0")], [{ k: "o", id: "a" }]);
    expect((b.objs[0] as any).pts[1].y).toBeCloseTo(0, 0);
    // An obstacle turned off the square keeps its true corners and area as a free shape.
    const turned17 = run({ ...empty(), obstacles: [obstacle] }, "rotate", [pt(1000, 1000), say("17,5")], [{ k: "b", id: "1" }]).w, ring = outlineOf(turned17, { k: "b", id: "1" })!;
    const want = [[1000, 1000], [1000 + 2000 * Math.cos(17.5 * Math.PI / 180), 1000 - 2000 * Math.sin(17.5 * Math.PI / 180)]];
    want.forEach(([x, y]) => expect(ring.some((q) => Math.hypot(q.x - x, q.y - y) < 1)).toBe(true));
    expect(Math.abs(signedArea(ring)) / 1e6).toBeCloseTo(2, 2);
    const yes = run({ ...empty(), obstacles: [obstacle] }, "rotate", [pt(1000, 1000), say("-90")], [{ k: "b", id: "1" }]);
    expect(yes.w.obstacles[0]).toMatchObject({ x: 0, y: 1000, w: 1000, h: 2000 });
  });
  it("A09 memutar segmen membawa modul dan azimutnya", () => {
    const w = roof(), n = w.segments[0].panels.length;
    const r = run(w, "rotate", [pt(0, 0), say("-30")], [{ k: "s", id: "s1" }]);
    expect(r.w.segments[0].panels).toHaveLength(n);
    expect([r.w.segments[0].azimuth, r.w.segments[0].rotation, r.w.segments[0].panels[0].rot]).toEqual([210, 30, 30]);
  });
  it("A11 cermin memantulkan modul dan memberi nomor baru, sumber disimpan atau dihapus", () => {
    const w = roof(), n = w.segments[0].panels.length;
    const keep = run(w, "mirror", [pt(20000, 0), pt(20000, 1000), enter], [{ k: "s", id: "s1" }]);
    expect(keep.w.segments).toHaveLength(2);
    const [a, b] = keep.w.segments;
    expect(b.panels).toHaveLength(n);
    expect(b.panels[0].x + b.panels[0].w / 2).toBeCloseTo(40000 - (a.panels[0].x + a.panels[0].w / 2), 0);
    expect(new Set([...a.panels, ...b.panels].map((p) => p.id)).size).toBe(2 * n);
    const gone = run(w, "mirror", [pt(20000, 0), pt(20000, 1000), say("y")], [{ k: "s", id: "s1" }]);
    expect(gone.w.segments.map((s) => s.polygon[0].x)).toEqual([40000]);
  });
  it("A12 deret 4x3 jarak 2 m, melingkar, dan sepanjang garis", () => {
    const o = { ...obstacle, x: 0, y: 0, w: 500, h: 500 };
    const r = run({ ...empty(), obstacles: [o] }, "array", [say("4x3@2")], [{ k: "b", id: "1" }]);
    expect(r.w.obstacles).toHaveLength(12);
    expect([...new Set(r.w.obstacles.map((x) => x.x))]).toEqual([0, 2000, 4000, 6000]);
    expect([...new Set(r.w.obstacles.map((x) => x.y))].sort((a, b) => a - b)).toEqual([-4000, -2000, 0]);
    const p = run(withObjs({ id: "c", layer: "0", t: "circle", c: { x: 1000, y: 0 }, r: 100 }), "array", [say("p 4"), pt(0, 0)], [{ k: "o", id: "c" }]);
    expect(p.objs.map((x: any) => [Math.round(x.c.x), Math.round(x.c.y)])).toEqual([[1000, 0], [0, -1000], [-1000, 0], [0, 1000]]);
    const j = run(withObjs({ id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 100 }, line("path", [0, 5000], [9000, 5000])), "array", [say("j 4"), pick("path")], [{ k: "o", id: "c" }]);
    expect(j.objs.filter((x) => x.t === "circle").map((x: any) => x.c.x)).toEqual([0, 0, 3000, 6000, 9000]);
  });
  it("A13 offset atap 0,5 m ke dalam: setiap sisi berjarak 500 mm", () => {
    const shape = [{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 12000, y: 5000 }, { x: 6000, y: 5000 }, { x: 6000, y: 8000 }, { x: 0, y: 8000 }];
    const r = run({ ...empty(), segments: [seg(shape)] }, "offset", [say("0,5"), pick("s1", 0, 0, "s"), pt(3000, 3000)]);
    const inner = (r.objs[0] as any).pts as Pt[];
    edges(inner, true).forEach((e, i) => {
      const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 }, src = edges(shape, true)[i];
      expect(dist(mid, nearestOn(src, mid))).toBeCloseTo(500, 0);
    });
    expect(offsetPath(rectOf({ x: 0, y: 0 }, { x: 800, y: 800 }), true, 500, { x: 400, y: 400 })).toBeNull();
    expect(offsetPath([{ x: 0, y: 0 }, { x: 1000, y: 0 }], false, 200, { x: 500, y: -50 })).toEqual([{ x: 0, y: -200 }, { x: 1000, y: -200 }]);
  });
  it("A14 potong kelebihan garis sampai titik potong, A15 panjangkan sampai batas", () => {
    const w = withObjs(line("a", [0, 0], [3000, 0]), line("b", [2000, -500], [2000, 500]));
    expect((run(w, "trim", [pick("a", 2500, 0)]).w.drawObjects.a as any).pts).toEqual([{ x: 0, y: 0 }, { x: 2000, y: 0 }]);
    const mid = run(withObjs(line("a", [0, 0], [3000, 0]), line("b", [1000, -500], [1000, 500]), line("c", [2000, -500], [2000, 500])), "trim", [pick("a", 1500, 0)]);
    expect(mid.objs.filter((o: any) => o.pts[0].y === 0).map((o: any) => [o.pts[0].x, o.pts[1].x])).toEqual([[0, 1000], [2000, 3000]]);
    const circle = run(withObjs({ id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 1000 }, line("l", [-2000, 0], [2000, 0])), "trim", [pick("c", 0, -1000)]);
    expect(circle.w.drawObjects.c).toMatchObject({ t: "arc", a0: 0, sweep: 180 });
    expect(run(w, "trim", [pick("b", 2000, 400)]).errors).toHaveLength(0);
    const e = run(withObjs(line("a", [0, 0], [1000, 0]), line("b", [2500, -500], [2500, 500])), "extend", [pick("a", 900, 0)]);
    expect((e.w.drawObjects.a as any).pts[1]).toEqual({ x: 2500, y: 0 });
  });
  it("A16 fillet 0 jadi satu titik sudut, dengan jari-jari jadi busur", () => {
    const w = () => withObjs(line("a", [0, 0], [900, 0]), line("b", [1000, 100], [1000, 1000]));
    const r = run(w(), "fillet", [pick("a", 500, 0), pick("b", 1000, 500)]);
    expect([(r.w.drawObjects.a as any).pts[1], (r.w.drawObjects.b as any).pts[0]]).toEqual([{ x: 1000, y: 0 }, { x: 1000, y: 0 }]);
    const round = run(w(), "fillet", [say("r 0,2"), pick("a", 500, 0), pick("b", 1000, 500)]);
    expect((round.w.drawObjects.a as any).pts[1]).toEqual({ x: 800, y: 0 });
    expect(round.objs.find((o) => o.t === "arc")).toMatchObject({ r: 200, c: { x: 800, y: 200 }, sweep: 90, a0: 270 });
  });
  it("A17 empat garis bersentuhan jadi satu bentuk tertutup dengan luasnya", () => {
    const w = withObjs(line("a", [0, 0], [4000, 0]), line("b", [4000, 3000], [4000, 0]), line("c", [4000, 3000], [0, 3000]), line("d", [0, 3000], [0, 0]));
    const r = run(w, "join", [], ["a", "b", "c", "d"].map((id) => ({ k: "o", id }) as Ref));
    expect(r.objs).toHaveLength(1);
    expect(r.objs[0]).toMatchObject({ closed: true });
    expect(r.notes[0]).toContain("12 m²");
    expect(run(r.w, "explode", [], [{ k: "o", id: "a" }]).objs).toHaveLength(4);
  });
  it("A20 tarik: hanya sudut di dalam kotak yang bergeser 2 m", () => {
    const w = { ...empty(), segments: [seg(rectOf({ x: 0, y: 0 }, { x: 10000, y: 5000 }))], obstacles: [obstacle] };
    const r = run(w, "stretch", [{ type: "box", refs: [{ k: "s", id: "s1" }], from: { x: 11000, y: 6000 }, to: { x: 9000, y: -1000 } }, enter, pt(0, 0), say("@2,0")]);
    expect(r.w.segments[0].polygon.map((p) => p.x)).toEqual([0, 12000, 12000, 0]);
    expect(r.w.obstacles[0]).toEqual(obstacle);
  });
  it("A55 blok: dipakai dua kali, isinya diganti, keduanya ikut", () => {
    let r = run(withObjs(line("a", [0, 0], [500, 0])), "block", [pt(0, 0), say("Detail")], [{ k: "o", id: "a" }]);
    const id = Object.keys(r.w.drawBlocks)[0];
    r = run(r.w, "insert", [pt(5000, 0), enter], [], { symbol: id });
    expect(r.objs.filter((o) => o.t === "insert")).toHaveLength(2);
    const two = run({ ...r.w, drawObjects: { ...r.w.drawObjects, c: { id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 50 } } }, "block", [pt(0, 0), say("detail")], [{ k: "o", id: "c" }]);
    expect(Object.keys(two.w.drawBlocks)).toEqual([id]);
    const p = new Pen();
    emit(p, two.w, undefined, 100);
    expect(p.ents.filter((e) => e.k === "circle")).toHaveLength(3);
  });
  it("A26 satu pilihan: dua penghalang dan satu segmen bergeser bersama, dan bisa dihapus", () => {
    const w = { ...roof(), obstacles: [{ ...obstacle, x: 14000 }, { ...obstacle, id: 2, x: 17000 }] };
    const sel: Ref[] = [{ k: "b", id: "1" }, { k: "b", id: "2" }, { k: "s", id: "s1" }];
    const r = run(w, "move", [pt(0, 0), pt(0, 20000)], sel);
    expect([r.w.obstacles.map((o) => o.y), r.w.segments[0].polygon[0].y]).toEqual([[21000, 21000], 20000]);
    const gone = erase(r.w, sel, gen);
    expect([gone.obstacles, gone.segments]).toEqual([[], []]);
  });
});

describe("memilih, menempel, dan ukuran", () => {
  it("A25 ke kanan hanya yang utuh di dalam, ke kiri semua yang tersentuh", () => {
    const w = withObjs(line("a", [0, 0], [1000, 0]), line("b", [500, 500], [800, 500]));
    const i = new Index(w), ids = (from: Pt, to: Pt) => i.box(from, to, 10).map((r) => r.id);
    expect(ids({ x: 100, y: -100 }, { x: 900, y: 600 })).toEqual(["b"]);
    expect(ids({ x: 900, y: -100 }, { x: 100, y: 600 }).sort()).toEqual(["a", "b"]);
    const panels = [{ visible: true, panels: [{ id: 1, x: 0, y: 0, w: 1000, h: 500 }] }], half = { x: -10, y: -10, w: 500, h: 600 };
    expect([modulesIn(panels, half, true), modulesIn(panels, half)]).toEqual([[], [1]]);
  });
  it("A30 setiap jenis titik tempel", () => {
    const w: World = { ...withObjs(line("a", [0, 0], [4000, 0]), line("b", [1000, -1000], [1000, 1000]), { id: "c", layer: "0", t: "circle", c: { x: 8000, y: 8000 }, r: 1000 }), modules: [{ x: 20000, y: 0, w: 2000, h: 1000 }], obstacles: [{ id: 1, x: 30000, y: 0, w: 1000, h: 1000, label: "x" }] };
    const i = new Index(w), at = (x: number, y: number, only: SnapKind[], from?: Pt) => i.snap({ x, y }, 100, new Set(only), from);
    expect(at(30, 30, ["end"])).toMatchObject({ kind: "end", at: { x: 0, y: 0 }, ref: { id: "a" }, i: 0 });
    expect(at(2030, 30, ["mid"])).toMatchObject({ kind: "mid", at: { x: 2000, y: 0 }, i: 0.5 });
    expect(at(1030, 30, ["int"])).toMatchObject({ kind: "int", at: { x: 1000, y: 0 } });
    expect(at(8020, 8010, ["centre"])).toMatchObject({ kind: "centre", at: { x: 8000, y: 8000 }, i: -1 });
    expect(at(3030, 40, ["perp"], { x: 3000, y: 3000 })).toMatchObject({ kind: "perp", at: { x: 3000, y: 0 } });
    expect(at(3000, 60, ["near"])).toMatchObject({ kind: "near", at: { x: 3000, y: 0 } });
    expect(at(21010, 20, ["mid"])!.at).toEqual({ x: 21000, y: 0 });
    expect(at(30990, 10, ["end"])!.at).toEqual({ x: 31000, y: 0 });
    expect(at(1010, 20, [...all])!.kind).toBe("int");
    expect(at(5000, 5000, [...all])).toBeNull();
  });
  it("A42 lapisan terkunci tidak bisa dipilih, yang tersembunyi tidak digambar", () => {
    const layer = { id: "L", name: "Kabel", color: 1, line: "dashed" as const, visible: true, locked: true };
    const w: World = { ...withObjs({ ...line("a", [0, 0], [1000, 0]), layer: "L" }), drawLayers: { L: layer } };
    expect(new Index(w).pick({ x: 500, y: 0 }, 10)).toBeNull();
    expect(new Index(w).snap({ x: 0, y: 0 }, 50, all)).not.toBeNull();
    expect(start("move", [{ k: "o", id: "a" }], { world: w } as Ctx).state!.sel).toEqual([]);
    const p = new Pen();
    emit(p, w);
    expect(p.ents[0]).toMatchObject({ l: "GAMBAR_PUTUS", as: { name: "Kabel", aci: 1 } });
    expect(toDxf(p.ents, p.view)).toContain("2\r\nKabel\r\n70\r\n0\r\n62\r\n1\r\n6\r\nGARIS_GAMBAR_PUTUS");
    const hidden = { ...w, drawLayers: { L: { ...layer, visible: false, locked: false } } };
    const q = new Pen();
    emit(q, hidden);
    expect(q.ents).toEqual([]);
    expect(new Index(hidden).snap({ x: 0, y: 0 }, 50, all)).toBeNull();
    const made = run(w, "line", [pt(0, 0), pt(10, 500)], [], { layer: "L" });
    expect(made.errors[0]).toMatch(/terkunci/);
  });
  it("A48 A49 ukuran pada sisi miring mengikuti objeknya", () => {
    const w = withObjs(line("a", [0, 0], [3000, 4000]));
    const end = (i: number, x: number, y: number): Ev => ({ type: "point", at: { x, y, ref: { k: "o", id: "a" }, i } });
    const r = run(w, "dim", [end(0, 0, 0), end(1, 3000, 4000), pt(3000, 0)]);
    const dim = r.objs.find((o) => o.t === "dim") as Extract<Obj, { t: "dim" }>;
    expect([dimGeom(dim, r.w).text, dim.mode]).toEqual(["5000", "aligned"]);
    const p = new Pen();
    emit(p, r.w);
    const cad = toDxf(p.ents, p.view).split("\r\n"), at = cad.indexOf("DIMENSION"), of = (code: string) => cad.slice(at).find((_, i, l) => i % 2 === 0 && l[i - 1] === code);
    expect([of("42"), Math.abs(Number(of("50")))]).toEqual(["5000", 53.13]);
    const longer = apply(r.w, { objects: { a: line("a", [0, 0], [6000, 8000]) } });
    expect(dimGeom(dim, longer).text).toBe("10000");
    expect(readDrawing(JSON.parse(JSON.stringify(longer))).drawObjects[dim.id]).toEqual(dim);
    // The object goes, the dimension stays where it was.
    const left = apply(longer, erase(longer, [{ k: "o", id: "a" }], gen));
    expect(dimGeom(left.drawObjects[dim.id] as typeof dim, left).text).toBe("10000");
    // On a roof edge too.
    const roofed = run({ ...empty(), segments: [seg(rectOf({ x: 0, y: 0 }, { x: 9000, y: 5000 }))] }, "dim", [{ type: "point", at: { x: 0, y: 0, ref: { k: "s", id: "s1" }, i: 0 } }, { type: "point", at: { x: 9000, y: 0, ref: { k: "s", id: "s1" }, i: 1 } }, pt(4000, -900)], [], { dimMode: "linear" });
    const d2 = roofed.objs[0] as typeof dim;
    expect([d2.mode, dimGeom(d2, roofed.w).text]).toEqual(["x", "9000"]);
    expect(dimGeom(d2, { ...roofed.w, segments: [seg(rectOf({ x: 0, y: 0 }, { x: 12000, y: 5000 }))] }).text).toBe("12000");
  });
  it("A48 jari-jari dan sudut", () => {
    const c = run(withObjs({ id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 600 }), "dim", [say("r"), pick("c"), pt(900, 0)]);
    expect(dimGeom(c.objs[1] as any, c.w).text).toBe("R 600");
    const a = run(empty(), "dim", [say("sudut"), pt(0, 0), pt(1000, 0), pt(1000, -1000), pt(500, -200)]);
    expect(dimGeom(a.objs[0] as any, a.w).text).toBe("45°");
  });
  it("A38 luas dan keliling objek yang diklik", () => {
    const r = run(withObjs({ ...line("a", [0, 0], [12000, 0], [12000, 6000], [0, 6000]), closed: true } as Obj), "area", [pick("a")]);
    expect(r.notes[0]).toBe("Luas 72 m², keliling 36 m");
  });
  it("A22 gagang: sudut penghalang mengubah ukuran, kuadran mengubah jari-jari", () => {
    const w: World = { ...withObjs({ id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 600 }), obstacles: [{ id: 1, x: 0, y: 0, w: 1000, h: 1000, label: "x" }] };
    const k = gripsOf(w, { k: "b", id: "1" })[2];
    expect(dragGrip(w, k, { x: 2500, y: 1500 })!.obstacles![0]).toMatchObject({ x: 0, y: 0, w: 2500, h: 1500 });
    expect((dragGrip(w, gripsOf(w, { k: "o", id: "c" })[1], { x: 900, y: 0 })!.objects!.c as any).r).toBe(900);
  });
});

describe("titik yang diketik", () => {
  it("menerima 0,0 dan 2,-3 sebagai titik pertama, dan 2,3 sesudahnya sebagai panjang", () => {
    expect(typedPoint("0,0", null)).toEqual({ x: 0, y: 0 });
    expect(typedPoint("2,-3", null)).toEqual({ x: 2000, y: 3000 });
    expect(typedPoint("2,3", { x: 0, y: 0 })).toBeNull();
    expect(typedPoint("2,-3", { x: 0, y: 0 })).toEqual({ x: 2000, y: 3000 });
  });
});

describe("lembar gambar dan kecepatan", () => {
  const s = seg(rectOf({ x: 0, y: 0 }, { x: 20000, y: 10000 }));
  const layout: any = { segments: [{ ...s, panels: fill(s, [], { obstacles: [], walkways: [] }, gen) }], obstacles: [], walkways: [], drawObjects: { t: { id: "t", layer: "0", t: "text", at: { x: 1000, y: 14000 }, text: "Catatan lapangan", h: 2.5 } } };
  it("A45 catatan tampil di PV-001, dan proyek tanpa gambar tidak berubah", () => {
    const d: any = { panels: layout.segments[0].panels, roofPanels: layout.segments[0].panels, segments: [], ground: false, solution: null };
    const sheet = (l: any) => { const plan = planOf(d, l)!, p = new Pen(planView(plan, "layout", { x: 0, y: 0, w: 280, h: 200 })); drawPlan(p, plan, "layout", { north: 0 }); return p.ents; };
    const ents = sheet(layout), note = ents.find((e) => e.k === "text" && e.t === "Catatan lapangan") as any;
    expect(note.h).toBe(2.5);
    expect(note.y).toBeLessThan(200);
    expect(sheet({ ...layout, drawObjects: {} })).toEqual(sheet({ segments: layout.segments, obstacles: [], walkways: [] }));
    expect(worldOf({ segments: [] } as any).drawObjects).toEqual({});
  });
  it("3.000 modul dan 2.000 objek: menempel dan memilih di bawah satu bingkai", () => {
    const modules = Array.from({ length: 3000 }, (_, i) => ({ x: (i % 60) * 2300, y: Math.floor(i / 60) * 1150, w: 2278, h: 1134 }));
    const objs = Array.from({ length: 2000 }, (_, i): Obj => (i % 4 === 0 ? { id: `o${i}`, layer: "0", t: "circle", c: { x: (i % 50) * 2700, y: 60000 + Math.floor(i / 50) * 1300 }, r: 400 } : line(`o${i}`, [(i % 50) * 2700, Math.floor(i / 50) * 1400], [(i % 50) * 2700 + 2000, Math.floor(i / 50) * 1400 + 300])));
    const w: World = { ...withObjs(...objs), modules };
    let t = performance.now();
    const index = new Index(w);
    const built = performance.now() - t;
    t = performance.now();
    for (let i = 0; i < 300; i++) { const p = { x: (i * 457) % 130000, y: (i * 311) % 100000 }; index.snap(p, 100, all, { x: 0, y: 0 }); index.pick(p, 10); }
    const each = (performance.now() - t) / 300;
    console.info(`indeks ${built.toFixed(0)} ms, tempel + pilih ${each.toFixed(2)} ms per gerak`);
    expect(built).toBeLessThan(2000);
    expect(each).toBeLessThan(16);
  }, 20000);
});
