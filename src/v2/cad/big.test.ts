import { describe, expect, it } from "vitest";
import { PANEL_MAX_A, groupUnits } from "../../pv/acPanels";
import { freeSpots } from "../../pv/freeSpot";
import { overlap } from "../../pv/turned";
import { deriveDesign } from "../design";
import { inverterRows, protection } from "../electrical";
import { drawingSet } from "./set";

/** Halls of 1600 modules each. */
export const plant = (mw: number): any => {
  const per = 1600, n = Math.ceil((mw * 1e6) / 620 / per); let id = 0;
  return { settings: { system: "Rooftop", areaWidth: 400000, areaHeight: 400000 }, segments: Array.from({ length: n }, (_, k) => { const x = (k % 6) * 60000, y = Math.floor(k / 6) * 110000; return { id: `s${k}`, name: `s${k}`, tilt: 10, azimuth: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, polygon: [{ x: x - 500, y: y - 500 }, { x: x + 46700, y: y - 500 }, { x: x + 46700, y: y + 96600 }, { x: x - 500, y: y + 96600 }], panels: Array.from({ length: per }, (_, i) => ({ id: ++id, x: x + (i % 40) * 1154, y: y + Math.floor(i / 40) * 2402, w: 1134, h: 2382 })) }; }) };
};

describe("a plant of several megawatt", () => {
  const layout = plant(30), d = deriveDesign(layout, null), rows = inverterRows(d), s = d.solution!;
  it("puts every inverter on one AC panel that can be built", () => {
    expect(s.acPanels.length).toBeGreaterThan(5);
    expect(s.acPanels.flatMap((q) => q.units).sort((a, b) => a - b)).toEqual(rows.map((r) => r.index));
    for (const q of s.acPanels) { expect(q.amps).toBeLessThanOrEqual(PANEL_MAX_A); expect(protection(d, rows, q.units[0])!.incomerA).toBeLessThanOrEqual(4000); }
    // No inverter is left over far from its panel, and the farthest one still keeps to the voltage drop.
    expect(Math.max(...rows.map((r) => r.acLengthM))).toBeLessThan(170);
    expect(Math.max(...rows.map((r) => r.acDropPct))).toBeLessThanOrEqual(2);
  });
  it("draws all of it on the paper, places beside the modules, in reasonable time", () => {
    const t = performance.now(), set = drawingSet({ design: d, layout, project: null })!;
    expect(performance.now() - t).toBeLessThan(15000);
    expect(set.blocked).toEqual([]); expect(new Set(set.sheets.map((x) => x.no)).size).toBe(set.sheets.length); expect(new Set(set.sheets.map((x) => x.id)).size).toBe(set.sheets.length);
    let out = 0; for (const q of set.sheets) for (const e of q.ents) for (const p of e.k === "line" ? e.pts : e.k === "area" ? e.rings.flat() : [e]) if (!(p.x >= 0 && p.x <= 420 && p.y >= 0 && p.y <= 297)) out++;
    expect(out).toBe(0);
    for (const i of set.plan.inverters) expect(set.plan.modules.some((m) => overlap({ x: i.x - 500, y: i.y - 350, w: 1000, h: 700 }, m))).toBe(false);
  }, 30000);
  it("leaves a plant that fits one panel as it was", () => { const one = deriveDesign(plant(0.9), null).solution!; expect(one.acPanels).toHaveLength(1); expect(one.acPanels[0]).toMatchObject({ x: one.mdpPin.x, y: one.mdpPin.y }); });
});
it("keeps an inverter alone when it is larger than a panel", () => expect(groupUnits([{ x: 0, y: 0 }, { x: 9, y: 0 }], [5000, 5000])).toEqual([[0], [1]]));
it("finds the nearest free place and does not give it twice", () => { const spot = freeSpots([{ x: 0, y: 0, w: 10000, h: 10000 }]), a = spot(9000, 5000), b = spot(9000, 5000); expect(a.x).toBeGreaterThan(10000); expect(a.x).toBeLessThan(12500); expect(a).not.toEqual(b); });
