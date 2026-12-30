import { describe, expect, it } from "vitest";
import { isLowVoltage, recommendInverter } from "./electricalEngine";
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
});
