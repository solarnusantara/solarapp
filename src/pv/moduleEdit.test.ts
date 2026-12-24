import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { addModule, moveModules } from "./moduleEdit";
import { covers } from "./turned";

const none = { obstacles: [], walkways: [] };
const make = (p: Partial<FieldSegment> = {}): FieldSegment => {
  const s = { id: "a", name: "Segmen A", color: "", polygon: [{ x: 0, y: 0 }, { x: 20000, y: 0 }, { x: 20000, y: 12000 }, { x: 0, y: 12000 }], orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, panels: [], visible: true, ...p } as FieldSegment;
  return { ...s, panels: p.panels ?? generatePanelsForSegment(s) };
};
const mid = (p: { x: number; y: number; w: number; h: number }) => ({ x: p.x + p.w / 2, y: p.y + p.h / 2 });
const ok = (e: ReturnType<typeof addModule>) => { if ("why" in e) throw new Error(e.why); return e; };

describe("one module by hand", () => {
  it.each([["level", {}], ["turned", { rotation: 20, polygon: [{ x: 5000, y: 0 }, { x: 25000, y: 7000 }, { x: 21000, y: 20000 }, { x: 0, y: 12000 }] }], ["on tables", { tableRows: 1, rowSpacing: 900 }], ["in pairs with paths", { groupCols: 2, colSpacing: 500 }], ["single with paths", { groupCols: 1, colSpacing: 500, tableRows: 1, rowSpacing: 900 }], ["on a slope", { slopeNorth: 0, tilt: 30 }]] as Array<[string, Partial<FieldSegment>]>)("puts a deleted module back exactly, %s", (_, p) => {
    const full = make(p), gone = full.panels[Math.floor(full.panels.length / 2)], seg = { ...full, panels: full.panels.filter((x) => x.id !== gone.id) }, c = mid(gone);
    const e = ok(addModule([seg], "a", { x: c.x + 200, y: c.y - 300 }, none)), back = e.segments[0].panels.find((x) => x.id === e.ids[0])!;
    expect(Math.hypot(mid(back).x - c.x, mid(back).y - c.y)).toBeLessThan(1);
    expect([back.w, back.h, back.rot]).toEqual([gone.w, gone.h, gone.rot]);
    expect(full.panels.some((x) => x.id === back.id)).toBe(false);
  });
  it("stands where it was clicked in an empty segment", () => {
    const e = ok(addModule([make({ panels: [] })], "a", { x: 9000, y: 6000 }, none));
    expect(covers(e.segments[0].panels[0], { x: 9000, y: 6000 })).toBe(true);
    expect(mid(e.segments[0].panels[0])).toEqual({ x: 9000, y: 6000 });
  });
  it("says why there is no room", () => {
    const empty = make({ panels: [] }), at = { x: 9000, y: 6000 };
    expect(addModule([empty], "a", { x: 100, y: 100 }, none)).toEqual({ why: "Keluar dari Segmen A, termasuk setback 0,3 m." });
    expect(addModule([empty], "a", at, { obstacles: [{ id: 1, x: 8500, y: 5500, w: 1000, h: 1000, label: "Skylight" }], walkways: [] })).toEqual({ why: "Menimpa Skylight." });
    expect(addModule([make({ panels: [], maxKwp: 0.5 })], "a", at, none)).toMatchObject({ why: expect.stringContaining("0,5 kWp") });
    expect(addModule([empty, { ...make(), id: "b", name: "Segmen B" }], "a", at, none)).toEqual({ why: "Menimpa modul di Segmen B." });
    const full = make();
    expect(addModule([full], "a", mid(full.panels[0]), none)).toEqual({ why: "Menimpa modul lain." });
  });
});

describe("moving modules", () => {
  const full = make(), last = full.panels[full.panels.length - 1], one = { ...full, panels: [full.panels[0], last] };
  it("moves only the chosen ones and keeps their numbers", () => {
    const e = ok(moveModules([one], new Set([last.id]), { x: -3000, y: -100 }, none));
    expect(e.segments[0].panels[0]).toEqual(full.panels[0]);
    expect(e.segments[0].panels[1]).toEqual({ ...last, x: last.x - 3000, y: last.y - 100 });
  });
  it("clicks into line with the ones that stay", () => {
    const p = one.panels[0], e = ok(moveModules([one], new Set([last.id]), { x: p.x + 1154 - last.x + 90, y: p.y - last.y - 70 }, none, { lead: last.id, tol: 150 })), m = e.segments[0].panels[1];
    expect([m.x, m.y].map((v) => Math.round(v))).toEqual([p.x + 1154, p.y].map((v) => Math.round(v)));
  });
  it("clicks into line across a path", () => {
    const pairs = make({ groupCols: 2, colSpacing: 500 }), third = pairs.panels[2], two = { ...pairs, panels: [pairs.panels[1], third] };
    const m = ok(moveModules([two], new Set([third.id]), { x: 80, y: 60 }, none, { lead: third.id, tol: 150 })).segments[0].panels[1];
    expect([m.x, m.y].map(Math.round)).toEqual([third.x, third.y].map(Math.round));
  });
  it("refuses to land on another module or outside", () => {
    expect(moveModules([full], new Set([last.id]), { x: -1154, y: 0 }, none)).toEqual({ why: "Menimpa modul lain." });
    expect(moveModules([one], new Set([last.id]), { x: 5000, y: 0 }, none)).toMatchObject({ why: expect.stringContaining("Keluar") });
    // Neighbours that move together do not block each other.
    expect("why" in moveModules([{ ...full, panels: full.panels.slice(0, 5) }], new Set(full.panels.slice(0, 5).map((p) => p.id)), { x: 500, y: 0 }, none)).toBe(false);
  });
});
