import { describe, expect, it } from "vitest";
import { bigFields, rowGapM, walkwaysFor } from "./fieldHelp";
import { sunAt } from "./shading";

describe("row pitch from the sun window", () => {
  it("equals the hand calculation: the longest shadow over the window", () => {
    // Semarang, rows facing north, 10 degrees, 2,278 m up the slope.
    const lat = -7, rise = 2.278 * Math.sin((10 * Math.PI) / 180);
    let hand = 0;
    for (const day of [172, 355]) for (let h = 9; h <= 15; h += 0.25) { const s = sunAt(lat, day, h), elevation = Math.asin(s.cosZenith); hand = Math.max(hand, (rise / Math.tan(elevation)) * Math.cos(((s.azimuth - 0) * Math.PI) / 180)); }
    expect(rowGapM(lat, 0, rise, 9, 15)).toBeCloseTo(hand, 9);
    expect(rowGapM(lat, 0, rise, 8, 16)).toBeGreaterThan(rowGapM(lat, 0, rise, 10, 14));
  });
});

describe("walkways for a big roof", () => {
  const panels = (nx: number, ny: number) => Array.from({ length: nx * ny }, (_, i) => ({ x: (i % nx) * 1154, y: Math.floor(i / nx) * 2298, w: 1134, h: 2278 }));
  it("points out a big field without one, not a small or served one", () => {
    expect(bigFields([{ panels: panels(40, 4) }], []).open).toHaveLength(1);
    expect(bigFields([{ panels: panels(10, 4) }], []).open).toHaveLength(0);
    expect(bigFields([{ panels: panels(40, 4) }], [{ x: 10000, y: 0, w: 600, h: 9000 }]).open).toHaveLength(0);
    expect(bigFields([{ panels: panels(40, 4), rotation: 12 }], []).turned).toBe(1);
    expect(bigFields([], [])).toEqual({ open: [], turned: 0 });
  });
  it("lays strips so that no block is longer than asked", () => {
    const [f] = bigFields([{ panels: panels(40, 4) }], []).open, made = walkwaysFor([f], 800, 15000);
    expect(made.map((w) => [w.w, w.h])).toEqual([[800, f.h], [800, f.h], [800, f.h]]);
    const edges = [f.x, ...made.flatMap((w) => [w.x, w.x + w.w]), f.x + f.w];
    for (let i = 0; i < edges.length; i += 2) expect(edges[i + 1] - edges[i]).toBeLessThanOrEqual(15000);
  });
});
