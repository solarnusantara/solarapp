import { describe, expect, it } from "vitest";
import { normalizeOverlay, type Overlay } from "../../pv/overlayModel";
import { parseDxf } from "../dxf";
import { decodeGeom, encodeGeom, fromDxf, fromPdf, GRID, originMm, pack, unpack } from "./geom";
import { alignOverlay, pickAt, pickBox, placeOf, snapUnder, takeOver, toCanvas, toGrid, underOf } from "./find";
import { textHeight } from "../draw/looks";
import type { Obj } from "../draw/model";

const file = (entities: string) => `0|SECTION|2|HEADER|9|$INSUNITS|70|6|0|ENDSEC|0|SECTION|2|ENTITIES|${entities}0|ENDSEC|0|EOF`.split("|").join("\n");
// A 100 x 50 m frame with a cross in it, a circle, an arc and a note.
const dxf = parseDxf(file("0|LWPOLYLINE|8|DINDING|90|4|70|1|10|0|20|0|10|100|20|0|10|100|20|50|10|0|20|50|0|LINE|8|AS|10|50|20|0|11|50|21|50|0|LINE|8|AS|10|0|20|25|11|100|21|25|0|CIRCLE|8|KOLOM|10|20|20|10|40|2|0|ARC|8|KOLOM|10|80|20|10|40|4|50|0|51|90|0|TEXT|8|TEKS|10|10|20|40|40|2|1|RUANG|"));
const g = fromDxf(dxf);
const w = Math.round((g.w / GRID) * 102_000), o: Overlay = { id: "draft-1", name: "a", mime: "image/jpeg", dataUrl: "data:image/jpeg;base64,AA==", x: 1000, y: 2000, w: 102_000, h: 52_000, opacity: 1, visible: true };
const u = { o, g };
/** Canvas millimetres of a CAD point in metres: a 1 m margin, y down. */
const at = (x: number, y: number) => ({ x: 1000 + 1000 + x * 1000, y: 2000 + 1000 + (50 - y) * 1000 });
const near = (p: { x: number; y: number }, q: { x: number; y: number }) => expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(1);

