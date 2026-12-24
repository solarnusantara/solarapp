import { describe, expect, it } from "vitest";
import type { ManualString } from "../electricalEngine";
import { designKey } from "../engine/designKey";
import { withManualStrings } from "../engine/manualStrings";
import { drawingSet } from "./cad/set";
import { deriveDesign } from "./design";
import { inverterRows, unequalMppts } from "./electrical";
import { starterLayout } from "./quickStart";
import { currentStrings, freeMppt, give, take } from "./stringEdit";

const base = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp: 200, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any;
const auto = deriveDesign(base, null), list = currentStrings(auto, base);
const withStrings = (manualStrings: ManualString[] | null, more: object = {}) => ({ ...base, electricalConfig: { inverterId: auto.solution!.inverter.id, inverterCount: auto.solution!.inverterCount, manualStrings, ...more } });
const read = (l: any) => deriveDesign(l, null).solution!;

describe("strings by hand", () => {
  it("starts from the automatic ones and changes nothing by itself", () => {
    expect(list.length).toBe(auto.solution!.totalStrings);
    const l = withStrings(list), d = deriveDesign(l, null), a = deriveDesign(withStrings(null), null), pick = (x: typeof d) => inverterRows(x).map((r) => [r.strings, r.modules, r.unassigned, r.mppt.map((m) => [m.strings, m.modules, m.longest])]);
    expect(pick(d)).toEqual(pick(a));
    expect([d.solution!.stringVocColdV, d.solution!.totalStrings]).toEqual([a.solution!.stringVocColdV, a.solution!.totalStrings]);
    expect(drawingSet({ design: d, layout: l, project: null })!.strings!.spare).toEqual(drawingSet({ design: a, layout: base, project: null })!.strings!.spare);
  });
  it("uses the longest string for the highest voltage and the shortest for the lowest", () => {
    const n = list[0].modules.length, s = read(withStrings(give(list, 0, list[1].modules.slice(0, 2))));
    expect(s.stringVocColdV).toBeCloseTo((n + 2) * s.vocColdPerMod, 0);
    expect(s.stringVmpHotV).toBeCloseTo(Math.min(n - 2, ...list.slice(2).map((x) => x.modules.length)) * s.vmpHotPerMod, 0);
  });
  it("draws each string with exactly its own modules and reports the loose ones", () => {
    const cut = take(list, list[0].modules.slice(0, 3)), l = withStrings(cut), d = deriveDesign(l, null), p = drawingSet({ design: d, layout: l, project: null })!.strings!;
    const ids = (at: number[]) => at.map((i) => d.panels[i].id).sort((a, b) => a - b);
    expect(p.strings.map((x) => ids(x.at)).sort()).toEqual(cut.map((x) => [...x.modules].sort((a, b) => a - b)).sort());
    expect(p.spare).toHaveLength(d.modules - cut.reduce((a, x) => a + x.modules.length, 0));
    expect(inverterRows(d).reduce((a, r) => a + r.unassigned, 0)).toBe(p.spare.length);
  });
  it("flags unequal strings in parallel and an MPPT with too many", () => {
    const all = list.map((x) => ({ ...x, mppt: x.inverter === 0 ? 1 : x.mppt })), s = read(withStrings(all)), v = s.validations.find((x) => x.id === "mppt-inputs")!;
    const inputs = Math.max(1, Math.round(s.inverter.totalDcInputs / s.inverter.mpptCount));
    if (all.filter((x) => x.inverter === 0).length > inputs) expect(v.status).toBe("fail");
    const two = [{ inverter: 0, mppt: 1, modules: list[0].modules }, { inverter: 0, mppt: 1, modules: list[1].modules.slice(2) }];
    expect(inverterRows(deriveDesign(withStrings(two), null))[0].mppt[0].check).toBe("error");
    expect(unequalMppts(deriveDesign(withStrings(give(list, 0, [list[1].modules[0]])), null))[0]).toMatch(/^INV-1 MPPT 1 \(\d+ dan \d+ modul\)$/);
    expect(unequalMppts(auto)).toEqual([]);
  });
  it("fails an MPPT whose string is above the voltage limit of the inverter", () => {
    const d = deriveDesign(withStrings(give(list, 0, list[1].modules.slice(0, 9))), null), row = inverterRows(d)[0].mppt[0];
    expect(row.longest * d.solution!.vocColdPerMod).toBeGreaterThan(d.solution!.inverter.maxDcVoltageV);
    expect(row.check).toBe("error");
  });
  it("keeps what still exists after the layout changed, and says so", () => {
    const gone = list[0].modules[0], seg = base.segments[0], l = { ...withStrings(list), segments: [{ ...seg, panels: seg.panels.filter((p: any) => p.id !== gone) }] }, s = read(l);
    expect(s.manualStrings![0].modules).toEqual(list[0].modules.slice(1));
    expect(s.validations.find((v) => v.id === "manual-strings")).toMatchObject({ status: "warn", label: "String manual tidak lengkap lagi" });
    const refilled = read({ ...l, segments: [{ ...seg, panels: seg.panels.map((p: any) => ({ ...p, id: p.id + 1e6 })) }] });
    expect([refilled.manualStrings, refilled.totalStrings]).toEqual([null, auto.solution!.totalStrings]);
    expect(refilled.validations.find((v) => v.id === "manual-strings")?.label).toBe("String manual tidak dipakai");
  });
  it("never has a module twice", () => {
    const moved = give(list, 1, list[0].modules.slice(0, 2)), ids = moved.flatMap((x) => x.modules);
    expect(new Set(ids).size).toBe(ids.length);
    expect(freeMppt([{ inverter: 0, mppt: 1, modules: [] }, { inverter: 1, mppt: 2, modules: [] }], 0, 3)).toBe(2);
  });
  it("makes an earlier Hitung out of date, but leaves projects without them alone", () => {
    expect(designKey(withStrings(list))).not.toBe(designKey(withStrings(give(list, 1, [list[0].modules[0]]))));
    expect(designKey(withStrings(null))).toBe(designKey({ ...base, electricalConfig: { inverterId: auto.solution!.inverter.id, inverterCount: auto.solution!.inverterCount } }));
  });
});

