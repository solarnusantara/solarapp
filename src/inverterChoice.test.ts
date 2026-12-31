import { describe, expect, it } from "vitest";
import { ELECTRICAL_DEFAULTS, isLowVoltage, recommendInverter, solveElectricalDesign } from "./electricalEngine";
import { AUTHENTIC_INVERTERS } from "./pvDatabase";

describe("automatic inverter choice", () => {
  it("never picks an 800 V inverter for a 400 V connection", () => {
    // 149 and 285 kWp picked the 800 V SG125HX once its real voltage was in the catalogue.
    for (let kwp = 5; kwp <= 6000; kwp = Math.round(kwp * 1.07 + 1)) expect(isLowVoltage(recommendInverter(kwp).inverter), `${kwp} kWp`).toBe(true);
  });

  it("holds the SG125HX values of the Sungrow datasheet", () => {
    expect(AUTHENTIC_INVERTERS.find((i) => i.id === "sungrow-sg125hx")).toMatchObject({
      acVoltage: "800 Vac 3-Ph", maxAcCurrentA: 90.2, maxDcVoltageV: 1500, mpptVoltageRangeV: [500, 1500], mpptCount: 6, totalDcInputs: 12,
    });
  });

  it("warns instead of silently replacing an inverter missing from the loaded catalog", () => {
    const panels = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, x: i * 1200, y: 0, w: 1134, h: 2382 }));
    const sol = solveElectricalDesign(panels, 650, 1134, 2382, 30000, 10000, {
      ...ELECTRICAL_DEFAULTS,
      inverterId: "missing-db-inverter-id",
      inverterCount: 1,
      acCableId: "",
      inverterPins: [],
    });
    expect(sol.validations.some((v) => v.id === "inverter-missing-utama" && v.status === "warn")).toBe(true);
  });
});
