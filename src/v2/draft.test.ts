import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { normalizeOverlay, type Overlay } from "../pv/overlayModel";
import { along, areaM2, badArea, calibrate, fill, follow, isStarter, moveTogether, nearestEdge, nextName, overlayBox, rectOf, renumber, setEdge, snap, starterPolygon, tidy, typedSize, type Pt } from "./draft";
import { isLineDrawing } from "./draftImage";

const seg = (polygon: Pt[], x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "s", name: "Segmen A", color: "#fff", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 0, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, ...x });
const box = (x: number, y: number, w: number, h: number) => rectOf({ x, y }, { x: x + w, y: y + h });
const none = { obstacles: [], walkways: [] }, gen = generatePanelsForSegment;
const filled = (s: FieldSegment, others: FieldSegment[] = []) => ({ ...s, panels: fill(s, others, none, gen) });

describe("segmen yang kosong", () => {
  const a = seg(box(0, 0, 20_000, 10_000));
  it("terisi lagi begitu muat, kalau tadinya kosong karena tidak muat", () => {
    const full = filled(a), none0 = follow(full, { ...full, setback: 50_000 }, [full], none, none, gen).segment;
    expect(none0.panels).toHaveLength(0);
    expect(follow(none0, { ...none0, setback: 0 }, [none0], none, none, gen).segment.panels).toHaveLength(full.panels.length);
  });
  it("tetap kosong kalau orang yang mengosongkannya", () => expect(follow(a, { ...a, gap: 30 }, [a], none, none, gen).segment.panels).toHaveLength(0));
});

describe("where a click lands", () => {
  const o = { targets: [] as Pt[], tol: 200 };
  it("keeps an edge level when the hand is nearly level, and rounds to a centimetre", () => {
    const s = snap({ x: 12_343, y: 120 }, { ...o, points: [{ x: 0, y: 0 }] });
    expect(s.at).toEqual({ x: 12_340, y: 0 }); expect(s.kind).toBe("line");
  });
  it("leaves a clearly slanted edge alone, and everything alone while snapping is off", () => {
    expect(snap({ x: 10_000, y: 3_000 }, { ...o, points: [{ x: 0, y: 0 }] }).at).toEqual({ x: 10_000, y: 3_000 });
    expect(snap({ x: 10_000, y: 50 }, { ...o, points: [{ x: 0, y: 0 }], off: true }).at).toEqual({ x: 10_000, y: 50 });
  });
  it("Shift allows only level and plumb", () => expect(snap({ x: 3_000, y: 9_000 }, { ...o, points: [{ x: 0, y: 0 }], ortho: true }).at).toEqual({ x: 0, y: 9_000 }));
  it("finds the corner square to a slanted edge and level with the start", () => {
    expect(snap({ x: 9_950, y: 6_100 }, { ...o, points: [{ x: 0, y: 0 }, { x: 10_000, y: 0 }] }).at).toEqual({ x: 10_000, y: 6_100 });
    const s = snap({ x: 90, y: 6_020 }, { ...o, points: [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 6_000 }] });
    expect(s.at).toEqual({ x: 0, y: 6_000 }); expect(s.with).toEqual([{ x: 0, y: 0 }]);
  });
  it("closes on the first point and takes over corners of neighbours", () => {
    expect(snap({ x: 100, y: 100 }, { ...o, points: box(0, 0, 9_000, 9_000) }).kind).toBe("close");
    expect(snap({ x: 5_100, y: 4_950 }, { ...o, points: [], targets: [{ x: 5_000, y: 5_000 }] })).toMatchObject({ kind: "corner", at: { x: 5_000, y: 5_000 } });
  });
});

