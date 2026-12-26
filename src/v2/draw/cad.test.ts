// The CAD commands of the parity list, each used the way a person uses it.
import { describe, expect, it } from "vitest";
import { generatePanelsForSegment as gen } from "../../PVLayout";
import { toDxf } from "../cad/dxfOut";
import { Pen } from "../cad/pen";
import { endEdit, packBlocks, readBlocks, stamp, startEdit } from "./blocks";
import { paintOf } from "../cad/pen";
import { sheetScale } from "./anno";
import { arcOf, bulgeThrough, midOf, tangentBulge } from "./arcs";
import { emit } from "./emit";
import { dist } from "./geom";
import { dragGrip, gripsOf } from "./grips";
import { dimGeom, ringOf } from "./items";
import { dimText, tableRows, textHeight } from "./looks";
import { decode, encode } from "../issue/store";
import { patchDrawing, readDrawing, type Obj, type Pt, type Ref, type World } from "./model";
import { fence, groups, lasso, similar } from "./select";
import { Index } from "./snap";
import { start, step, type Cmd, type Ctx, type Ev, type State } from "./tools";
import { hold, onGrid, track } from "./track";
import { typedLetter } from "./typing";

const empty = (): World => ({ ...readDrawing(null), segments: [], obstacles: [], walkways: [], modules: [], north: 0 });
const apply = (w: World, c: any): World => ({ ...w, ...patchDrawing(w, c), ...(c.segments && { segments: c.segments }), ...(c.obstacles && { obstacles: c.obstacles }) });
const pt = (x: number, y: number): Ev => ({ type: "point", at: { x, y } });
const say = (s: string): Ev => ({ type: "text", s });
const enter: Ev = { type: "enter" };
const pick = (id: string, x = 0, y = 0): Ev => ({ type: "pick", ref: { k: "o", id }, at: { x, y } });
const o = (id: string): Ref => ({ k: "o", id });
const line = (id: string, ...pts: Array<[number, number]>): Obj => ({ id, layer: "0", t: "line", pts: pts.map(([x, y]) => ({ x, y })) });
const withObjs = (...list: Obj[]): World => ({ ...empty(), drawObjects: Object.fromEntries(list.map((x) => [x.id, x])) });

function run(w: World, cmd: Cmd, events: Ev[], sel: Ref[] = [], extra: Partial<Ctx> = {}) {
  const ctx = (): Ctx => ({ world: w, generate: gen, layer: "0", px: 10, symbol: "sym-arah", pattern: "miring", spacing: 250, textH: 2.5, dimMode: "aligned", ...extra });
  let out = start(cmd, sel, ctx()), state: State | null = out.state;
  const errors: string[] = [], changes: any[] = [];
  const take = () => { if (out.error) errors.push(out.error); if (out.change) { changes.push(out.change); w = apply(w, out.change); } state = out.state; };
  take();
  for (const e of events) { expect(state, `perintah sudah selesai sebelum ${JSON.stringify(e)}`).not.toBeNull(); out = step(state!, e, ctx()); take(); }
  return { w, state: state as State | null, errors, changes, objs: Object.values(w.drawObjects) };
}
const dxfOf = (w: World) => { const p = new Pen({ scale: 1, px: 0, py: 0, mx: 0, my: 0 }); emit(p, w); return { ents: p.ents, dxf: toDxf(p.ents, p.view) }; };
/** Group codes of the first entity of a kind. */
const entity = (dxf: string, kind: string) => { const body = dxf.slice(dxf.indexOf("ENTITIES")), found = body.split(/\r\n0\r\n(?=[A-Z])/).find((part) => part.startsWith(`${kind}\r\n`)); return (found ?? "").replace(/\r\n/g, "|") + "|"; };

describe("A10 skala", () => {
  it("dua titik acuan lalu panjang yang benar, satu perubahan", () => {
    const r = run(withObjs(line("a", [0, 0], [2000, 0])), "scale", [pt(0, 0), say("r"), pt(0, 0), pt(2000, 0), say("5")], [o("a")]);
    expect((r.objs[0] as any).pts).toEqual([{ x: 0, y: 0 }, { x: 5000, y: 0 }]);
    expect(r.changes).toHaveLength(1);
  });
  it("faktor diketik; atap tidak ikut diskalakan", () => {
    const w = withObjs({ id: "c", layer: "0", t: "circle", c: { x: 1000, y: 0 }, r: 100 });
    w.obstacles = [{ id: 1, x: 0, y: 0, w: 100, h: 100 } as any];
    const r = run(w, "scale", [pt(0, 0), say("2")], [o("c"), { k: "b", id: "1" }]);
    expect(r.objs[0]).toMatchObject({ c: { x: 2000, y: 0 }, r: 200 });
    expect(r.w.obstacles).toBe(w.obstacles);
  });
});

