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
  it("never calls an option passed while the rails break a rule, and names what it works harder", () => {
    const off = roof({ roofZones: { ...base.settings.roofZones, clampUpliftN: 1200 }, member: { ...base.settings.member, purlinSpacingM: undefined }, siteData: { purlinDir: "Melintang lereng", purlinPitchMm: 2000, purlinFirstMm: 0 } });
    const now = strength(deriveDesign(off, null), off), got = searchFixes(off, null);
    expect(now.rail.length).toBeGreaterThan(0);
    expect(got.options.length).toBeGreaterThan(0);
    for (const o of got.options) {
      const next = o.forth(off), after = strength(deriveDesign(next, null), next);
      expect(o.rail).toEqual(after.rail);
      expect(o.worse).toHaveLength(Object.entries(after.worst).filter(([k, i]) => (now.worst as any)[k] && i!.ratio > (now.worst as any)[k].ratio + 0.005).length);
    }
    expect(got.options.some((o) => !o.over && !o.missing && !o.rail.length)).toBe(false);
  });
});