describe("typed sizes and shapes", () => {
  it("reads lengths the way people write them", () => {
    expect(typedSize("12,5")).toEqual({ a: 12_500, b: null }); expect(typedSize("12.5x6")).toEqual({ a: 12_500, b: 6_000 });
    for (const t of ["", "x6", "0", "5x0", "1,2,3"]) expect(typedSize(t)).toBeNull();
    expect(along({ x: 0, y: 0 }, { x: 30, y: 40 }, 10_000)).toEqual({ x: 6_000, y: 8_000 });
  });
  it("a rectangle stays a rectangle when one side is typed", () => expect(setEdge(box(0, 0, 10_000, 5_000), 0, 12_000)).toEqual(box(0, 0, 12_000, 5_000)));
  it("an L shape keeps its square corners", () => {
    const p = setEdge([{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 4_000 }, { x: 4_000, y: 4_000 }, { x: 4_000, y: 9_000 }, { x: 0, y: 9_000 }], 0, 12_000);
    expect(p[1]).toEqual({ x: 12_000, y: 0 }); expect(p[2]).toEqual({ x: 12_000, y: 4_000 }); expect(p[3]).toEqual({ x: 4_000, y: 4_000 });
  });
  it("drops needless points and refuses impossible shapes", () => {
    expect(tidy([{ x: 0, y: 0 }, { x: 5_000, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 5_000 }, { x: 10_000, y: 5_003 }, { x: 0, y: 5_000 }])).toHaveLength(4);
    expect(badArea([{ x: 0, y: 0 }, { x: 9_000, y: 9_000 }, { x: 9_000, y: 0 }, { x: 0, y: 9_000 }])).toMatch(/bersilangan/);
    expect(badArea(box(0, 0, 5_000, 5_000))).toBeNull(); expect(areaM2(box(0, 0, 5_000, 5_000))).toBe(25);
    expect(nearestEdge(box(0, 0, 10_000, 5_000), { x: 4_000, y: 90 })).toMatchObject({ edge: 0, at: { x: 4_000, y: 0 }, off: 90 });
  });
  it("names the next segment", () => { expect(nextName([])).toBe("Segmen A"); expect(nextName(["Segment A", "Segmen C"])).toBe("Segmen B"); });
  it("knows the rectangle nobody drew", () => {
    const s = seg(starterPolygon(65_000, 34_000), { id: "seg-a" });
    expect(isStarter([s])).toBe(true); expect(isStarter([filled(s)])).toBe(false); expect(isStarter([seg(box(0, 0, 9_000, 9_000), { id: "seg-a" })])).toBe(false);
  });
});