describe("A23 luruskan dua pasang titik", () => {
  it("geser dan putar; dengan ubah ukuran kedua pasang bertemu dalam 1 mm", () => {
    const w = withObjs(line("a", [0, 0], [1000, 0]));
    const r = run(w, "align", [pt(0, 0), pt(5000, 5000), pt(1000, 0), pt(5000, 7000), say("y")], [o("a")]);
    const p = (r.objs[0] as any).pts as Pt[];
    expect(dist(p[0], { x: 5000, y: 5000 })).toBeLessThan(1);
    expect(dist(p[1], { x: 5000, y: 7000 })).toBeLessThan(1);
    const rigid = run(w, "align", [pt(0, 0), pt(5000, 5000), pt(1000, 0), pt(5000, 7000), enter], [o("a")]);
    expect(dist((rigid.objs[0] as any).pts[1], { x: 5000, y: 6000 })).toBeLessThan(1);
  });
});

describe("A28 A27 memilih banyak", () => {
  const w = () => ({ ...withObjs(line("a", [0, 0], [1000, 0]), line("b", [0, 500], [1000, 500]), { id: "c", layer: "0", t: "circle", c: { x: 5000, y: 0 }, r: 100 }), obstacles: [{ id: 1, x: 0, y: 2000, w: 500, h: 500 }, { id: 2, x: 1000, y: 2000, w: 500, h: 500, heightM: 1 }, { id: 3, x: 2000, y: 2000, w: 500, h: 500 }] as any, modules: [{ id: 7, x: 0, y: 4000, w: 1000, h: 2000 }, { id: 8, x: 1100, y: 4000, w: 1000, h: 2000 }] as any });
  it("penghalang tanpa tinggi, dan yang serupa", () => {
    expect(groups(w()).find((g) => g.key === "b0")!.refs.map((r) => r.id)).toEqual(["1", "3"]);
    expect(similar(w(), [o("a")]).map((r) => r.id).sort()).toEqual(["a", "b"]);
  });
  it("garis potong mengambil modul yang dilewati, laso yang di dalamnya", () => {
    expect(fence(w(), [{ x: 500, y: 3000 }, { x: 500, y: 7000 }]).modules).toEqual([7]);
    const inside = lasso(w(), [{ x: -100, y: -100 }, { x: 1200, y: -100 }, { x: 1200, y: 600 }, { x: -100, y: 600 }]);
    expect(inside.refs.map((r) => r.id).sort()).toEqual(["a", "b"]);
    const r = run(w(), "fence", [pt(500, -100), pt(500, 7000), enter]);
    expect(r.changes[0].modules).toEqual([7]);
  });
});

describe("A53 tabel", () => {
  it("3x4 disisipkan, selnya diisi, keluar sebagai garis dan teks", () => {
    const r = run(empty(), "table", [say("3x4"), pt(0, 0)]);
    const t = r.objs[0] as Extract<Obj, { t: "table" }>;
    expect([t.rows.length, t.rows[0].length]).toEqual([4, 3]);
    t.rows[1][2] = "580 Wp";
    const { ents, dxf } = dxfOf(r.w);
    expect(ents.filter((e) => e.k === "line")).toHaveLength(5 + 4);
    expect(dxf).toContain("580 Wp");
    expect(new Index(r.w).pick({ x: 100, y: 100 }, 10)).toEqual(o(t.id));
  });
});

