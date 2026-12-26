import { parseDxf } from "./dxf";
import { describe, expect, it } from "vitest";
import { generatePanelsForSegment as gen, type FieldSegment } from "../PVLayout";
import { apart, corners, covers, faces, levelled, lineOf, outline, overlap, placed, spin, type TurnedBox } from "../pv/turned";
import { modulesIn } from "../pv/pick";
import { fill, follow, isUntouched, rectOf, type Pt } from "./draft";
import { layoutDxf } from "./drawings";
import { groundTables, runsOf } from "./ground";
import { DEFAULT_MOUNTING, railRuns, takeoff } from "./mounting";
import { moduleShade, planeShade } from "./shading";
import { findSimilar, type Grey } from "./similar";

const seg = (polygon: Pt[], x: Partial<FieldSegment> = {}): FieldSegment => ({ id: "s", name: "A", color: "#fff", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, ...x });
const none = { obstacles: [], walkways: [] }, box = rectOf({ x: 0, y: 0 }, { x: 40_000, y: 15_000 });
const ANGLES = [7.3, 30, -42.123456, 90];

describe("turned modules", () => {
  it("overlap agrees with a dense point check", () => {
    const a: TurnedBox = { x: 0, y: 0, w: 2000, h: 1000, rot: 30 };
    for (let i = 0; i < 300; i++) {
      const b: TurnedBox = { x: ((i * 397) % 5000) - 2500, y: ((i * 211) % 4000) - 2000, w: 900, h: 1500, rot: (i * 17) % 90 };
      let seen = false;
      for (let u = 0; u <= 30 && !seen; u++) for (let v = 0; v <= 30 && !seen; v++) { const d = spin({ x: (u / 30 - 0.5) * b.w, y: (v / 30 - 0.5) * b.h }, b.rot!); seen = covers(a, { x: b.x + b.w / 2 + d.x, y: b.y + b.h / 2 + d.y }); }
      if (seen) expect(overlap(a, b)).toBe(true);
      if (!overlap(a, b)) expect(seen).toBe(false);
    }
    expect(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });
  it("levelled undoes placed", () => { const b = levelled(placed({ x: 5000, y: 700, w: 2278, h: 1134 }, 33)); expect(b.x).toBeCloseTo(5000, 1); expect(b.y).toBeCloseTo(700, 1); });
  it("a turned roof holds the same modules as the level one, along its edge and inside it", () => {
    const flat = gen(seg(box));
    for (const deg of ANGLES) {
      const roof = box.map((p) => spin(p, deg)), rotation = lineOf(roof[0], roof[1]), made = gen(seg(roof, { rotation }));
      expect(rotation).toBeCloseTo(deg, 4);
      expect(made).toHaveLength(flat.length);
      for (const c of made.flatMap(corners)) { const q = spin(c, -deg); expect(q.x).toBeGreaterThan(299); expect(q.x).toBeLessThan(39_701); expect(q.y).toBeGreaterThan(299); expect(q.y).toBeLessThan(14_701); }
      for (let i = 1; i < made.length; i++) expect(overlap(made[0], made[i])).toBe(false);
    }
  });
  it("loses no row to rounding, whatever the angle", () => {
    const flat = gen(seg(box)).length;
    for (let deg = -89; deg < 90; deg += 3.7) {
      const roof = box.map((p) => { const q = spin(p, deg); return { x: Math.round(q.x), y: Math.round(q.y) }; });
      expect(gen(seg(roof, { rotation: lineOf(roof[0], roof[1]) })).length, `${deg}`).toBe(flat);
    }
  });
  it("keeps clear of a keepout", () => {
    const roof = box.map((p) => spin(p, 30)), m = spin({ x: 20_000, y: 7_500 }, 30), o = { id: 1, label: "AC", x: m.x - 1500, y: m.y - 1500, w: 3000, h: 3000 };
    const made = gen(seg(roof, { rotation: 30 }), [o]);
    expect(made.length).toBeLessThan(gen(seg(roof, { rotation: 30 })).length); expect(made.some((p) => overlap(p, o))).toBe(false);
  });
  it("takes the same rails, clamps and tables as the level array", () => {
    const flat = gen(seg(box, { tableRows: 2, rowSpacing: 1500 })), want = takeoff(railRuns(flat), DEFAULT_MOUNTING);
    for (const deg of ANGLES) {
      const made = gen(seg(box.map((p) => spin(p, deg)), { tableRows: 2, rowSpacing: 1500, rotation: deg })), got = takeoff(railRuns(made), DEFAULT_MOUNTING);
      expect({ ...got, railM: 0 }).toEqual({ ...want, railM: 0 }); expect(got.railM).toBeCloseTo(want.railM, 1);
      expect(groundTables(runsOf(true, made))).toHaveLength(groundTables(runsOf(true, flat)).length);
    }
  });
  it("leaves a path after every second module, at any angle, and rails stop there", () => {
    const paths = { groupCols: 2, colSpacing: 500 }, flat = gen(seg(box, paths)), xs = [...new Set(flat.map((p) => p.x))].sort((a, b) => a - b);
    expect(xs.slice(1).map((x, i) => Math.round(x - xs[i] - 2278))).toEqual(xs.slice(1).map((_, i) => (i % 2 ? 500 : 20)));
    expect(flat.length).toBeLessThan(gen(seg(box)).length);
    for (const deg of ANGLES) expect(gen(seg(box.map((p) => spin(p, deg)), { ...paths, rotation: deg }))).toHaveLength(flat.length);
    const tall = railRuns(gen(seg(box, { ...paths, orientation: "portrait" })));
    expect(Math.max(...tall.map((r) => r.panels.length))).toBe(2);
    const s = seg(box, paths); s.panels = fill(s, [], none, gen);
    expect(follow(s, { ...s, colSpacing: 900 }, [s], none, none, gen).segment.panels.length).toBeLessThanOrEqual(s.panels.length);
    expect(follow(s, { ...s, groupCols: undefined, colSpacing: undefined }, [s], none, none, gen).segment.panels).toHaveLength(gen(seg(box)).length);
  });
  it("moving a segment moves its turned modules, and the frame selects them where they are drawn", () => {
    const a = seg(box, { rotation: 20 }); a.panels = fill(a, [], none, gen);
    expect(isUntouched(a, [a], none, gen)).toBe(true);
    const to = follow(a, { ...a, polygon: a.polygon.map((p) => ({ x: p.x + 1000, y: p.y + 500 })) }, [a], none, none, gen).segment;
    expect(to.panels[0].x - a.panels[0].x).toBeCloseTo(1000, -1); expect(to.panels[0].rot).toBe(20);
    const c = corners(a.panels[0])[0];
    expect(modulesIn([a], { x: c.x + 1, y: c.y + 1, w: 1, h: 1 }).length).toBeLessThanOrEqual(1);
  });
  it("draws and exports the turned corners", () => {
    const p = placed({ id: 1, x: 0, y: 0, w: 2000, h: 1000 }, 30);
    expect(outline(p).match(/L/g)).toHaveLength(3);
    const dxf = layoutDxf({ site: null, areas: [], modules: [p], obstacles: [], walkways: [] } as any);
    const drawn = parseDxf(dxf).paths[0].pts;
    corners(p).forEach((q, i) => { expect(drawn[i][0]).toBeCloseTo(q.x, 2); expect(drawn[i][1]).toBeCloseTo(-q.y, 2); });
  });
  it("faces across the rows", () => { expect(faces(0, 0)).toEqual([0, 180]); expect(faces(30, 10)).toEqual([20, 200]); expect(apart(350, 10)).toBe(20); });
});

describe("power limit", () => {
  it("fills up to the limit and keeps following the roof", () => {
    const a = seg(box, { maxKwp: 30 }); a.panels = fill(a, [], none, gen);
    expect(a.panels).toHaveLength(51); expect(isUntouched(a, [a], none, gen)).toBe(true);
    expect(follow(a, { ...a, maxKwp: undefined }, [a], none, none, gen).segment.panels).toHaveLength(gen(seg(box)).length);
    expect(follow(a, { ...a, moduleWatts: 600 }, [a], none, none, gen).segment.panels).toHaveLength(50);
    expect(fill({ ...a, maxKwp: 9999 }, [], none, gen)).toHaveLength(gen(a).length);
  });
});

describe("shade per module", () => {
  const row = Array.from({ length: 10 }, (_, i) => ({ x: i * 2300, y: 0, w: 2278, h: 1134 })), wall = { x: -1000, y: -1000, w: 800, h: 3000, heightM: 4 };
  it("is largest beside the obstacle and falls off with distance", () => {
    const s = [...moduleShade(row, [wall], -6.2, 0)];
    expect(s[0]).toBeGreaterThan(0.1); expect(s[0]).toBeLessThan(0.6);
    for (let i = 1; i < 10; i++) expect(s[i]).toBeLessThanOrEqual(s[i - 1]);
    expect([...moduleShade(row, [{ ...wall, heightM: 0 }], -6.2, 0)].every((v) => v === 0)).toBe(true);
  });
  it("turning the drawing and north together changes nothing", () => {
    // A square obstacle turned a quarter stays an upright box.
    const o = { x: 3000, y: -4000, w: 1500, h: 1500, heightM: 5 }, turn = (b: any) => { const m = spin({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, 90); return { ...b, x: m.x - b.w / 2, y: m.y - b.h / 2 }; };
    const a = moduleShade(row, [o], -6.2, 0), b = moduleShade(row.map((p) => ({ ...turn(p), rot: 90 })), [turn(o)], -6.2, 90);
    a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 6));
  });
  it("sees shade where the existing plane calculation does", () => expect(planeShade(row, [wall], -6.2, 0)).toBeTruthy());
});

