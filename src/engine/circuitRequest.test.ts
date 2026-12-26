import { describe, expect, it } from "vitest";
import { circuitRequest, stringInputs } from "./useEngine";

const base = {
  module_characterization_id: "m", inverter_characterization_id: "i",
  inverter_count: 4 as number | "", t_min_c: 15 as number | "", t_min_source: "BMKG",
  t_amb_max_c: 38 as number | "", t_amb_max_source: "BMKG",
};

describe("circuitRequest", () => {
  it("returns null until module and inverter are picked", () => {
    expect(circuitRequest({ ...base, module_characterization_id: undefined })).toBeNull();
  });
  it("needs exactly one of inverter_count / target_dc_ac", () => {
    expect(circuitRequest({ ...base, target_dc_ac: 1.24 })).toHaveProperty("error");
    expect(circuitRequest({ ...base, inverter_count: "" })).toHaveProperty("error");
  });
  it("refuses a temperature without its source (no invented basis)", () => {
    expect(circuitRequest({ ...base, t_min_source: "  " })).toHaveProperty("error");
    expect(circuitRequest({ ...base, t_amb_max_c: "" })).toHaveProperty("error");
  });
  it("builds the helio ELE-30 body", () => {
    expect(circuitRequest({ ...base, noct_c: 45 })).toEqual({
      module_characterization_id: "m", inverter_characterization_id: "i",
      inverter_count: 4, target_dc_ac: null,
      string_length_method: null, manual_min: null, manual_max: null, routing: null,
      t_min_c: 15, t_min_source: "BMKG", t_amb_max_c: 38, t_amb_max_source: "BMKG",
      noct_c: 45, ac_voltage_v: null,
    });
  });
});

describe("circuitRequest manual string length", () => {
  const b = { module_characterization_id: "m", inverter_characterization_id: "i", inverter_count: 4 as number | "",
    t_min_c: 18 as number | "", t_min_source: "PVGIS", t_amb_max_c: 33 as number | "", t_amb_max_source: "PVGIS" };
  it("sends manual 20/20 with a source", () => {
    const r = circuitRequest({ ...b, string_length_method: "manual" as const, string_len_min: 20, string_len_max: 20, string_len_source: "PVsyst" }) as Record<string, unknown>;
    expect(r.string_length_method).toBe("manual"); expect(r.manual_min).toBe(20); expect(r.manual_max).toBe(20);
  });
  it("refuses manual without source or with min > max", () => {
    expect(circuitRequest({ ...b, string_length_method: "manual" as const, string_len_min: 20, string_len_max: 20 })).toHaveProperty("error");
    expect(circuitRequest({ ...b, string_length_method: "manual" as const, string_len_min: 21, string_len_max: 20, string_len_source: "x" })).toHaveProperty("error");
  });
});

describe("string length with optimisers", () => {
  const manual = { ...base, string_length_method: "manual" as const, string_len_min: 6, string_len_max: 59, string_len_source: "datasheet optimiser" };
  const opt = { kind: "optimiser" as const, effPct: 99, per: 2 };
  it("sends lengths the module voltage allows, since the engine cannot model the optimiser voltage", () => {
    expect(circuitRequest(stringInputs(opt, manual, 50.9, 1100))).toMatchObject({ string_length_method: "manual", manual_min: 6, manual_max: 21 });
  });
  it("keeps the length of a plain string project", () => {
    expect(circuitRequest(stringInputs({ kind: "string" }, manual, 50.9, 1100))).toMatchObject({ manual_max: 59 });
  });
});
