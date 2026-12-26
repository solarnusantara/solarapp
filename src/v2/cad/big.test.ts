import { describe, expect, it } from "vitest";
import { PANEL_MAX_A, groupUnits } from "../../pv/acPanels";
import { freeSpots } from "../../pv/freeSpot";
import { overlap } from "../../pv/turned";
import { deriveDesign } from "../design";
import { inverterRows, protection } from "../electrical";
import { layoutScale } from "./planFit";
import { drawingSet } from "./set";
import { plant } from "./plantFixture";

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
it("gives the canvas the very scale that PV-001 is drawn at, on every paper and with a chosen scale", () => {
  for (const [mw, extra] of [[0.1, {}], [2, {}], [2, { paper: "A1" }], [2, { paper: "A4" }], [0.1, { settings: { sheetScales: { layout: 2000 } } }]] as const) {
    const base = plant(mw), layout = { ...base, ...extra, settings: { ...(base as any).settings, ...(extra as any).settings } } as any, d = deriveDesign(layout, null);
    const sheet = drawingSet({ design: d, layout, project: null })!.sheets.find((x) => x.id === "layout")!;
    // A4 is the A3 sheet made smaller, writing and all, so the canvas keeps the proportion of A3.
    const onA3 = (extra as any).paper === "A4" ? drawingSet({ design: d, layout: { ...layout, paper: "A3" }, project: null })!.sheets.find((x) => x.id === "layout")!.scale : sheet.scale;
    expect(layoutScale(d, layout), `${mw} MW ${JSON.stringify(extra)}`).toBe(onA3);
  }
}, 60000);