describe("A46 A51 gaya teks dan ukuran", () => {
  const dim: Obj = { id: "d", layer: "0", t: "dim", mode: "aligned", a: { x: 0, y: 0 }, b: { x: 5250, y: 0 }, at: { x: 0, y: -600 }, style: "u" };
  it("tinggi gaya teks berlaku untuk semua catatan", () => {
    const w = { ...empty(), drawStyles: { t: { id: "t", name: "Catatan", kind: "text" as const, h: 5 } } };
    expect(textHeight({ h: 2.5, style: "t" }, w, 100)).toBe(5);
    expect(textHeight({ h: 2.5, style: "hilang" }, w, 100)).toBe(2.5);
  });
  it("presisi dan satuan dari gaya, angka yang digeser tetap dimensi CAD", () => {
    const w = { ...withObjs(dim), drawStyles: { u: { id: "u", name: "Meter", kind: "dim" as const, h: 3, dp: 2, unit: "m" as const, tick: "panah" as const } } };
    expect(dimGeom(dim as any, w).text).toBe("5,25");
    expect(dimText("aligned", 5250, { h: 2.5, dp: undefined, unit: "mm", tick: "miring" })).toBe("5250");
    const grip = gripsOf(w, o("d")).find((g) => g.key === "txt")!;
    const moved = apply(w, dragGrip(w, grip, { x: 100, y: -2000 })!);
    expect(dimGeom(moved.drawObjects.d as any, moved).textAt).toEqual({ x: 100, y: -2000 });
    const { dxf } = dxfOf(moved);
    expect(entity(dxf, "DIMENSION")).toContain("|70|160|");
    expect(dxf.replace(/\r\n/g, "|")).toContain("|144|0.001|");
    expect(entity(dxf, "DIMENSION")).toContain("|1||");
  });
});

describe("A04 polyline berbusur dan berlebar", () => {
  it("garis-busur-garis jadi satu benda dengan kode 42 dan 43", () => {
    const r = run(empty(), "pline", [say("w 0,1"), pt(0, 0), pt(1000, 0), say("a"), pt(1000, -1000), say("l"), pt(0, -1000), enter]);
    const l = r.objs[0] as Extract<Obj, { t: "line" }>;
    expect(l.width).toBe(100);
    // Heading east, turning to the north on screen is counter-clockwise: a half circle of bulge 1.
    expect(l.bulge!.map((b) => Math.round(b * 1000) / 1000)).toEqual([0, 1, 0]);
    expect(midOf(l.pts[1], l.pts[2], l.bulge![1])).toEqual({ x: expect.closeTo(1500, 3), y: expect.closeTo(-500, 3) });
    const dxf = entity(dxfOf(r.w).dxf, "LWPOLYLINE");
    expect(dxf).toContain("|43|100|");
    expect(dxf).toContain("|42|1|");
    expect(readDrawing(JSON.parse(JSON.stringify(r.w))).drawObjects).toEqual(JSON.parse(JSON.stringify(r.w.drawObjects)));
  });
  it("lengkung: rumus, cermin, dan pecah jadi busur", () => {
    const a = { x: 0, y: 0 }, b = { x: 1000, y: 0 };
    expect(tangentBulge(a, { x: 1000, y: 1000 }, 0)).toBeCloseTo(-Math.tan(Math.PI / 8));
    expect(bulgeThrough(a, midOf(a, b, 0.4), b)).toBeCloseTo(0.4);
    expect(arcOf(a, b, 1).r).toBeCloseTo(500);
    const bent: Obj = { id: "p", layer: "0", t: "line", pts: [a, b], bulge: [1] };
    const m = run(withObjs(bent), "mirror", [pt(0, 0), pt(1000, 0), say("y")], [o("p")]);
    expect((m.objs[0] as any).bulge).toEqual([-1]);
    const x = run(withObjs(bent), "explode", [], [o("p")]);
    expect(x.objs[0]).toMatchObject({ t: "arc", r: expect.closeTo(500, 1), sweep: expect.closeTo(180, 1) });
    // And joined back with a line it is a bent polyline again.
    const j = run(withObjs(x.objs[0], line("l", [1000, 0], [2000, 0])), "join", [], [o(x.objs[0].id), o("l")]);
    expect((j.objs[0] as any).bulge.filter(Boolean)).toHaveLength(1);
    expect(ringOf(withObjs({ ...bent, pts: [a, b], closed: true, bulge: [1, 0] } as Obj), o("p"))!.length).toBeGreaterThan(10);
  });
});

