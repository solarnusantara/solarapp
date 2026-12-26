import { describe, expect, it } from "vitest";
import { shadeClass, shadeSummary } from "./shadeClass";

describe("the sun map", () => {
  it("sorts every module into one class, green to red", () => {
    expect([0, 0.01, 0.0101, 0.05, 0.07, 0.1, 0.5, 1].map(shadeClass)).toEqual([0, 0, 1, 2, 3, 3, 4, 4]);
  });
  it("counts all modules once and keeps the worst", () => {
    const s = shadeSummary(new Float64Array([0, 0.02, 0.2]))!;
    expect(s.counts).toEqual([1, 1, 0, 0, 1]);
    expect(s.mean).toBeCloseTo(0.22 / 3);
    expect(s.worst).toBe(0.2);
    expect(shadeSummary([])).toBeNull();
  });
});
