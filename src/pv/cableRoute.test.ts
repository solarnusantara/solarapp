import { describe, expect, it } from "vitest";
import { cableRun } from "./cableRoute";

const p = (x: number, y: number) => ({ x, y }), tray = [p(0, 0), p(10_000, 0), p(10_000, 5000)];
describe("string cable to the inverter", () => {
  it("runs square without a tray", () => { expect(cableRun(p(0, 3000), p(4000, 0), [])).toEqual({ mm: 7000, tray: false }); });
  it("goes into the tray, along it and out again", () => {
    // 1 m to the tray, 8 m along, 5 m round the corner, 1 m out.
    expect(cableRun(p(2000, 1000), p(11_000, 5000), [tray])).toEqual({ mm: 1000 + 8000 + 5000 + 1000, tray: true });
  });
  it("leaves out a tray that is further away than the inverter", () => { expect(cableRun(p(2000, 9000), p(3000, 9000), [tray])).toEqual({ mm: 1000, tray: false }); });
  it("takes the shortest of several, and ignores a broken one", () => { expect(cableRun(p(0, 1000), p(9000, 1000), [[p(0, 0)], [p(0, 0), p(0, -9000), p(9000, -9000), p(9000, 0)], [p(0, 0), p(9000, 0)]]).mm).toBe(11_000); });
});
