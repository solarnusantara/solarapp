import { describe, expect, it } from "vitest";
import { generatePanelsForSegment as gen, type FieldSegment, type Obstacle } from "../PVLayout";
import { stringPlan } from "../v2/cad/strings";
import { arrangements } from "../v2/arrangements";
import { fill, follow, isUntouched } from "../v2/draft";
import { blocks, guardOf, sides } from "../v2/roof/rules";
import { AISLE_PRESETS, NO_AISLES, STANDARD, blockOf, standardOf } from "./aisles";

const box = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
const seg = (more: Partial<FieldSegment> = {}): FieldSegment => ({ id: "a", name: "Segmen A", color: "", polygon: box(100000, 36800), orientation: "portrait", tilt: 0, azimuth: 0, gap: 20, setback: 500, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, panels: [], visible: true, ...STANDARD, ...more }) as FieldSegment;
const none = { obstacles: [], walkways: [] };

describe("jalur antar blok", () => {
  it("membagi atap di kedua arah tanpa blok yang lewat batas", () => {
    const made = gen(seg()), groups = blocks(made, 600);
    expect(groups.length).toBe(4 * 7);
    for (const g of groups) { const { box: b } = sides(g); expect(b.x1 - b.x0).toBeLessThanOrEqual(25001); expect(b.y1 - b.y0).toBeLessThanOrEqual(5001); }
    // 13 rows in blocks of two leave one single row; every block is equally long.
    expect(new Set(groups.map((g) => g.length))).toEqual(new Set([42, 21]));
    expect(made.length).toBeLessThan(gen(seg(NO_AISLES)).length);
  });
  it("tanpa jalur sama dengan proyek lama, dan atap kecil tidak dipotong", () => {
    const { blockXMm: _a, blockYMm: _b, aisleXMm: _c, aisleYMm: _d, ...old } = seg();
    const at = (s: FieldSegment) => gen(s).map(({ id: _id, ...p }) => p);
    expect(at(seg(NO_AISLES))).toEqual(at(old as FieldSegment));
    expect(blocks(gen(seg({ polygon: box(20000, 6000) })), 600).length).toBe(1);
  });
  it("berlaku juga untuk baris yang diputar", () => {
    const p = box(60000, 25000).map((q) => ({ x: Math.round(q.x * Math.cos(0.4) - q.y * Math.sin(0.4)), y: Math.round(q.x * Math.sin(0.4) + q.y * Math.cos(0.4)) }));
    const made = gen(seg({ polygon: p, rotation: (0.4 * 180) / Math.PI }));
    expect(new Set(blockOf(STANDARD, made)).size).toBe(blocks(made, 590).length);
    expect(blocks(made, 590).length).toBeGreaterThan(8);
  });
  it("tidak menambah jalur di antara meja yang sudah berjarak", () => {
    const rows = { tableRows: 2, rowSpacing: 1500 }, ys = (s: FieldSegment) => [...new Set(gen(s).map((p) => p.y))];
    expect(ys(seg(rows))).toEqual(ys(seg({ ...rows, ...NO_AISLES })));
  });
  it("menggeser jalur ke skylight, dan tidak pernah memuat lebih sedikit", () => {
    const strip: Obstacle = { id: 1, x: 37000, y: 0, w: 200, h: 36800, label: "Skylight", type: "skylight" }, s = seg({ polygon: box(88000, 36800) }), even = gen(s), made = gen(s, [strip]);
    const evenLeft = even.filter((p) => p.x >= 37200 || p.x + p.w <= 37000).length;
    expect(made.length).toBeGreaterThan(evenLeft);
  });
  it("menaruh jalur di atas gording kalau tidak mengurangi modul", () => {
    const s = seg({ polygon: box(60000, 37600) }), layout = { segments: [s], settings: { siteData: { purlinDir: "Melintang kemiringan", purlinPitchMm: 1200, purlinFirstMm: 300 } } } as any;
    const ys = Array.from({ length: 40 }, (_, i) => 300 + i * 1200), guard = guardOf(layout, "a"), made = gen(s, [], [], guard), rows = [...new Set(made.map((p) => p.y))].sort((a, b) => a - b);
    const gaps = (r: number[]) => r.slice(1).flatMap((y, i) => (y - r[i] - 2382 > 300 ? [[r[i] + 2382, y]] : [])), on = (r: number[]) => gaps(r).filter(([a, b]) => ys.some((v) => v >= a + 99 && v <= b - 99) || ys.some((v) => 37600 - v >= a + 99 && 37600 - v <= b - 99)).length;
    expect(guard.purlins?.length).toBeGreaterThan(20);
    const before = gen(s);
    expect(made.length).toBe(before.length);
    expect(on(rows)).toBeGreaterThan(on([...new Set(before.map((p) => p.y))].sort((a, b) => a - b)));
    // Filled before the survey, it still counts as untouched and follows the roof.
    expect(isUntouched({ ...s, panels: before }, [], none, (x) => gen(x, [], [], guard))).toBe(true);
  });
  it("memakai jalur aturan kebakaran proyek kalau itu lebih lebar", () => {
    const s = seg({ polygon: box(100000, 90000) }), layout = { segments: [s], settings: { rules: { maxArrayM: 46, maxWidthM: 46, pathM: 1.2 } } } as any, made = gen(s, [], [], guardOf(layout, "a"));
    for (const g of blocks(made, 1200)) expect(sides(g).long).toBeLessThanOrEqual(46001);
  });
  it("tidak memasang modul di atas talang", () => {
    const layout = { segments: [seg()], roofLines: { t: { kind: "gutter", points: [{ x: 0, y: 18000 }, { x: 100000, y: 18000 }] } } } as any;
    expect(gen(seg(), [], [], guardOf(layout, "a")).some((p) => p.y < 18000 && p.y + p.h > 18000)).toBe(false);
  });
  it("mengikuti atap yang ditarik", () => {
    const g = (s: FieldSegment) => gen(s), a = { ...seg(), panels: fill(seg(), [], none, g) }, r = follow(a, { ...a, polygon: box(60000, 20000) }, [], none, none, g);
    expect(r.kept).toBe(false);
    expect(blocks(r.segment.panels, 600).length).toBe(3 * 4);
  });
  it("standar proyek mengalahkan bawaan, dan array di tanah tidak dibagi", () => {
    expect(standardOf({})).toEqual(STANDARD);
    expect(standardOf({ aisles: AISLE_PRESETS[1] }).aisleXMm).toBe(1500);
    expect(standardOf({ system: "Ground-mounted", aisles: STANDARD })).toEqual(NO_AISLES);
  });
  it("cepat di atap besar dengan banyak penghalang", () => {
    const many = Array.from({ length: 60 }, (_, i): Obstacle => ({ id: i, x: (i % 10) * 16000 + 3000, y: Math.floor(i / 10) * 15000 + 4000, w: 900, h: 900, label: "x" }));
    const t = performance.now(); expect(gen(seg({ polygon: box(170000, 95000) }), many).length).toBeGreaterThan(3000);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe("string mengikuti blok", () => {
  const crossing = (part: boolean) => {
    const s = seg({ polygon: box(52000, 11600) }), made = gen(s), at = blockOf(s, made)!;
    const plan = stringPlan(made.map((p, i) => ({ ...p, inverter: 0, block: 0, side: 0, ...(part && { part: at[i] }) })), [{ index: 0, slots: Array.from({ length: Math.floor(made.length / 14) }, () => ({ mppt: 1, side: null, modules: 14 })) }] as any, 14);
    expect(new Set(plan.strings.flatMap((x) => x.at)).size).toBe(plan.strings.length * 14);
    return plan.strings.filter((x) => new Set(x.at.map((i) => at[i])).size > 1).length;
  };
  it("lebih jarang menyeberang jalur", () => { const now = crossing(true), was = crossing(false); console.log("string menyeberang jalur:", was, "->", now); expect(now).toBeLessThan(was); });
});

describe("bandingkan susunan", () => {
  it("memberi paling banyak tiga, terbesar dulu, dengan batas blok yang sama", () => {
    const list = arrangements(seg(), (s) => gen(s));
    expect(list.length).toBe(3);
    expect(list.some((a) => a.now)).toBe(true);
    expect(list.every((a) => [a.patch.blockXMm, a.patch.blockYMm].sort().join() === [25000, 5000].sort().join())).toBe(true);
    console.log(list.map((a) => `${a.label} ${a.modules}`).join(" | "));
  });
});
