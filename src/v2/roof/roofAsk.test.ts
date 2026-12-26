import { describe, expect, it } from "vitest";
import { EngineError, engineErrorMessage } from "../../engine/client";
import { p90Note } from "../../engine/conditionModel";
import { designKey, engineNote } from "../../engine/designKey";
import { buildSimulationInput } from "../../engine/inputBuilder";
import { layoutToScene } from "../../engine/sceneAdapter";
import { unknownSlopes } from "../../pv/roofPlanes";
import { withRoofType } from "../RoofTypeAsk";

const layout: any = {
  settings: { survey: { surveyor: "A" } },
  segments: ["a", "b"].map((id, i) => ({ id, polygon: [{ x: i * 9000, y: 0 }, { x: i * 9000 + 8000, y: 0 }, { x: i * 9000 + 8000, y: 9000 }], tilt: 20, azimuth: 90, panels: [] })),
};
const blocked = (doc: any) => layoutToScene(doc).blocking.some((b) => b.code === "ROOF_SLOPE_UNKNOWN");

describe("the roof type asked in the message", () => {
  it("opens the run at once, keeps the rest of the survey, and can be taken back", () => {
    expect(blocked(layout)).toBe(true);
    const picked = withRoofType(layout, "Genteng");
    expect(blocked(picked)).toBe(false);
    expect(picked.settings.survey).toEqual({ surveyor: "A", roofType: "Genteng" });
    const back = withRoofType(picked, "");
    expect(back.settings.survey).toEqual(layout.settings.survey);
    expect(unknownSlopes(back, false)).toHaveLength(2);
  });
  it("labels a run from before the roof type, never as current", () => {
    const run: any = { design_key: "1-old", ran_at: "2026-12-01T03:00:00Z", output: { annual_p50_kwh: 345431 }, components: { module: {}, inverter: {} }, circuit_auto: { circuit: {} }, weather_used: {}, input: {} };
    expect(engineNote(run, layout)).toMatchObject({ id: "stale", beforeRoofType: true });
    expect(engineNote(run, layout)!.body).toContain("345,4 MWh");
    const picked = withRoofType(layout, "Genteng");
    expect(engineNote(run, picked)!.beforeRoofType).toBeUndefined();
    expect(engineNote({ ...run, design_key: designKey(picked) }, picked)).toBeNull();
  });
});

const build = (nameplateW?: number) => buildSimulationInput({
  projectName: "P", regionId: "r", nameplateW,
  adapter: { ...layoutToScene({ site: null, segments: [] }), moduleWp: 580, moduleCount: 10, latitude: -7, longitude: 110, blocking: [] },
  inputs: { racking: "flush_mount", inverter_ac_kw: 5, pln_tariff_code: "I-3", contracted_power_kva: 100, monthly_consumption_kwh: 1, load_profile_type: "industri", capex_per_kwp_idr: 1 },
});

describe("module watts", () => {
  it.each([580.008, 579.768])("sends the library nameplate %f for a 580 W layout", (w) => expect(build(w).input?.module_power_wp).toBe(w));
  it("keeps the layout watts when the library cannot be read", () => expect(build().input?.module_power_wp).toBe(580));
  it("blocks a real difference and says why", () => {
    expect(build(581.202).input).toBeUndefined();
    expect(build(581.202).errors!.join()).toMatch(/580 W.*581,2 W/);
  });
});

describe("engine refusals in plain words", () => {
  const refusal = (code: string, message: string) => new EngineError(422, code, { message });
  it("names the inverter and what its datasheet lacks", () => {
    const e = refusal("characterization_not_parsed", "Karakterisasi (ADR-0032). Inverter: inverter datasheet belum dapat dimodelkan engine; field kurang: Vdc maks, jumlah MPPT");
    const text = engineErrorMessage(e, "Merek X-10");
    expect(text).toContain("Inverter Merek X-10");
    expect(text).toContain("belum mengisi Vdc maks, jumlah MPPT.");
    expect(text).not.toMatch(/ADR|field kurang/);
  });
  it("rewrites the watt mismatch", () => {
    expect(engineErrorMessage(refusal("module_power_mismatch", "module_power_wp (580) harus sama dengan nameplate SKU (581.202 W, datasheet)"))).toMatch(/580 W.*581,2 W/);
  });
  it.each(["needs_multi_year_weather", "needs_uncertainty_inputs", "needs_iav", "not_in_plan", "something_new"])("never prints the P90 code %s", (s) => expect(p90Note(s)).not.toContain(s));
});
