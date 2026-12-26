import { describe, expect, it } from "vitest";
import { AUTHENTIC_PV_MODULES } from "../pvDatabase";
import { deriveDesign } from "./design";
import { billsFrom, gridFor, isStarter, kwpFromBills, parsePoint, starterLayout } from "./quickStart";

const module = { id: AUTHENTIC_PV_MODULES[0].id, powerWp: 620, widthMm: 1134, heightMm: 2382 }, at = { lat: -6.39, lng: 108.34 };
describe("quick start", () => {
  it("reads the marked place before the middle of the window", () => {
    expect(parsePoint("-6.3914, 108.3467")).toEqual({ lat: -6.3914, lng: 108.3467 });
    expect(parsePoint("https://www.google.com/maps/place/X/@-6.1,108.1,17z/data=!3m1!4b1!4m6!8m2!3d-6.3914!4d108.3467")).toEqual({ lat: -6.3914, lng: 108.3467 });
    expect(parsePoint("https://www.google.com/maps?q=-6.3914,108.3467")).toEqual({ lat: -6.3914, lng: 108.3467 });
    expect(parsePoint("https://maps.app.goo.gl/abc")).toBeNull();
    expect(parsePoint("-96.1, 108.2")).toBeNull();
    for (const s of ["-6,32750, 107,15030", "-6,3275 107,1503", "(-6,3275; 107,1503)"]) expect(parsePoint(s)).toEqual({ lat: -6.3275, lng: 107.1503 });
  });
  it.each([[5, false], [30, false], [200, true], [744, false], [2000, true]])("fills %s kWp with at least that and little more", (kwp, ground) => {
    const l = starterLayout({ at, address: "", kwp, ground, module }), d = deriveDesign(l, null), want = Math.ceil((kwp * 1000) / 620);
    const { cols, rows } = gridFor(want, 1134, 2382);
    expect(cols * rows).toBeGreaterThanOrEqual(want);
    expect(d.modules).toBeGreaterThanOrEqual(want);
    expect(d.modules).toBeLessThanOrEqual(want * 1.06 + 1);
    expect(d.solution).not.toBeNull();
    expect(d.ground).toBe(ground);
  }, 30000);
  it("calls the layout an estimate until somebody edits it", () => {
    const l = starterLayout({ at, address: "", kwp: 30, ground: false, module });
    expect(isStarter(l)).toBe(true);
    expect(isStarter({ ...l, segments: [{ ...l.segments![0], polygon: l.segments![0].polygon.map((p) => ({ ...p, x: p.x + 1 })) }] })).toBe(false);
    expect(isStarter(null)).toBe(false);
  });
  it("sizes from pasted bills and leaves the other months empty", () => {
    const b = billsFrom({ kwh: "2.771 2.825 2.589", kva: 41.5, tariff: "I-2/TR", plnId: "", client: "X", address: "" });
    expect(b.months.filter((m) => m.kwhTotal > 0)).toHaveLength(3);
    expect(kwpFromBills(b, "On-Grid")).toBeGreaterThan(0);
    expect(kwpFromBills(billsFrom({ kwh: "", kva: 0, tariff: "", plnId: "", client: "", address: "" }), "On-Grid")).toBeNull();
  });
});
