import { describe, expect, it } from "vitest";
import { acVoltageLabel, mapHelioInverter, mapHelioItems, mapHelioModule, type HelioCatalogItem } from "./helioCatalog";

const sku = { id: "s1", kind: "module", manufacturer: "Acme", model: "M1", nameplate_w: 600, width_m: 1.134, height_m: 2.278, spec_source: "PAN" };
const modCard = { model_type: "pvsyst", p_nom_w: 600, voc_v: 50, isc_a: 15, vmp_v: 42, imp_a: 14.3, n_cells_series: 120 };

describe("helio catalog mapping", () => {
  it("maps a module and leaves missing values undefined (no defaults)", () => {
    const m = mapHelioModule({ sku, characterization_id: "c", characterization_source: "pan", card: modCard, not_modeled_reason: null })!;
    expect(m.id).toBe("helio:s1");
    expect(m.widthMm).toBe(1134);
    expect(m.depthMm).toBeUndefined();
    expect(m.maxSeriesFuse).toBeUndefined();
    expect(m.tempCoeffPmax).toBeUndefined();
    expect(m.bifacial).toBeUndefined();
    expect(m.efficiencyPct).toBeCloseTo((600 / (1.134 * 2.278 * 1000)) * 100, 6);
  });

  it("omits efficiency when a dimension is missing", () => {
    const m = mapHelioModule({ sku: { ...sku, width_m: null }, characterization_id: null, characterization_source: null, card: modCard, not_modeled_reason: null })!;
    expect(m.efficiencyPct).toBeUndefined();
  });

  it("maps an inverter: MPPT range and total inputs only when both parts exist", () => {
    const item: HelioCatalogItem = {
      sku: { id: "i1", kind: "inverter", manufacturer: "Acme", model: "I1", nb_mppt: 4 },
      characterization_id: null, characterization_source: null, not_modeled_reason: null,
      card: { model_type: "ond", p_nom_ac_w: 100000, v_mpp_min_v: 500, nb_mppt: 4, v_out_v: 400 },
    };
    const i = mapHelioInverter(item)!;
    expect(i.ratedPowerKw).toBe(100);
    expect(i.mpptVoltageRangeV).toBeUndefined();
    expect(i.totalDcInputs).toBeUndefined();
    expect(i.acVoltage).toBe("400 V 3-Ph");
  });

  it("sends card:null items to unmodeled, never to the calculation stores", () => {
    const r = mapHelioItems("module", [{ sku, characterization_id: null, characterization_source: null, card: null, not_modeled_reason: "Belum ada PAN" }]);
    expect(r.modules).toHaveLength(0);
    expect(r.unmodeled[0].reason).toBe("Belum ada PAN");
  });
  it("reads the phase from the AC voltage and totals per-MPPT current from a datasheet", () => {
    const item: HelioCatalogItem = {
      sku, characterization_id: "c", characterization_source: "datasheet", not_modeled_reason: null,
      card: { model_type: "datasheet", p_nom_ac_w: 30000, v_mpp_min_v: 200, v_mpp_max_v: 950, v_dc_max_v: 1100,
              nb_mppt: 3, strings_per_mppt: 2, i_max_per_mppt_a: 30, v_out_v: 400, v_dc_nom_v: 600 },
    };
    const i = mapHelioInverter(item)!;
    expect(i.acVoltage).toBe("400 V 3-Ph");
    expect(i.maxDcCurrentA).toBe(90);
    expect(i.totalDcInputs).toBe(6);
    expect(acVoltageLabel(230)).toBe("230 V 1-Ph");
    expect(acVoltageLabel(300)).toBe("300 V");
    expect(acVoltageLabel(undefined)).toBeUndefined();
  });
});