describe("obstacles that look alike", () => {
  const W = 700, H = 500, pic = (): Grey => { const data = new Float32Array(W * H); let r = 7; for (let i = 0; i < data.length; i++) { r = (r * 16807) % 2147483647; data[i] = 140 + (r % 17); } return { data, w: W, h: H }; };
  const draw = (g: Grey, x: number, y: number, w: number, h: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g.data[(y + j) * W + x + i] = i < 2 || j < 2 ? 60 : 225 + ((i * j) % 5); };
  it("finds the others, also a quarter turn round, and nothing on a bare roof", () => {
    const g = pic(), at = [[40, 40], [200, 90], [430, 300], [600, 420]];
    for (const [x, y] of at) draw(g, x, y, 14, 10);
    // The same box turned clockwise: its dark left and top sides are now the top and right ones.
    for (let j = 0; j < 14; j++) for (let i = 0; i < 10; i++) g.data[(200 + j) * W + 300 + i] = j < 2 || i > 7 ? 60 : 225;
    const hits = findSimilar(g, { x: 40, y: 40, w: 14, h: 10 }, 0.7);
    expect(hits).toHaveLength(4);
    for (const [x, y] of at.slice(1)) expect(hits.some((h) => Math.abs(h.x - x) <= 1 && Math.abs(h.y - y) <= 1)).toBe(true);
    expect(hits.some((h) => h.w === 10 && Math.abs(h.x - 300) <= 1)).toBe(true);
    const bare = pic(); draw(bare, 40, 40, 14, 10);
    expect(findSimilar(bare, { x: 40, y: 40, w: 14, h: 10 }, 0.7)).toEqual([]);
  });
});
