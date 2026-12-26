import { describe, expect, it } from "vitest";
import { searchFixes } from "./fixes";
import { roof } from "./strength.fixture";
import { strength } from "./strength";
import { deriveDesign } from "../design";

describe("cari perbaikan", () => {
  const base = roof(), tight = roof({ roofZones: { ...base.settings.roofZones, clampUpliftN: 1300 } });
  const found = searchFixes(tight, null);

  it("offers changes judged by the same check, and applying one passes what it says", () => {
    expect(found.options.length).toBeGreaterThan(1);
    for (const o of found.options) {
      const next = o.forth(tight), s = strength(deriveDesign(next, null), next);
      expect([s.over, deriveDesign(next, null).modules]).toEqual([o.over, o.modules]);
    }
    expect(found.options.find((o) => o.id === "spacing")!.over).toBe(0);
  });
  it("can be taken back to the very same numbers", () => {
    const before = strength(deriveDesign(tight, null), tight);
    for (const o of found.options) {
      const next = o.back(o.forth(tight)), s = strength(deriveDesign(next, null), next);
      expect([s.over, s.modules.length, s.worst.uplift!.demand]).toEqual([before.over, before.modules.length, expect.closeTo(before.worst.uplift!.demand, 6)]);
    }
  });
  it("says why when the dead load alone is over the roof", () => {
    const weak = roof({ survey: { capacityKnM2: 0.01 } }), got = searchFixes(weak, null);
    expect(got.why).toMatch(/^Klem atau jarak dudukan apa pun tidak bisa mengatasi ini.*melebihi kapasitas atap.*hanya sanggup \d+ kg/);
  });
});
