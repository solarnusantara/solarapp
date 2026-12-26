import { describe, expect, it } from "vitest";
import { deriveDesign } from "../v2/design";
import { plant } from "../v2/cad/plantFixture";
import { autoInputs, ownInputs, sameModel, tariffCode, withAuto } from "./autoInputs";
import { buildSimulationInput } from "./inputBuilder";
import { circuitRequest } from "./useEngine";
import { EMPTY_ENGINE_INPUTS, type ComponentSku } from "./types/local";

const sku = (kind: "module" | "inverter", model: string, w: number): ComponentSku => ({ id: `${kind}-1`, kind, manufacturer: "x", model, nameplate_w: w, characterizations: [{ id: `${kind}-c`, source: "pan", is_default: true }] });
const d = deriveDesign(plant(0.9), null), parts = { module: sku("module", "m", 620), inverter: sku("inverter", "i", 150000), done: true };
const bills: any = { tariffGroup: "I3/TM", installedKva: 1100, months: [{ kwhTotal: 100000 }, { kwhTotal: 200000 }, { kwhTotal: 0 }] }, economics: any = { capexIdr: d.dcKwp! * 9_500_000 };
const errors = (inputs: any) => buildSimulationInput({ projectName: "p", regionId: "r", inputs, adapter: { blocking: [], warnings: [], moduleWp: 620, moduleCount: 10, latitude: -7, longitude: 110, scene: { field_segments: [], keepouts: [] } } as any }).errors ?? [];

describe("inputs of the full calculation", () => {
  it("needs nothing typed when the project has its bills and capex", () => {
    const a = autoInputs({ design: d, bills, economics, parts, saved: EMPTY_ENGINE_INPUTS }), all = withAuto(EMPTY_ENGINE_INPUTS, a.values);
    expect(a.missing).toEqual([]); expect(errors(all)).toEqual([]);
    expect(circuitRequest(all)).toMatchObject({ inverter_count: d.solution!.inverterCount, manual_max: d.solution!.chosenModulesPerString, target_dc_ac: null });
    expect(all).toMatchObject({ pln_tariff_code: "I-3", monthly_consumption_kwh: 150000, capex_per_kwp_idr: 9500000 });
    expect(a.fields.every((f) => f.from)).toBe(true);
  });
  it("names everything that is missing at once, and invents none of it", () => {
    const a = autoInputs({ design: d, bills: null, economics: null, parts: { module: null, inverter: null, done: true }, saved: EMPTY_ENGINE_INPUTS });
    expect(a.missing.map((m) => m.to)).toEqual(["layout", "string", "calculator", "economics"]);
    expect(a.values.pln_tariff_code).toBeUndefined(); expect(a.values.capex_per_kwp_idr).toBeUndefined();
  });
  it("lets a typed value win and stores only that", () => {
    const saved = { ...EMPTY_ENGINE_INPUTS, inverter_count: 9, t_min_c: 12 }, a = autoInputs({ design: d, bills, economics, parts, saved }), all = withAuto(saved, a.values);
    expect(all.inverter_count).toBe(9); expect(all.t_min_c).toBe(12);
    expect(ownInputs({ ...all, contracted_power_kva: 555 }, a.values)).toEqual({ ...EMPTY_ENGINE_INPUTS, inverter_count: 9, t_min_c: 12, contracted_power_kva: 555 });
  });
  it("does not add a count next to a chosen ratio", () => expect(autoInputs({ design: d, bills, economics, parts, saved: { ...EMPTY_ENGINE_INPUTS, target_dc_ac: 1.2 } }).values.inverter_count).toBeUndefined());
  it("matches a model by name and power only", () => {
    const list = [sku("module", "LR8-66HGD-600M", 600), sku("module", "LR8-66HGD-620 Wp", 620)];
    expect(sameModel(list, "module", "LR8 66HGD 620", 620)?.model).toBe("LR8-66HGD-620 Wp");
    expect(sameModel(list, "module", "LR8-66HGD-640M", 640)).toBeNull();
  });
  it("reads tariff codes as people write them", () => expect(["I3/TM", "B-2", "r1", "I-4/TT"].map(tariffCode)).toEqual(["I-3", "B-2", "R-1", "I-4"]));
});