describe("the engine's circuit with hand-drawn strings", () => {
  const module = (n: number) => ({ type: "module", id: `seg-a-m${n}` }), wire = (id: string, from: string, to: string) => ({ id, from_node: from, to_node: to, cross_section_mm2: 6 });
  const r = { issues: [{ code: "x" }], circuit: { positions: [], nodes: [{ type: "pcc", id: "pcc" }, { type: "inverter", id: "inv-1", mppt_inputs: [{ mppt_id: "m1", string_ids: ["s1"] }, { mppt_id: "m2", string_ids: ["s2"] }] }, ...[1, 2, 3, 4, 5].map(module), { type: "string", id: "s1", module_ids: ["seg-a-m1", "seg-a-m2"] }, { type: "string", id: "s2", module_ids: ["seg-a-m3", "seg-a-m4"] }], conductors: [wire("cond-inv-1-mdp", "inv-1", "mdp"), wire("cond-s1", "s1", "inv-1"), wire("cond-s2", "s2", "inv-1")] },
    stringing: [{ inverter_id: "inv-1", total_module_count: 5, total_dc_kwp: 5, strings: [] }] } as any;
  it("replaces strings, inputs and cables together", () => {
    const c = withManualStrings(r, [{ inverter: 0, mppt: 2, modules: [1, 3, 5] }, { inverter: 0, mppt: 2, modules: [2] }])!, nodes = c.circuit.nodes as any[];
    expect(nodes.filter((n) => n.type === "string").map((n) => n.module_ids)).toEqual([["seg-a-m1", "seg-a-m3", "seg-a-m5"], ["seg-a-m2"]]);
    expect(nodes.find((n) => n.type === "inverter").mppt_inputs.map((m: any) => m.string_ids)).toEqual([[], ["str-manual-1", "str-manual-2"]]);
    expect(c.circuit.conductors.map((x) => [x.from_node, x.to_node])).toEqual([["inv-1", "mdp"], ["str-manual-1", "inv-1"], ["str-manual-2", "inv-1"]]);
    expect(c.stringing[0]).toMatchObject({ string_count: 2, strung_module_count: 4, total_module_count: 5, mppt_string_counts: [0, 2], unstrung_module_ids: ["seg-a-m4"], strung_dc_kwp: 4 });
  });
  it("refuses a string the plant has no place for", () => {
    expect(withManualStrings(r, [{ inverter: 1, mppt: 1, modules: [1] }])).toBeNull();
    expect(withManualStrings(r, [{ inverter: 0, mppt: 3, modules: [1] }])).toBeNull();
    expect(withManualStrings(r, [{ inverter: 0, mppt: 1, modules: [9] }])).toBeNull();
  });
});