describe("A06 urutan dan penutup", () => {
  it("penutup jadi WIPEOUT, arsiran dikirim ke belakang keluar lebih dulu", () => {
    const hatch: Obj = { id: "h", layer: "0", t: "hatch", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], pattern: "penuh", spacing: 100, z: -1 };
    const r = run(withObjs(line("a", [0, 0], [2000, 2000]), hatch), "wipeout", [pt(0, 0), pt(500, 0), pt(500, 500), enter]);
    const { ents, dxf } = dxfOf(r.w);
    expect(ents.map((e) => (e.k === "area" ? (e.wipe ? "mask" : "fill") : "line"))).toEqual(["fill", "line", "mask"]);
    expect(dxf.indexOf("\r\n0\r\nHATCH\r\n")).toBeLessThan(dxf.indexOf("\r\n0\r\nLINE\r\n"));
    expect(entity(dxf, "WIPEOUT")).toContain("|91|4|14|-0.5|24|-0.5|14|0.5|24|-0.5|14|0.5|24|0.5|");
    expect(dxf).toContain("AcDbWipeout");
  });
});

describe("A19 putus, chamfer, ubah panjang", () => {
  it("putus di dua titik menghasilkan dua garis", () => {
    const r = run(withObjs(line("a", [0, 0], [5000, 0])), "break", [pick("a", 1000, 0), pt(3000, 0)]);
    expect(r.objs.map((x: any) => x.pts.map((p: Pt) => p.x))).toEqual([[0, 1000], [3000, 5000]]);
    const c = run(withObjs({ id: "c", layer: "0", t: "circle", c: { x: 0, y: 0 }, r: 1000 }), "break", [pick("c", 1000, 0), pt(0, 1000)]);
    expect(c.objs[0]).toMatchObject({ t: "arc", a0: 0, sweep: 90 });
  });
  it("chamfer 0,5 m dan panjang ditambah", () => {
    const r = run(withObjs(line("a", [0, 0], [3000, 0]), line("b", [0, 0], [0, 3000])), "chamfer", [say("d 0,5"), pick("a", 2000, 0), pick("b", 0, 2000)]);
    expect(r.objs).toHaveLength(3);
    expect((r.objs[2] as any).pts).toEqual([{ x: 500, y: 0 }, { x: 0, y: 500 }]);
    const l = run(withObjs(line("a", [0, 0], [3000, 0])), "lengthen", [say("+0,5"), pick("a", 2900, 0), say("")].slice(0, 2));
    expect((l.objs[0] as any).pts[1]).toEqual({ x: 3500, y: 0 });
    const t = run(withObjs(line("a", [0, 0], [3000, 0])), "lengthen", [say("t 2"), pick("a", 10, 0)]);
    expect((t.objs[0] as any).pts).toEqual([{ x: 1000, y: 0 }, { x: 3000, y: 0 }]);
  });
});

describe("A33 A37 garis pandu dan kisi", () => {
  it("di atap miring 17 derajat garis pandu mengikuti sumbu atap", () => {
    const a = (17 * Math.PI) / 180, end = { x: Math.round(5000 * Math.cos(a)), y: Math.round(5000 * Math.sin(a)) };
    const w = withObjs(line("a", [0, 0], [end.x, end.y]));
    const held = hold(new Index(w), { x: 0, y: 0 });
    expect(held.dirs.map(Math.round)).toEqual([0, 90, 17, 107]);
    const near = { x: 8000 * Math.cos(a) + 20, y: 8000 * Math.sin(a) - 20 };
    const hit = track(near, [held], 100)!;
    expect(Math.atan2(hit.at.y, hit.at.x) * (180 / Math.PI)).toBeCloseTo(17, 1);
    expect(onGrid({ x: 149, y: 251 }, 100)).toEqual({ x: 100, y: 300 });
  });
});

describe("A39 huruf di kanvas", () => {
  it("huruf biasa membuka kotak perintah, huruf alat tetap memilih alat, dua huruf cepat jadi perintah", () => {
    expect(typedLetter({ key: "l" }, true, false, 10_000)).toBe("l");
    expect(typedLetter({ key: "r" }, true, false, 20_000)).toBeNull();
    expect(typedLetter({ key: "o" }, false, false, 20_200)).toBe("ro");
    expect(typedLetter({ key: "m" }, true, false, 30_000)).toBeNull();
    expect(typedLetter({ key: "c" }, true, false, 31_000)).toBe("c");
    expect(typedLetter({ key: "c" }, false, false, 40_000)).toBeNull();
    // While drawing, the letters printed on the buttons are what they do.
    for (const key of ["m", "h", "f", "r"]) expect(typedLetter({ key }, true, true, 50_000)).toBe(key);
    expect(typedLetter({ key: "v" }, true, true, 60_000)).toBeNull();
    expect(typedLetter({ key: "m" }, false, true, 70_000)).toBeNull();
  });
});

