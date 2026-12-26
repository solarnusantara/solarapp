import { describe, expect, it } from "vitest";
import { layoutDxf, type LayoutParts } from "../drawings";
import { parseDxf } from "../dxf";
import type { Obj, World } from "../draw/model";
import { applyChanges, compare, say, type Change, type Parts } from "./dxfBack";

const module = (i: number) => ({ id: i + 1, x: 500 + (i % 5) * 1154, y: 500 + Math.floor(i / 5) * 2400, w: 1134, h: 2382 });
const layer = { id: "n", name: "Catatan", color: 1, line: "solid" as const, visible: true, locked: false };
const objects: Record<string, Obj> = {
  l: { id: "l", layer: "n", t: "line", pts: [{ x: 1000, y: 12000 }, { x: 5000, y: 12000 }, { x: 5000, y: 14000 }] },
  c: { id: "c", layer: "n", t: "circle", c: { x: 9000, y: 13000 }, r: 600 },
  a: { id: "a", layer: "n", t: "arc", c: { x: 12000, y: 13000 }, r: 800, a0: 0, sweep: 90 },
  t: { id: "t", layer: "n", t: "text", at: { x: 1000, y: 15000 }, text: "Titik kumpul", h: 2.5 },
  d: { id: "d", layer: "n", t: "dim", mode: "aligned", a: { x: 1000, y: 12000 }, b: { x: 5000, y: 12000 }, at: { x: 3000, y: 11000 } },
};
const design = (): Parts & { draw: World } => ({
  obstacles: [
    { id: 1, label: "Skylight", x: 2000, y: 3000, w: 1200, h: 800 },
    { id: 2, label: "Exhaust", x: 8000, y: 3000, w: 1000, h: 1000, shape: "circle", clearMm: 300 },
  ],
  walkways: [{ id: "w1", label: "Jalur", x: 0, y: 9000, w: 20000, h: 600 }],
  segments: [{ id: "a", name: "Segmen A", polygon: [{ x: 0, y: 0 }, { x: 20000, y: 0 }, { x: 20000, y: 10000 }, { x: 0, y: 10000 }], panels: Array.from({ length: 10 }, (_, i) => module(i)) }],
  draw: { drawObjects: structuredClone(objects), drawLayers: { n: layer }, drawBlocks: {}, drawStyles: {}, segments: [], obstacles: [], walkways: [], modules: [], north: 0 },
});
const parts = (p: ReturnType<typeof design>): LayoutParts => ({
  modules: p.segments.flatMap((s) => s.panels), areas: p.segments.map((s) => ({ name: s.name, pts: s.polygon, modules: s.panels.length })),
  site: null, obstacles: p.obstacles as never, walkways: p.walkways as never, draw: p.draw,
});
const read = (theirs: ReturnType<typeof design>, mine = design()) => compare(parseDxf(layoutDxf(parts(theirs))), { ...mine, exported: parts(mine) });
const kinds = (c: Change[]) => c.map((x) => `${x.kind} ${x.how}`);
const after = (chosen: Change[]) => {
  const was = design(), r = applyChanges(was, chosen, 100), drawObjects = { ...was.draw.drawObjects };
  for (const [id, o] of Object.entries(r.objects)) if (o) drawObjects[id] = o; else delete drawObjects[id];
  return { ...was, obstacles: r.obstacles, walkways: r.walkways, segments: r.segments, draw: { ...was.draw, drawObjects, drawLayers: { ...was.draw.drawLayers, ...r.layers } }, areas: r.areas };
};

