import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDxf } from "../dxf";
import { layoutDxf, type LayoutParts } from "../drawings";
import type { Obj, World } from "../draw/model";
import { compare } from "../underlay/dxfBack";

const obj = (id: string, o: object) => ({ id, layer: "0", ...o }) as Obj;
const world = (): World => ({
  drawLayers: {}, drawStyles: {}, segments: [], obstacles: [], walkways: [], modules: [], north: 0,
  drawBlocks: { "blk-1": { id: "blk-1", name: "Kotak sambung", objects: [obj("a", { t: "line", pts: [{ x: 0, y: 0 }, { x: 800, y: 0 }, { x: 800, y: 500 }], closed: true }), obj("b", { t: "arc", c: { x: 400, y: 0 }, r: 200, a0: 180, sweep: 180 })] } },
  drawObjects: Object.fromEntries([
    obj("arc1", { t: "arc", c: { x: 2000, y: 2000 }, r: 1000, a0: 0, sweep: 90 }),
    obj("pl1", { t: "line", pts: [{ x: 0, y: 5000 }, { x: 3000, y: 5000 }, { x: 3000, y: 7000 }], bulge: [0.5, 0] }),
    obj("ld1", { t: "leader", pts: [{ x: 5000, y: 5000 }, { x: 7000, y: 4000 }], text: "Talang lama\nganti dulu", h: 2.5 }),
    obj("tx1", { t: "text", at: { x: 0, y: 9000 }, text: "Catatan {satu}\nbaris dua", h: 3 }),
    obj("s1", { t: "insert", block: "sym-inverter", at: { x: 9000, y: 2000 }, rot: 0, scale: 1, attrs: { nama: "INV-1", daya: "100 kW" } }),
    obj("s2", { t: "insert", block: "sym-inverter", at: { x: 11000, y: 2000 }, rot: 90, scale: 2, attrs: { nama: "INV-2" } }),
    obj("s3", { t: "insert", block: "blk-1", at: { x: 9000, y: 6000 }, rot: 30, flip: true, scale: 1 }),
    obj("s4", { t: "insert", block: "blk-1", at: { x: 12000, y: 6000 }, rot: 0, scale: 1 }),
  ].map((o) => [o.id, o])),
});
const roof = [{ x: -2000, y: -2000 }, { x: 20000, y: -2000 }, { x: 20000, y: 12000 }, { x: -2000, y: 12000 }];
const parts = (): LayoutParts => ({ site: null, areas: [{ name: "Atap", pts: roof, modules: 0 }], modules: [], obstacles: [], walkways: [], draw: world() });

/** The entities of the ENTITIES section and of each block, as their group codes. */
function read(dxf: string) {
  const l = dxf.split("\r\n"), pairs: Array<[number, string]> = [];
  for (let i = 0; i + 1 < l.length; i += 2) pairs.push([Number(l[i]), l[i + 1]]);
  const all: Array<{ kind: string; block: string; g: Array<[number, string]> }> = [];
  let block = "";
  for (const [c, v] of pairs) {
    if (c === 0) all.push({ kind: v, block, g: [] });
    else all.at(-1)?.g.push([c, v]);
    if (c === 2 && all.at(-1)?.kind === "BLOCK") { block = v; all.at(-1)!.block = v; }
    if (c === 0 && (v === "ENDBLK" || v === "ENDSEC")) block = "";
  }
  return all;
}
const get = (e: { g: Array<[number, string]> }, c: number) => e.g.find((p) => p[0] === c)?.[1];

describe("DXF menyimpan bentuk aslinya", () => {
  const dxf = layoutDxf(parts()), all = read(dxf), loose = all.filter((e) => !e.block), of = (kind: string, list = loose) => list.filter((e) => e.kind === kind);
  if (process.env.LB_OUT) writeFileSync(`${process.env.LB_OUT}/lb-struktur.dxf`, dxf);
  it("busur, penunjuk, paragraf, simbol dan isinya", () => {
    const [a] = of("ARC");
    [[10, 2000], [20, -2000], [40, 1000], [50, 270]].forEach(([c, v]) => expect(Number(get(a, c))).toBeCloseTo(v, 1));
    expect(of("LWPOLYLINE").some((e) => e.g.some((p) => p[0] === 42))).toBe(true);
    expect(of("LEADER")).toHaveLength(1);
    expect(of("MTEXT").map((e) => get(e, 1))).toEqual(expect.arrayContaining(["Talang lama\\Pganti dulu", "Catatan \\{satu\\}\\Pbaris dua"]));
    const inserts = of("INSERT");
    expect(inserts.map((e) => get(e, 2)).sort()).toEqual(["S_INVERTER", "S_INVERTER", "S_KOTAK_SAMBUNG", "S_KOTAK_SAMBUNG"]);
    expect(of("BLOCK", all).filter((e) => e.block.startsWith("S_"))).toHaveLength(2);
    expect(of("ATTDEF", all).map((e) => get(e, 2)).sort()).toEqual(["DAYA", "NAMA"]);
    expect(of("ATTRIB").map((e) => get(e, 1)).sort()).toEqual(["100 kW", "INV-1", "INV-2"]);
    expect(of("ARC", all.filter((e) => e.block === "S_KOTAK_SAMBUNG"))).toHaveLength(1);
  });
  it("penempatan simbol sama dengan gambarnya", () => {
    const [, second, flipped] = ["s1", "s2", "s3"].map((_, i) => of("INSERT")[i]);
    expect([Number(get(second, 41)), Number(get(second, 50))]).toEqual([2, 270]);
    expect([Number(get(flipped, 41)), Number(get(flipped, 42))]).toEqual([-1, 1]);
    expect([Number(get(flipped, 10)), Number(get(flipped, 20))]).toEqual([9000, -6000]);
  });
  it("dibaca lagi tanpa perbedaan", () => {
    const found = compare(parseDxf(dxf), { obstacles: [], walkways: [], segments: [{ id: "s", name: "Atap", polygon: roof, panels: [] }], draw: world(), exported: parts() } as any);
    expect(found.changes).toEqual([]);
  });
  it("dua simbol yang sama boleh berbeda warna", () => {
    const w = world(); (w.drawObjects as any).s1.color = 1;
    const list = read(layoutDxf({ ...parts(), draw: w })), ins = list.filter((e) => !e.block && e.kind === "INSERT" && get(e, 2) === "S_INVERTER");
    expect(ins.map((e) => get(e, 62))).toEqual(["1", undefined]);
    const inside = list.filter((e) => e.block === "S_INVERTER" && !["BLOCK", "ENDBLK"].includes(e.kind));
    expect(inside.length).toBeGreaterThan(0);
    for (const e of inside) expect(get(e, 62)).toBe("0");
  });
});