describe("A56 isian simbol", () => {
  it("simbol berisian masuk daftar, dan tabelnya ikut berubah", () => {
    const sym = (id: string, tag: string): Obj => ({ id, layer: "0", t: "insert", block: "sym-arah", at: { x: 0, y: 0 }, rot: 0, scale: 1, attrs: { TAG: tag } });
    const r = run(withObjs(sym("a", "MCB-1"), sym("b", "MCB-1"), sym("c", "MCB-2")), "schedule", [pt(9000, 0)]);
    const t = r.objs.find((x) => x.t === "table") as Extract<Obj, { t: "table" }>;
    expect(tableRows(t, r.w).map((row) => row.slice(1))).toEqual([["TAG", "Jumlah"], ["MCB-1", "2"], ["MCB-2", "1"]]);
    expect(dxfOf(r.w).dxf).toContain("MCB-2");
    const more = run(r.w, "insert", [pt(100, 100)]);
    expect((more.objs.at(-1) as any).attrs).toEqual({ TAG: "" });
    expect(run(empty(), "schedule", []).errors).toHaveLength(1);
  });
});

describe("tebal dan jenis garis", () => {
  it("per objek dan per lapisan sampai ke DXF", () => {
    const w = { ...withObjs(line("a", [0, 0], [1000, 0]), { ...line("b", [0, 500], [1000, 500]), line: "dashed", weight: 0.7 } as Obj), drawLayers: { "0": { id: "0", name: "Gambar", color: 7, line: "solid" as const, weight: 0.5, visible: true, locked: false } } };
    const { ents, dxf } = dxfOf(w);
    expect(ents.map((e) => [e.l, e.w])).toEqual([["GAMBAR", 0.5], ["GAMBAR_PUTUS", 0.7]]);
    const flat = dxf.replace(/\r\n/g, "|");
    expect(flat).toContain("|370|50|");
    expect(flat).toContain("|6|GARIS_GAMBAR_PUTUS|370|70|");
  });
});

describe("ribuan objek", () => {
  it("memilih, menyaring dan mengeluarkan 5.000 garis tetap cepat", () => {
    const w = withObjs(...Array.from({ length: 5000 }, (_, i) => line(`l${i}`, [i * 100, 0], [i * 100, 1000])));
    const from = performance.now();
    expect(fence(w, [{ x: -10, y: 500 }, { x: 1e6, y: 500 }]).refs).toHaveLength(5000);
    expect(groups(w)).toHaveLength(2);
    expect(dxfOf(w).ents).toHaveLength(5000);
    expect(performance.now() - from).toBeLessThan(5000);
  });
});

describe("revisi terbit", () => {
  it("menyimpan lebar garis, busur, penutup dan presisi ukuran", () => {
    const w = withObjs({ id: "p", layer: "0", t: "line", pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }], bulge: [1], width: 50 }, { id: "w", layer: "0", t: "wipe", pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] }, { id: "d", layer: "0", t: "dim", mode: "aligned", a: { x: 0, y: 0 }, b: { x: 1000, y: 0 }, at: { x: 0, y: -500 }, unit: "m", dp: 2 });
    const ents = dxfOf(w).ents, back = decode(JSON.parse(JSON.stringify(encode(ents))));
    expect(back.map((e) => [e.w, e.wide, (e as any).wipe, (e as any).raw?.bulge, (e as any).dim?.dp])).toEqual(ents.map((e) => [e.w, e.wide, (e as any).wipe, (e as any).raw?.bulge, (e as any).dim?.dp]));
  });
});

