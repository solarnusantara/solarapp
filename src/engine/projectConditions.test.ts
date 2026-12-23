import { describe, expect, it } from "vitest";
import { changedLosses, mergeConditions, wantedConditions } from "./projectConditions";
import type { ConditionSet } from "./types";

const twelve = (v: number) => Array(12).fill(v);
const builtIn = {
  soiling_pct: twelve(2), mismatch: { pct: 2, sigma_irradiance_pct: null }, lid: { mode: "not_applied" }, dc_wiring: { mode: "not_applied" }, ac_loss: { mode: "not_applied" },
  availability: { mode: "not_applied" }, temperature_model: { model: "sapm", a: -3.56, b: -0.075, delta_t: 3 }, albedo: twelve(0.2),
} as unknown as ConditionSet;
const project = { soilingFlatPct: 2.8, mismatchLossPct: 1.2, lidLossPct: 1, dcWiringLossPct: 1.5, acWiringLossPct: 0, availabilityPct: 99 };

describe("project losses in the full calculation", () => {
  it("says the project's losses in the engine's words", () => {
    const w = wantedConditions(project, "flush_mount", builtIn);
    expect(w.soiling_pct).toEqual(twelve(2.8));
    expect(w.availability).toEqual({ mode: "annual", pct: 1 });
    expect(w.ac_loss).toEqual({ mode: "not_applied" });
    expect(w.temperature_model).toMatchObject({ a: -2.98 });
    expect(wantedConditions(project, "fixed_tilt", builtIn).temperature_model).toEqual(builtIn.temperature_model);
  });
  it("replaces built-in values and leaves the rest of the set alone", () => {
    const m = mergeConditions(builtIn, wantedConditions(project, "flush_mount", builtIn), builtIn, null);
    expect(m.changed).toBe(true);
    expect(m.kept).toEqual([]);
    expect(m.params.lid).toEqual({ mode: "pct", pct: 1 });
    expect(m.params.albedo).toEqual(builtIn.albedo);
  });
  it("follows the project later, and never overwrites what somebody set by hand", () => {
    const first = mergeConditions(builtIn, wantedConditions(project, "flush_mount", builtIn), builtIn, null);
    const cur = { ...first.params, lid: { mode: "pct", pct: 2.5 } } as ConditionSet;
    const m = mergeConditions(cur, wantedConditions({ ...project, soilingFlatPct: 4, lidLossPct: 1.4 }, "flush_mount", builtIn), builtIn, first.applied);
    expect(m.params.soiling_pct).toEqual(twelve(4));
    expect(m.params.lid).toEqual({ mode: "pct", pct: 2.5 });
    expect(m.kept).toEqual(["penurunan awal modul"]);
    expect("lid" in m.applied).toBe(false);
  });
  it("writes nothing when nothing changed", () => {
    const w = wantedConditions(project, "flush_mount", builtIn), first = mergeConditions(builtIn, w, builtIn, null);
    expect(mergeConditions(first.params, w, builtIn, first.applied).changed).toBe(false);
  });
  it("notices losses that changed after the run", () => {
    const { applied } = mergeConditions(builtIn, wantedConditions(project, "flush_mount", builtIn), builtIn, null);
    const own = new Set(["soilingFlatPct", "mismatchLossPct", "weatherVariabilityPct"]);
    expect(changedLosses(applied, project, own)).toEqual([]);
    expect(changedLosses(applied, { ...project, soilingFlatPct: 5 }, own)).toEqual(["debu"]);
    expect(changedLosses(undefined, { ...project, soilingFlatPct: 5 }, own)).toEqual([]);
  });
});
