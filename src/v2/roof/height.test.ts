import { describe, expect, it } from "vitest";
import { mountingInputs } from "../mounting";
import { buildingOf, heightConflict, setHeight } from "./building";

const doc = (settings: object): any => ({ segments: [], settings });
describe("one building height", () => {
  it("is read the same everywhere, whichever screen it was typed on", () => {
    for (const settings of [{ building: { eaveM: 8 } }, { survey: { heightM: 8 } }, { mounting: { heightM: 8 } }]) {
      expect(buildingOf(doc(settings)).eaveM).toBe(8);
      expect(mountingInputs(doc(settings)).heightM).toBe(8);
    }
  });
  it("is written once, clearing the older copies, and disagreement is said until then", () => {
    const old = doc({ building: { eaveM: 8, ridgeM: 10 }, survey: { heightM: 7 }, mounting: { heightM: 6, windMs: 30 } });
    expect(heightConflict(old)).toContain("Layout 8 m, Survey 7 m, Struktur 6 m");
    const set = setHeight(old, 9);
    expect(set.settings).toEqual({ building: { ridgeM: 10 }, survey: { heightM: 9 }, mounting: { windMs: 30 } });
    expect(heightConflict(set)).toBeNull();
  });
  it("leaves a ground system's table height alone", () => {
    const ground = doc({ system: "Ground-mounted", mounting: { heightM: 2 }, survey: { heightM: 9 } });
    expect(mountingInputs(ground).heightM).toBe(2);
    expect(heightConflict(ground)).toBeNull();
  });
});
