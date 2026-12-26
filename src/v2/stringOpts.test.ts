import { describe, expect, it } from "vitest";
import { cableList } from "./cad/cables";
import { drawingSet } from "./cad/set";
import { deriveDesign } from "./design";
import { inverterRows } from "./electrical";
import { starterLayout } from "./quickStart";
import { currentStrings } from "./stringEdit";
import { formatProblem, nameSize, stringOptsOf } from "./stringOpts";
import { stringRuns } from "./stringRuns";
import { projectStrings } from "./stringTest";

const layout = (kwp: number, ground = false) => starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp, ground, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any;
const base = layout(200), plain = deriveDesign(base, null);
const set = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!;
const members = (l: any) => projectStrings(deriveDesign(l, null), l).map((s) => [...s.at].sort((a, b) => a - b).join()).sort();

describe("string route", () => {
  const leap = { ...base, stringRoute: { pattern: "leapfrog", start: "tr", along: "row" } };
  it("changes the path and the ends, never which modules a string has", () => {
    const a = stringRuns(plain)[0], b = stringRuns(deriveDesign(leap, null))[0];
    expect(b.at).not.toEqual(a.at);
    expect(members(leap)).toEqual(members(base));
    expect(set(leap).sheets.find((s) => s.no === "PV-002")!.ents).not.toEqual(set(base).sheets.find((s) => s.no === "PV-002")!.ents);
  });
  it("leaves both ends of a leapfrog string next to each other", () => {
    const d = deriveDesign(leap, null), s = stringRuns(d)[0], a = d.panels[s.at[0]], z = d.panels[s.at.at(-1)!];
    if (Math.abs(a.y - z.y) < a.h / 2) expect(Math.abs(a.x - z.x)).toBeLessThan(2 * a.w);
  });
  it("lets voltage drop and cable lengths follow the drawn path", () => {
    const d = deriveDesign(leap, null), rows = inverterRows(d), list = cableList(d, rows), worst = rows.reduce((a, r) => (r.dcDropPct > a.dcDropPct ? r : a));
    expect(list.cables.find((c) => c.tag === `WD${worst.dcWorst!.name}+`)!.dropPct).toBeCloseTo(worst.dcDropPct, 6);
  });
  it("keeps a hand-wired order", () => {
    const list = currentStrings(plain, base), mine = { ...list[0], modules: [...list[0].modules].reverse(), ordered: true };
    const l = { ...base, electricalConfig: { inverterId: plain.solution!.inverter.id, inverterCount: plain.solution!.inverterCount, manualStrings: [mine, ...list.slice(1)] } };
    const d = deriveDesign(l, null);
    expect(stringRuns(d)[0].at.map((i) => d.panels[i].id)).toEqual(mine.modules);
  });
  it("works on a turned ground plant of a few thousand modules", () => {
    const l = { ...layout(2000, true), stringRoute: { pattern: "leapfrog", start: "br", along: "col" } };
    l.segments = l.segments.map((s: any) => ({ ...s, rotation: 20, panels: s.panels.map((p: any) => ({ ...p, rot: 20 })) }));
    const d = deriveDesign(l, null), t = performance.now(), runs = stringRuns(d);
    expect(runs.reduce((a, r) => a + r.at.length, 0)).toBeGreaterThan(2500);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe("string numbering", () => {
  const named = { ...base, stringNumbering: { format: "INV{i}-S{ss}", order: "susunan" } };
  it("changes every sheet, cable tag, label and test form", () => {
    const s = set(named), text = s.sheets.flatMap((x) => x.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])));
    expect(text).toContain("INV1-S01");
    expect(text).not.toContain("1.01");
    expect(cableList(deriveDesign(named, null)).cables.map((c) => c.tag)).toContain("WDINV1-S01+");
    expect(projectStrings(deriveDesign(named, null), named)[0]).toMatchObject({ name: "INV1-S01", key: "1.01" });
  });
  it("numbers left to right when asked, and keeps the key of each string", () => {
    const l = { ...base, stringNumbering: { format: "S{nnn}", order: "kiri" } }, a = projectStrings(deriveDesign(l, null), l), d = deriveDesign(l, null);
    expect(a.map((s) => s.name)[0]).toBe("S001");
    const x = a.filter((s) => s.inverter === 0).map((s) => d.panels[s.at[0]].x);
    expect(x).toEqual([...x].sort((p, q) => p - q));
    expect(new Set(a.map((s) => s.key)).size).toBe(a.length);
  });
  it("refuses a format that would repeat, and ignores bad saved shapes", () => {
    expect(formatProblem("S{s}")).not.toBeNull();
    expect(formatProblem("{i}<{s}>")).not.toBeNull();
    expect(formatProblem("{i}.{m}.{p}")).toBeNull();
    expect(stringOptsOf({ stringNumbering: { format: "x" }, stringRoute: { pattern: "zig" } })).toEqual({ route: null, naming: null });
    expect(deriveDesign(null, null).stringOpts).toEqual({ route: null, naming: null });
  });
});

describe("nameSize", () => {
  it("keeps the big size when the names have room and shrinks only while they cover each other", () => {
    const a = { x: 0, y: 0, t: "1.01" };
    expect(nameSize([a, { x: 10, y: 0, t: "1.02" }], 1, 0.3)).toBe(1);
    const near = nameSize([a, { x: 1.8, y: 0, t: "1.02" }], 1, 0.3);
    expect(near).toBeLessThan(1);
    expect(near).toBeGreaterThan(0.3);
    expect(nameSize([a, a], 1, 0.3)).toBe(0.3);
  });
});
