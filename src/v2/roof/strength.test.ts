import { describe, expect, it } from "vitest";
import { AUTHENTIC_PV_MODULES } from "../../pvDatabase";
import { deriveDesign } from "../design";
import { zonesRequest } from "../roofZones.data";
import { strength, strengthFails, verdict } from "./strength";
import { roofWind } from "./wind";
import { zoneLines } from "./zoneCheck";

const G = 9.80665;
export function roof(over: Record<string, unknown> = {}, cols = 8, rows = 5) {
  const panels = Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: 3000 + (i % cols) * 1154, y: 3000 + Math.floor(i / cols) * 2400, w: 1134, h: 2382 }));
  const poly = [{ x: 0, y: 0 }, { x: 6000 + cols * 1154, y: 0 }, { x: 6000 + cols * 1154, y: 6000 + rows * 2400 }, { x: 0, y: 6000 + rows * 2400 }];
  const c = { uplift: 1.5, down: 0.5, shear: 0.2 };
  return {
    site: { coordinates: { lat: -6.2, lng: 106.8 }, rotationDeg: 0 },
    segments: [{ id: "a", name: "Atap A", visible: true, polygon: poly, panels, azimuth: 0, tilt: 10, moduleId: AUTHENTIC_PV_MODULES.find((m) => m.weightKg)!.id, moduleWatts: 650, moduleWidth: 1134, moduleHeight: 2382 }],
    obstacles: [],
    settings: {
      system: "Rooftop", survey: { capacityKnM2: 0.25 },
      mounting: { railKgPerM: 1.2, supportSpacingM: 1.2, windMs: 40, heightM: 10, exposure: "C" },
      roofZones: { edgeM: 1.5, coef: { interior: c, edge: { ...c, uplift: 2.2 }, corner: { ...c, uplift: 3 } }, coefSource: "uji", windSource: "uji", capacitySource: "uji", clampUpliftN: 2500, clampShearN: 800, clampSource: "uji" },
      ...over,
    },
  } as any;
}
// 0.613 x Kz x 0.85 x 40², Kz = 2.01 (10 / 274.32)^(2 / 9.5).
const Q = 0.613 * 2.01 * (10 / 274.32) ** (2 / 9.5) * 0.85 * 40 * 40;
const press = { interior: 1.5 * Q, edge: 2.2 * Q, corner: 3 * Q };

describe("strength", () => {
  const layout = roof(), d = deriveDesign(layout, null), s = strength(d, layout);

  it("works every support with the pressure of its zone on its own share of roof", () => {
    expect(s.modules).toHaveLength(40);
    for (const f of s.feet) expect(f.uplift).toBeCloseTo(press[f.zone] * f.area, 6);
    // Two rails share the depth of a row, so the shares add up to the modules and the joints between them.
    const area = s.feet.reduce((n, f) => n + f.area, 0);
    expect(area).toBeCloseTo(5 * (8 * 1.134 + 7 * 0.02) * 2.382, 6);
  });

  it("takes the worst check of a module, and follows the square of a tried wind speed", () => {
    const fast = strength(d, layout, 60);
    for (const [i, m] of fast.modules.entries()) {
      const up = (x: typeof m) => x.items.find((y) => y.check === "uplift")!.demand;
      expect(up(m)).toBeCloseTo(up(s.modules[i]) * 2.25, 6);
      expect(m.items.find((y) => y.check === "dead")!.demand).toBe(s.modules[i].items.find((y) => y.check === "dead")!.demand);
    }
    expect(fast.design).toBe(40);
    expect(fast.critical[0]).toBeCloseTo(s.critical[0], 6);
    // Just under the first speed no support is over, just above it one is.
    const clamp = (v: number) => strength(d, layout, v).feet.some((f) => f.uplift! > 2500 || f.shear! > 800);
    expect(clamp(s.critical[0] - 0.01)).toBe(false);
    expect(clamp(s.critical[0] + 0.01)).toBe(true);
  });

  it("never passes a module while a needed value is missing", () => {
    for (const [name, take] of [["capacity", { survey: {} }], ["clamp", { roofZones: { ...layout.settings.roofZones, clampSource: "" } }], ["spacing", { mounting: { ...layout.settings.mounting, supportSpacingM: null } }], ["rail", { mounting: { ...layout.settings.mounting, railKgPerM: null } }]] as const) {
      const l = roof(take), got = strength(deriveDesign(l, null), l);
      expect(got.gaps.map((g) => g.key), name).toContain(name);
      expect(got.modules.filter((m) => m.state === "ok"), name).toHaveLength(0);
    }
    expect(verdict([0.5], ["clamp"]).state).toBe("missing");
    expect(verdict([], []).state).toBe("missing");
    expect(verdict([1.2], ["clamp"]).state).toBe("over");
  });

  it("needs the ballast the engine would: per block of an even share, without a plan per base", () => {
    const l = roof({ roofZones: { ...layout.settings.roofZones, ballastKg: 25, friction: 0.6, safety: 1.5, ballastSource: "uji", blocks: { a: 100 } } }), dd = deriveDesign(l, null);
    const request = zonesRequest(l, dd)!, held = request.scene.structural.segments[0].ballast!;
    const up = (press.corner * held.tributary_area_m2 * 1.5) / G, sh = (0.2 * Q * held.tributary_area_m2 * 1.5) / (G * 0.6);
    const got = strength(dd, l).modules[0].items.find((x) => x.check === "ballast")!;
    expect(got.demand).toBeCloseTo(Math.max(up, sh), 9);
    expect(got.limit).toBe(25);
  });

  it("prints on the sheets what the screens say", () => {
    const l = roof({ roofZones: { ...layout.settings.roofZones, clampUpliftN: 1000 } }), dd = deriveDesign(l, null), found = strength(dd, l);
    expect(found.over).toBeGreaterThan(0);
    expect(zoneLines(dd, l)).toEqual(strengthFails(found));
    expect(zoneLines(dd, l)[0]).toContain(Math.round(found.worst.uplift!.demand).toLocaleString("id-ID"));
  });

  it("works the pressures out as the engine does, and only from sourced values", () => {
    expect(roofWind(layout, d).zones!.corner.uplift).toBeCloseTo(press.corner, 9);
    for (const take of [{ windSource: "" }, { coefSource: "" }, { edgeM: null }]) expect(roofWind(roof({ roofZones: { ...layout.settings.roofZones, ...take } }), d).zones).toBeNull();
    const low = roof({ mounting: { ...layout.settings.mounting, heightM: 3 } });
    expect(roofWind(low, deriveDesign(low, null)).q).toBeCloseTo(0.613 * 2.01 * (4.6 / 274.32) ** (2 / 9.5) * 0.85 * 1600, 9);
  });
});
