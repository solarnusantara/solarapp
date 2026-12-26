import { beforeEach, describe, expect, it } from "vitest";
import { plant } from "./cad/plantFixture";
import { deriveDesign } from "./design";
import { drawingSet } from "./cad/set";
import { spotsOf } from "./Companion";
import { fresh, getPick, inverterPick, pickOfRef, refsOf, setPick, stringPick } from "./pick";
import { stringRuns } from "./stringRuns";
import { zoomAt } from "./useView";

const layout = plant(0.9), d = deriveDesign(layout, null), runs = stringRuns(d);
beforeEach(() => setPick(null));

describe("one thing pointed at, shown on every drawing", () => {
  it("turns a module on the roof into its string", () => {
    const s = runs[3], p = fresh(d, { kind: "module", id: d.panels[s.at[2]].id });
    expect(p).toEqual(stringPick(d, s.key));
    expect(p!.kind === "string" && p!.ids).toHaveLength(s.at.length);
  });
  it("lets go of a string that is no longer there", () => {
    expect(fresh(d, { kind: "string", key: "gone", name: "x", inverter: 0, ids: [1] })).toBeNull();
    expect(inverterPick(d, 9999)).toBeNull();
    setPick(stringPick(d, runs[0].key)); expect(getPick()?.kind).toBe("string");
  });
  it("finds every string on the string sheets and every inverter on the single line diagram", () => {
    const set = drawingSet({ design: d, layout, project: null })!;
    const on = (id: string) => new Set(set.sheets.filter((s) => s.id.startsWith(id)).flatMap((s) => spotsOf(s.ents).map((x) => x.ref)));
    const strings = on("string"), sld = on("sld");
    for (const s of runs) { expect(strings.has(`str:${s.key}`)).toBe(true); expect(pickOfRef(d, `str:${s.key}`)).toEqual(stringPick(d, s.key)); }
    for (let i = 0; i < d.solution!.inverterCount; i++) { expect(sld.has(`inv:${i}`)).toBe(true); expect(refsOf(d, inverterPick(d, i))).toContain(`inv:${i}`); }
    for (const s of set.sheets) for (const x of spotsOf(s.ents)) expect(Object.values(x.box).every(Number.isFinite)).toBe(true);
  });
});

it("zooms around the pointer and never past the whole sheet", () => {
  const all = [0, 0, 420, 297] as const, v = zoomAt(all, all, { x: 105, y: 99 }, 2);
  expect(v[2]).toBe(210); expect((105 - v[0]) / v[2]).toBeCloseTo(0.25); expect((99 - v[1]) / v[3]).toBeCloseTo(1 / 3);
  expect(zoomAt(v, all, { x: 0, y: 0 }, 0.1)).toBe(all);
});
