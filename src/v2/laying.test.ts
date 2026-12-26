import { describe, expect, it } from "vitest";
import { IEC_AC_CABLES, acFactors, recommendAcCable } from "../electricalEngine";
import { deriveDesign } from "./design";
import { plant } from "./cad/plantFixture";
import { inverterRows, layingText, protection } from "./electrical";

const nyy = IEC_AC_CABLES.find((c) => c.id === "150-Cu")!, al = IEC_AC_CABLES.find((c) => c.id === "150-Al")!;
describe("what an AC cable carries where it lies", () => {
  it("follows table B.52.14 for PVC and XLPE", () => {
    for (const [t, pvc, xlpe] of [[30, 1, 1], [35, 0.94, 0.96], [40, 0.87, 0.91], [45, 0.79, 0.87], [50, 0.71, 0.82], [60, 0.5, 0.71]]) {
      expect(acFactors(nyy, { cableAirC: t }, 1).temp).toBeCloseTo(pvc, 1.9); expect(acFactors(al, { cableAirC: t }, 1).temp).toBeCloseTo(xlpe, 1.9);
    }
  });
  it("reduces touching cables only, and no further from nine on", () => {
    expect(acFactors(nyy, {}, 6).group).toBe(1);
    expect([1, 2, 4, 9, 14].map((n) => acFactors(nyy, { acLaying: "touching" }, n).group)).toEqual([1, 0.88, 0.77, 0.72, 0.72]);
  });
  it("picks a larger cable in warm air", () => {
    expect(recommendAcCable(240.5, 20, true).id).toBe("150-Cu");
    expect(recommendAcCable(240.5, 20, true, (c) => acFactors(c, {}, 4).total).id).toBe("185-Cu");
  });
  it("protects every feeder with the corrected current, or says it cannot", () => {
    const d = deriveDesign(plant(0.9), null), s = d.solution!, p = protection(d, inverterRows(d), 0)!;
    expect(s.acIzA).toBeGreaterThanOrEqual(p.mccbA!); expect(s.acIzA).toBeLessThan(s.acCable.ampacityA);
    expect(p.ac.find((r) => r.item === "Koordinasi kabel")!.check).toBe("ok"); expect(layingText(s)).toContain("40 °C");
    const tight = deriveDesign({ ...plant(0.9), electricalConfig: { ...(plant(0.9) as any).electricalConfig, acLaying: "touching" } } as any, null);
    expect(tight.solution!.validations.find((v) => v.id === "ac-cable")?.detail).toContain("Beri jarak");
  });
});
