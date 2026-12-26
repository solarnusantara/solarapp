// One slope for a roof: what 3D and shade draw and what the strength checks take must be the same, whatever is stored.
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../v2/design";
import { deadLoad } from "../v2/roof/deadLoad";
import { strength } from "../v2/roof/strength";
import { withRoofSlope, withRoofType } from "../v2/RoofTypeAsk";
import { roof } from "../v2/roof/strength.fixture";
import { ROOF_TYPES, roofPlanes, roofSlope, unknownSlopes } from "./roofPlanes";

let seed = 11;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

describe("one slope rule", () => {
  it("gives the energy side and the strength side the same roof", () => {
    const seen = { level: 0, slope: 0, unknown: 0 };
    for (let n = 0; n < 200; n++) {
      const type = pick([undefined, ...ROOF_TYPES]), racking = pick([undefined, "flush", "tilted"]);
      const l = roof({ survey: { capacityKnM2: 1, roofType: type }, conditions: { rackingType: racking } });
      const seg = l.segments[0];
      seg.tilt = pick([undefined, 0, 0.4, 2, 3, 5, 10, 35]);
      seg.rowSpacing = pick([undefined, undefined, 0, 3000]);
      if (rand() < 0.25) l.settings.roofZones = { ...l.settings.roofZones, slopeDeg: { a: pick([0, 7, 22]) } };
      const slope = roofSlope(l, seg), why = JSON.stringify([type, racking, seg.tilt, seg.rowSpacing, l.settings.roofZones.slopeDeg]);
      const planes = roofPlanes(l, false), s = strength(deriveDesign(l, null), l), asked = s.gaps.some((g) => g.key === "slope");
      seen[slope === null ? "unknown" : slope > 0 ? "slope" : "level"]++;
      expect(unknownSlopes(l, false).length > 0, why).toBe(slope === null);
      expect(asked, why).toBe(slope === null);
      expect(planes.length > 0, why).toBe(!!slope);
      if (slope) expect(planes[0].tan, why).toBeCloseTo(Math.tan((slope * Math.PI) / 180), 9);
      if (slope === null) { expect(s.modules.some((m) => m.state === "ok"), why).toBe(false); continue; }
      // The slope the clamps feel: wind across 0,6 × 166,89 Pa, plus the array's own weight down the plane the drawing has.
      const part = deadLoad(deriveDesign(l, null), l).parts[0], own = (part.knownKg * 9.80665) / part.areaM2;
      const drawn = planes.length ? Math.atan(planes[0].tan) : 0;
      for (const f of s.feet) expect(f.shear! / f.share, why).toBeCloseTo(0.6 * 166.8916 + own * Math.sin(drawn), 2);
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(5);
  });
  it("asks again when the roof type changes, and ignores ground racking on a roof", () => {
    const deck = withRoofSlope(roof({ survey: { roofType: "Dak beton" } }), "a", 0); deck.segments[0].tilt = 35;
    const tile = withRoofType(deck, "Genteng");
    expect([roofSlope(tile, tile.segments[0]), roofSlope(withRoofType(deck, "Dak beton"), deck.segments[0])]).toEqual([35, 0]);
    const left = roof({ survey: { roofType: "Genteng" }, conditions: { rackingType: "ground" } }); left.segments[0].tilt = 35;
    expect(roofSlope(left, left.segments[0])).toBe(35);
  });
  it("keeps the slope entered for a concrete deck drawn with one", () => {
    const l = roof({ survey: { roofType: "Dak beton" } });
    expect(roofSlope(l, l.segments[0])).toBe(0);
    l.settings.roofZones = { ...l.settings.roofZones, slopeDeg: { a: 8 } };
    expect(roofSlope(l, l.segments[0])).toBe(8);
    expect(roofPlanes(l, false)).toHaveLength(1);
  });
  it.each(["Genteng", "Metal, bentang lebar", "Metal, standing seam", "Carport"])("asks for the slope of %s under racks or spaced rows, and never takes it as level", (roofType) => {
    const on = (more: object, seg: object = {}) => { const l = roof({ survey: { capacityKnM2: 1, roofType }, ...more }); Object.assign(l.segments[0], { tilt: 35 }, seg); return l; };
    for (const l of [on({}, { rowSpacing: 500 }), on({ conditions: { rackingType: "tilted" } })]) {
      expect(roofSlope(l, l.segments[0])).toBeNull();
      expect(strength(deriveDesign(l, null), l).modules.some((m) => m.state === "ok")).toBe(false);
      const told = withRoofSlope(l, "a", 35);
      expect([unknownSlopes(told, false), roofSlope(told, told.segments[0])]).toEqual([[], 35]);
    }
    const gap = on({ conditions: { rackingType: "flush" } }, { rowSpacing: 500 });
    expect(roofSlope(gap, gap.segments[0])).toBe(35);
  });
});