describe("A55 isi simbol sendiri", () => {
  const block = { id: "blk", name: "Kotak", objects: [{ id: "a", layer: "0", t: "line" as const, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }, { id: "c", layer: "0", t: "circle" as const, c: { x: 0, y: 0 }, r: 50 }] };
  const ins = (id: string, x: number, rot = 0, scale = 1) => ({ id, layer: "0", t: "insert" as const, block: "blk", at: { x, y: 0 }, rot, scale });
  const apply = (w: World, c: any): World => ({ ...w, ...patchDrawing(w, c) });
  const start = (): World => ({ ...withObjs(ins("i", 1000, 90, 2), ins("j", 5000)), drawBlocks: { blk: block } });
  it("diubah di tempat, semua salinan ikut, yang dibuka kembali ke tempatnya", () => {
    let w = start();
    w = apply(w, startEdit(w, w.drawObjects.i as any));
    const parts = Object.values(w.drawObjects).filter((o) => o.part);
    expect(parts).toHaveLength(2);
    expect((parts.find((o) => o.t === "circle") as any).r).toBe(100);
    // A new line drawn while it is open belongs to the symbol.
    w = apply(w, stamp(w, { objects: { n: { id: "n", layer: "0", t: "line", pts: [{ x: 1000, y: 0 }, { x: 1000, y: 400 }] } } }));
    w = apply(w, endEdit(w, true));
    expect(Object.keys(w.drawObjects).sort()).toEqual(["i", "j"]);
    expect(w.drawObjects.i).toEqual(ins("i", 1000, 90, 2));
    expect(w.drawBlocks.blk.objects).toHaveLength(3);
    expect((w.drawBlocks.blk.objects.find((o) => o.t === "circle") as any).r).toBe(50);
    expect((w.drawBlocks.blk.objects.at(-1) as any).pts).toEqual([{ x: 0, y: 0 }, { x: 200, y: 0 }]);
  });
  it("batal tidak mengubah apa pun, dan bentuk tersimpan tetap sah", () => {
    let w = start();
    w = apply(w, startEdit(w, w.drawObjects.i as any));
    expect(readDrawing(JSON.parse(JSON.stringify(w))).drawObjects).toEqual(JSON.parse(JSON.stringify(w.drawObjects)));
    w = apply(w, endEdit(w, false));
    expect(w.drawBlocks.blk).toBe(block);
    expect(w.drawObjects).toEqual(start().drawObjects);
  });
  it("dibawa ke proyek lain lewat berkas", () => {
    const file = packBlocks({ blk: block });
    expect(readBlocks(file, {})).toMatchObject({ added: 1, replaced: 0 });
    const got = readBlocks(file, { lain: { id: "lain", name: "kotak", objects: [] } }) as any;
    expect(Object.keys(got.blocks)).toEqual(["lain"]);
    expect(readBlocks("bukan", {})).toHaveProperty("why");
  });
});

describe("A43 warna per objek", () => {
  it("sampai ke lembar, DXF (kode 62) dan revisi; tanpa warna tetap ikut lapisan", () => {
    const w = withObjs({ id: "a", layer: "0", t: "line", color: 1, pts: [{ x: 0, y: 0 }, { x: 1000, y: 0 }] }, { id: "b", layer: "0", t: "line", pts: [{ x: 0, y: 500 }, { x: 1000, y: 500 }] });
    const { ents, dxf } = dxfOf(w);
    expect(ents.map((e) => e.aci)).toEqual([1, undefined]);
    const lines = dxf.slice(dxf.indexOf("ENTITIES")).split(/\r\n0\r\n(?=[A-Z])/).filter((part) => part.startsWith("LINE\r\n")).map((part) => part.replace(/\r\n/g, "|"));
    expect(lines.map((l) => l.includes("|62|1|"))).toEqual([true, false]);
    expect(decode(encode(ents)).map((e) => e.aci)).toEqual([1, undefined]);
    expect([paintOf("GAMBAR", true, 1), paintOf("GAMBAR", false, 1), paintOf("GAMBAR", true, 7)]).toEqual(["#c00000", "#111111", "#111111"]);
  });
});

describe("tulisan di kanvas sebesar di lembar", () => {
  const roof = (side: number): World => ({ ...empty(), segments: [{ polygon: [{ x: 0, y: 0 }, { x: side, y: 0 }, { x: side, y: side * 0.6 }], panels: [] } as any] });
  it("skalanya ikut ukuran proyek, kertas, dan pilihan orang", () => {
    expect(sheetScale(empty())).toBe(100);
    expect(sheetScale(roof(20_000))).toBeLessThan(sheetScale(roof(200_000)));
    expect(sheetScale(roof(200_000), { paper: "A1" })).toBeLessThan(sheetScale(roof(200_000)));
    expect(sheetScale(roof(20_000), { scale: 500 })).toBe(500);
  });
});