describe("modules follow the drawing", () => {
  const a = filled(seg(box(0, 0, 20_000, 10_000)));
  it("fills a larger outline again", () => {
    const r = follow(a, { ...a, polygon: box(0, 0, 30_000, 10_000) }, [a], none, none, gen);
    expect(r.segment.panels.length).toBeGreaterThan(a.panels.length); expect(r.kept).toBe(false);
  });
  it("keeps hand edits: moves them along, and does not refill another shape", () => {
    const e = { ...a, panels: a.panels.slice(3) }, moved = follow(e, { ...e, polygon: box(1_000, 500, 20_000, 10_000) }, [e], none, none, gen);
    expect(moved.segment.panels).toHaveLength(e.panels.length); expect(moved.segment.panels[0].x).toBe(e.panels[0].x + 1_000);
    const other = follow(e, { ...e, polygon: box(0, 0, 30_000, 10_000) }, [e], none, none, gen);
    expect(other.kept).toBe(true); expect(other.segment.panels).toBe(e.panels);
  });
  it("a keepout takes modules away and gives them back", () => {
    const k = { obstacles: [{ id: 1, x: 5_000, y: 3_000, w: 2_000, h: 2_000, label: "x" }], walkways: [] };
    const less = follow(a, a, [a], none, k, gen).segment;
    expect(less.panels.length).toBeLessThan(a.panels.length);
    expect(follow(less, less, [less], k, none, gen).segment.panels).toHaveLength(a.panels.length);
    const e = { ...a, panels: a.panels.slice(1) };
    expect(follow(e, e, [e], none, k, gen).segment.panels.length).toBeLessThan(e.panels.length);
  });
  it("tilt alone changes no modules", () => expect(follow(a, { ...a, tilt: 20 }, [a], none, none, gen).segment.panels).toBe(a.panels));
  it("never lays a module on a neighbour's, and numbers stay unique", () => {
    const b = filled(seg(box(15_000, 0, 20_000, 10_000), { id: "b" }), [a]);
    const cross = b.panels.filter((p) => a.panels.some((q) => p.x < q.x + q.w - 1 && p.x + p.w > q.x + 1 && p.y < q.y + q.h - 1 && p.y + p.h > q.y + 1));
    expect(b.panels.length).toBeGreaterThan(0); expect(cross).toEqual([]);
    const ids = renumber([a, { ...a, id: "c" }]).flatMap((s) => s.panels.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("does not bridge a slot in the outline", () => {
    // A slot 300 mm wide cuts in from the top, narrower than a module.
    const p = [{ x: 0, y: 0 }, { x: 5_000, y: 0 }, { x: 5_000, y: 6_000 }, { x: 5_300, y: 6_000 }, { x: 5_300, y: 0 }, { x: 12_000, y: 0 }, { x: 12_000, y: 9_000 }, { x: 0, y: 9_000 }];
    const over = gen(seg(p)).filter((m) => m.x < 5_300 && m.x + m.w > 5_000 && m.y < 5_990);
    expect(over).toEqual([]);
  });
});

describe("draft scale", () => {
  const o: Overlay = { id: "draft-1", name: "x", mime: "image/jpeg", dataUrl: "data:image/jpeg;base64,", x: 0, y: 0, w: 60_000, h: 30_000, opacity: 1, visible: true };
  it("makes the clicked line as long as it really is", () => {
    const r = calibrate(o, { x: 10_000, y: 10_000 }, { x: 20_000, y: 10_000 }, 25_000, false);
    expect([r.w, r.h, r.x, r.y]).toEqual([150_000, 75_000, -15_000, -15_000]);
  });
  it("can level the clicked line, about its first end", () => {
    const a = { x: 10_000, y: 10_000 }, b = { x: 20_000, y: 12_000 }, r = calibrate(o, a, b, Math.hypot(10_000, 2_000), true);
    expect(r.rot).toBeCloseTo(-11.31, 2);
    // The same spot of the picture, turned with it, is now level with a.
    const c = { x: o.x + o.w / 2, y: o.y + o.h / 2 }, C = { x: r.x + r.w / 2, y: r.y + r.h / 2 }, t = (r.rot! * Math.PI) / 180;
    const at = (p: Pt) => ({ x: C.x + (p.x - c.x) * Math.cos(t) - (p.y - c.y) * Math.sin(t), y: C.y + (p.x - c.x) * Math.sin(t) + (p.y - c.y) * Math.cos(t) });
    expect(Math.abs(at(a).x - a.x)).toBeLessThan(2); expect(Math.abs(at(a).y - a.y)).toBeLessThan(2); expect(Math.abs(at(b).y - a.y)).toBeLessThan(2);
    expect(overlayBox(r).w).toBeGreaterThan(r.w);
  });
  it("is stored as a project file, not as any address", () => {
    expect(normalizeOverlay({ ...o, dataUrl: "/api/design/projects/p-1/files/photo-0a1b-2c", rot: 5 })).toMatchObject({ rot: 5 });
    for (const dataUrl of ["//evil.test/x", "/api/design/projects/a/../../x/files/photo-1", "https://x.test/files/photo-1"]) expect(normalizeOverlay({ ...o, dataUrl })).toBeNull();
  });
  it("tells a drawing from a photo", () => {
    const px = (n: number, v: number) => new Array(n).fill([v, v, v, 255]).flat();
    expect(isLineDrawing(new Uint8ClampedArray([...px(90, 255), ...px(10, 0)]))).toBe(true); expect(isLineDrawing(new Uint8ClampedArray([...px(20, 255), ...px(80, 120)]))).toBe(false);
  });
});

it("segmen yang digeser bersama tidak menghapus modul satu sama lain, tapi tetap berhenti di segmen yang diam", () => {
  const a = filled(seg(box(0, 0, 20_000, 10_000), { id: "a" })), b0 = filled(seg(box(0, 10_000, 20_000, 10_000), { id: "b" }));
  const b = { ...b0, panels: b0.panels.slice(3) }, list = renumber([a, b]), count = (l: FieldSegment[]) => l.map((s) => s.panels.length); // b was edited by hand
  const both = moveTogether(list, new Set(["a", "b"]), { x: 0, y: 6_000 }, none, gen);
  expect(count(both)).toEqual(count(list));
  expect(both[1].panels[0].y - list[1].panels[0].y).toBe(6_000);
  expect(count(moveTogether(list, new Set(["b"]), { x: 0, y: -6_000 }, none, gen))[1]).toBeLessThan(b.panels.length);
});