describe("the line work of an underlay", () => {
  it("lies exactly on its picture, also when moved, turned and scaled", () => {
    expect(w).toBe(102_000);
    near(toCanvas(placeOf(o, g), g.paths[0].p[0], g.paths[0].p[1]), at(0, 0));
    const turned = placeOf({ ...o, rot: 90 }, g), mid = { x: 52_000, y: 28_000 };
    near(toCanvas(turned, g.w / 2, g.h / 2), mid);
    near(toCanvas(turned, 0, 0), { x: mid.x + 26_000, y: mid.y - 51_000 });
    near(toGrid(turned, toCanvas(turned, 123, 456)), { x: 123, y: 456 });
    expect(originMm(dxf)).toEqual([-1000, 51_000, 102_000]);
  });
  it("is stored and read back unchanged, and kept with the project", async () => {
    const back = await decodeGeom(await encodeGeom(g));
    expect(back.layers).toEqual(g.layers);
    expect(back.paths.map((p) => [p.l, [...p.p], p.round])).toEqual(g.paths.map((p) => [p.l, [...p.p], p.round]));
    expect(back.texts).toEqual(g.texts);
    const kept = { ...o, vec: ["weather-u-0123456789-0"], off: ["AS"], locked: true, org: [1, 2, 3], tint: 2 };
    expect(normalizeOverlay(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    expect(normalizeOverlay({ ...kept, vec: ["../x"] })?.vec).toBeUndefined();
  });
  it("opens an old draft as it was", () => {
    const old = { ...o, corners: [[0, 0]] as Array<[number, number]> };
    expect(normalizeOverlay(old)).toEqual(old);
  });
  it("can be snapped to at ends, crossings, middles, centres and along", () => {
    const under = underOf([u]), snap = (x: number, y: number) => snapUnder(under, { x: at(x, y).x + 60, y: at(x, y).y + 60 }, 300)!;
    expect(snap(100, 50).kind).toBe("end"); near(snap(100, 50).at, at(100, 50));
    expect(snap(50, 25).kind).toBe("int"); near(snap(50, 25).at, at(50, 25));
    expect(snap(20, 10).kind).toBe("centre"); near(snap(20, 10).at, at(20, 10));
    expect(snap(75, 50).kind).toBe("near");
    expect(snap(75, 25)).toMatchObject({ kind: "near" });
    expect(snap(84, 10).kind).toBe("end");
    expect(snapUnder(underOf([{ o: { ...o, off: ["DINDING"] }, g }]), at(100, 50), 300)).toBeNull();
    expect(snapUnder(underOf([{ o: { ...o, visible: false }, g }]), at(100, 50), 300)).toBeNull();
  });
  it("picks lines and texts by click and by box", () => {
    expect(pickAt(u, at(75, 25), 200)).toBe("p2");
    expect(pickAt(u, at(12, 41), 200)).toBe("t0");
    expect(pickAt(u, at(70, 40), 200)).toBeNull();
    expect(pickBox(u, at(10, 20), at(30, 0))).toEqual(["p3"]); // to the right: only what is wholly inside
    expect(pickBox(u, at(60, 30), at(40, 20)).sort()).toEqual(["p1", "p2"]); // to the left: all it touches
  });
  it("turns them into drawing objects on layers of the same name", () => {
    const got = takeOver(u, ["p0", "p3", "p4", "t0"], [{ id: "k", name: "dinding", color: 7, line: "solid", visible: true, locked: false }]);
    const objs = Object.values(got.objects);
    expect(objs.map((x) => x.t)).toEqual(["line", "circle", "arc", "text"]);
    expect(objs[0]).toMatchObject({ layer: "k", closed: true, pts: [at(0, 0), at(100, 0), at(100, 50), at(0, 50)] });
    expect(objs[1]).toMatchObject({ c: at(20, 10), r: 2000 });
    // Counter-clockwise in CAD from 0 to 90: on screen from the top back to the right.
    expect(objs[2]).toMatchObject({ t: "arc", r: 4000 });
    expect((objs[2] as any).a0).toBeCloseTo(270, 1);
    expect((objs[2] as any).sweep).toBeCloseTo(90, 1);
    expect(objs[3]).toMatchObject({ text: "RUANG" });
    expect(Object.values(got.layers).map((l) => l.name)).toEqual(["KOLOM", "TEKS"]);
  });
});

describe("the lines of a PDF page", () => {
  const ops = { save: 1, restore: 2, transform: 3, constructPath: 4, stroke: 5, endPath: 6, moveTo: 10, lineTo: 11, rectangle: 12, curveTo: 13, curveTo2: 14, curveTo3: 15, closePath: 16, fill: 7, eoFill: 8, closeStroke: 9, fillStroke: 17, eoFillStroke: 18, closeFillStroke: 19, closeEOFillStroke: 20, paintFormXObjectBegin: 21, paintFormXObjectEnd: 22 };
  const view = { transform: [1, 0, 0, -1, 0, 100], width: 200, height: 100 };
  it("keeps what is painted, through its transforms, and drops clipping outlines", () => {
    const pg = fromPdf({ ops, view, fnArray: [1, 3, 4, 5, 2, 4, 6], argsArray: [null, [2, 0, 0, 2, 10, 10], [[10, 11], [0, 0, 5, 0]], null, null, [[12], [0, 0, 200, 100]], null], text: [{ str: "A1", transform: [10, 0, 0, 10, 20, 20] }] });
    const k = GRID / 200;
    expect(pg.drawn).toBe(false);
    expect(pg.paths.map((p) => [...p.p])).toEqual([[10 * k, 90 * k, 20 * k, 90 * k]]);
    expect(pg.texts[0]).toMatchObject({ t: "A1", x: 20 * k, y: 80 * k, h: 7 * k, rot: 0 });
  });
  it("carries the pen across a path that arrives in pieces", () => {
    const pg = fromPdf({ ops, view, fnArray: [4, 4, 5], argsArray: [[[10], [50, 50]], [[11], [70, 50]], null] });
    const half = [...pg.paths[0].p].map((v) => v / (GRID / 200));
    expect(half).toEqual([50, 50, 70, 50]);
  });
  it("has nothing for a scanned page", () => expect(fromPdf({ ops, view, fnArray: [1, 3, 85, 2], argsArray: [null, [200, 0, 0, 100, 0, 0], ["img"], null] }).paths).toEqual([]));
});

describe("aligning an underlay by two pairs of points", () => {
  const o: Overlay = { id: "draft-a", name: "a", mime: "image/jpeg", dataUrl: "x", x: 0, y: 0, w: 4000, h: 2000, opacity: 1, visible: true, rot: 10 };
  const g = { w: 4000, h: 2000 };
  const point = (v: Overlay, x: number, y: number) => toCanvas(placeOf(v, g), x, y);
  it("lands both points, turning and sizing in one go", () => {
    const p: [{ x: number; y: number }, { x: number; y: number }] = [point(o, 0, 0), point(o, 4000, 0)];
    const q: typeof p = [{ x: 1000, y: 1000 }, { x: 1000, y: 9000 }];
    const got = alignOverlay(o, p, q, true) as Overlay;
    for (const [i, at] of [point(got, 0, 0), point(got, 4000, 0)].entries()) { expect(at.x).toBeCloseTo(q[i].x, -1); expect(at.y).toBeCloseTo(q[i].y, -1); }
    expect([got.w, got.h, got.rot]).toEqual([8000, 4000, 90]);
    expect((alignOverlay(o, p, q, false) as Overlay).w).toBe(4000);
    expect(alignOverlay(o, [p[0], p[0]], q, true)).toHaveProperty("why");
  });
});

describe("what the import must not lose quietly", () => {
  it("counts wipeouts, points and loose attribute definitions, not the template inside a block", () => {
    const d = parseDxf("0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nB\n10\n0\n20\n0\n0\nATTDEF\n8\n0\n10\n0\n20\n0\n40\n1\n2\nTAG\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nA\n10\n0\n20\n0\n11\n10\n21\n10\n0\nINSERT\n8\n0\n2\nB\n10\n0\n20\n0\n0\nWIPEOUT\n8\nA\n0\nPOINT\n8\nA\n10\n1\n20\n1\n0\nATTDEF\n8\nA\n10\n1\n20\n1\n40\n1\n2\nX\n0\nENDSEC\n0\nEOF");
    expect(d.skipped).toEqual({ WIPEOUT: 1, POINT: 1, ATTDEF: 1 });
  });
  it("keeps each PDF text at its size on the page when taken over", () => {
    const g = fromPdf({ ops: {}, fnArray: [], argsArray: [], view: { transform: [1, 0, 0, -1, 0, 300], width: 400, height: 300 }, text: [{ str: "kecil", transform: [6, 0, 0, 6, 10, 10] }, { str: "besar", transform: [0, 20, -20, 0, 100, 100] }] });
    const u = { o: { id: "draft-p", name: "p", mime: "image/jpeg", dataUrl: "x", x: 0, y: 0, w: 40000, h: 30000, opacity: 1, visible: true } as Overlay, g };
    const got = Object.values(takeOver(u, ["t0", "t1"], []).objects) as Array<{ h: number; rot?: number }>;
    expect(got.map((o) => o.h)).toEqual([1.48, 4.94]);
    expect(got.map((o) => o.rot)).toEqual([undefined, -90]);
  });
});

describe("kept source files", () => {
  it("packs bytes into pieces and back, and refuses a stored entry of another shape", async () => {
    const bytes = new TextEncoder().encode("0\nSECTION\n".repeat(5000));
    expect(await unpack(await pack(bytes))).toEqual(bytes);
    const base = { id: "draft-a", name: "a", mime: "image/jpeg", dataUrl: "/api/design/projects/p/files/photo-12345678", x: 0, y: 0, w: 1, h: 1 };
    expect(normalizeOverlay({ ...base, sources: [{ name: "a.dxf", ids: ["weather-s-12345678-0"] }] })?.sources).toHaveLength(1);
    expect(normalizeOverlay({ ...base, sources: [{ name: "a.dxf", ids: ["../x"] }] })?.sources).toBeUndefined();
  });
});

describe("text taken from a CAD underlay", () => {
  it("keeps its real height, so the layout DXF gives it back", () => {
    const g = fromDxf(parseDxf("0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nA\n10\n0\n20\n0\n11\n20000\n21\n10000\n0\nTEXT\n8\nA\n10\n100\n20\n100\n40\n350\n1\nKOLOM\n0\nENDSEC\n0\nEOF"));
    const u = { o: { id: "draft-d", name: "d", mime: "image/jpeg", dataUrl: "x", x: 0, y: 0, w: 20400, h: 10400, opacity: 1, visible: true } as Overlay, g };
    const [t] = Object.values(takeOver(u, ["t0"], []).objects) as Array<{ h: number }>;
    expect(t.h).toBe(3.5);
  });
});

describe("lettering taken over with its lines", () => {
  // Two lines of a legend 3.5 mm apart on the page, 2.5 mm letters, on a page placed at several sizes and printed at several scales.
  const page = { w: 420, h: 297, mm: 1, layers: ["0"], paths: [], texts: [0, 1].map((i) => ({ l: 0, x: 20, y: 30 + i * 3.5, h: 2.5, rot: 0, ax: 0, ay: 0, t: "Keterangan " + i })) };
  it.each([20000, 42000, 168000])("keeps lines apart when the page is %d mm wide", (w) => {
    const u = { o: { id: "draft-t", name: "t", mime: "image/jpeg", dataUrl: "x", x: 0, y: 0, w, h: (w * 297) / 420, opacity: 1, visible: true } as Overlay, g: page as never };
    const got = takeOver(u, ["t0", "t1"], []), [a, b] = Object.values(got.objects) as Array<Extract<Obj, { t: "text" }>>;
    for (const scale of [50, 100, 250, 1000]) {
      const world = { drawObjects: got.objects, drawLayers: got.layers, drawStyles: {}, drawBlocks: {} } as never;
      const tall = textHeight(a, world, scale) * scale, gap = b.at.y - a.at.y;
      expect(tall).toBeCloseTo((2.5 * w) / 420, 0);
      expect(tall).toBeLessThan(gap);
    }
  });
});