describe("edited DXF", () => {
  it("finds nothing in an untouched export", () => {
    const got = read(design());
    expect(got.changes).toEqual([]);
    expect(got.notes).toEqual([]);
  });

  it("lists a moved obstacle, a new one, a removed walkway, and applies them", () => {
    const theirs = design();
    theirs.obstacles[0].x += 1500;
    theirs.obstacles.push({ id: 3, x: 4000, y: 6000, w: 500, h: 500 });
    theirs.walkways = [];
    const got = read(theirs);
    expect(kinds(got.changes)).toEqual(["obstacle moved", "obstacle added", "walkway removed"]);
    expect(say(got.changes[0])).toBe("Dipindah 1,5 m ke kanan");
    const next = after(got.changes);
    expect(next.obstacles.map((o) => [o.id, o.x, o.y, o.w])).toEqual([[1, 3500, 3000, 1200], [2, 8000, 3000, 1000], [101, 4000, 6000, 500]]);
    expect(next.walkways).toEqual([]);
    expect(read(theirs, next).changes).toEqual([]);
  });

  it("follows areas: reshaped, deleted and new", () => {
    const theirs = design();
    theirs.segments[0].polygon = [{ x: 0, y: 0 }, { x: 24000, y: 0 }, { x: 24000, y: 10000 }, { x: 0, y: 10000 }];
    theirs.obstacles[1].y += 2000;
    theirs.segments.push({ id: "b", name: "Segmen B", polygon: [{ x: 30000, y: 0 }, { x: 40000, y: 0 }, { x: 40000, y: 8000 }, { x: 30000, y: 8000 }], panels: [] });
    const got = read(theirs);
    expect(kinds(got.changes)).toEqual(["obstacle moved", "area reshaped", "area added"]);
    const next = after(got.changes);
    expect(next.obstacles[1]).toMatchObject({ shape: "circle", x: 8000, y: 5000, clearMm: 300 });
    expect(next.segments[0].polygon[1]).toEqual({ x: 24000, y: 0 });
    expect(next.areas).toEqual([theirs.segments[1].polygon]);
    const gone = design();
    gone.segments = [];
    const lost = read(gone).changes.filter((c) => c.kind === "area");
    expect(kinds(lost)).toEqual(["area removed"]);
    expect(after(lost).segments).toEqual([]);
  });

  it("groups moved modules, and takes new and deleted ones", () => {
    const theirs = design(), panels = theirs.segments[0].panels;
    for (const p of panels.slice(5)) p.x += 3000;
    panels.splice(0, 1);
    panels.push({ id: 99, x: 14000, y: 500, w: 1134, h: 2382 });
    const got = read(theirs);
    const mods = got.changes.filter((c) => c.kind === "module");
    expect(got.changes).toEqual(mods);
    const next = after(mods).segments[0].panels;
    const places = (l: typeof next) => l.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort();
    expect(places(next)).toEqual(places(theirs.segments[0].panels));
    expect(new Set(next.map((p) => p.id)).size).toBe(next.length);
  });

  it("finds drawn objects moved, edited, added and deleted", () => {
    const theirs = design(), o = theirs.draw.drawObjects;
    o.l = { ...o.l, t: "line", pts: [{ x: 1000, y: 16000 }, { x: 5000, y: 16000 }, { x: 5000, y: 18000 }] };
    o.c = { ...o.c, t: "circle", c: { x: 9000, y: 13000 }, r: 900 };
    delete o.a;
    o.t = { ...o.t, t: "text", at: { x: 1000, y: 15000 }, text: "Titik kumpul baru", h: 2.5 };
    o.n = { id: "n1", layer: "n", t: "line", pts: [{ x: 15000, y: 15000 }, { x: 17000, y: 17000 }] };
    const got = read(theirs);
    expect(got.changes.map((c) => `${c.how} ${c.name}`).sort()).toEqual(["added Garis baru di Catatan", "moved Garis di Catatan", "removed Busur di Catatan", "reshaped Lingkaran di Catatan", "reshaped Tulisan di Catatan"]);
    const next = after(got.changes);
    expect(next.draw.drawObjects.l).toMatchObject({ pts: (o.l as { pts: unknown }).pts });
    expect(next.draw.drawObjects.c).toMatchObject({ r: 900 });
    expect(next.draw.drawObjects.a).toBeUndefined();
    expect(next.draw.drawObjects.t).toMatchObject({ text: "Titik kumpul baru", h: 2.5 });
    expect(read(theirs, next).changes).toEqual([]);
  });

  it("keeps an arc drawn in CAD an arc", () => {
    const theirs = parseDxf(layoutDxf(parts(design())));
    // As CAD writes it: 30 to 150 degrees against the clock, y up.
    const arc = parseDxf("0\nSECTION\n2\nENTITIES\n0\nARC\n8\nCatatan\n10\n16000\n20\n-16000\n40\n500\n50\n30\n51\n150\n0\nENDSEC\n0\nEOF").paths[0];
    theirs.paths.push(arc);
    const [c] = compare(theirs, { ...design(), exported: parts(design()) }).changes;
    expect(c.kind === "draw" && c.objects![0]).toMatchObject({ t: "arc", layer: "n", c: { x: 16000, y: 16000 }, r: 500 });
    const o = c.kind === "draw" ? (c.objects![0] as { a0: number; sweep: number }) : { a0: 0, sweep: 0 };
    expect([Math.round(o.a0), Math.round(o.sweep)]).toEqual([210, 120]);
  });

  it("stays quick with a few thousand modules and objects", () => {
    const big = design();
    big.segments[0].polygon = [{ x: 0, y: 0 }, { x: 70000, y: 0 }, { x: 70000, y: 130000 }, { x: 0, y: 130000 }];
    big.segments[0].panels = Array.from({ length: 3000 }, (_, i) => ({ id: i + 1, x: (i % 60) * 1154, y: Math.floor(i / 60) * 2400, w: 1134, h: 2382 }));
    for (let i = 0; i < 2000; i++) big.draw.drawObjects[`g${i}`] = { id: `g${i}`, layer: "n", t: "line", pts: [{ x: i * 10, y: 140000 }, { x: i * 10, y: 141000 }] };
    const theirs = structuredClone(big);
    for (const p of theirs.segments[0].panels.slice(0, 600)) p.y += 70000;
    const t = performance.now(), got = read(theirs, big);
    expect(performance.now() - t).toBeLessThan(5000);
    expect(got.changes.every((c) => c.kind === "module")).toBe(true);
  });

  it("refuses a drawing that is not an export of a layout", () => {
    expect(() => compare({ paths: [{ layer: "DINDING", pts: [[0, 0], [1, 1]] }], texts: [], absent: [], mmPerUnit: 1, box: { x: 0, y: 0, w: 1, h: 1 }, skipped: {} }, design())).toThrow(/bukan ekspor/);
  });
});
