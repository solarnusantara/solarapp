import { describe, expect, it } from "vitest";
import { money, moneyOf, newBattery, upgradeOf, upgradeText, type BatteryDesign, type StudyRow } from "./battery";
import { parseLoad } from "./load";

const months = (before: number, after: number) => Array.from({ length: 12 }, (_, i) => ({ month: i + 1, before, after, target: null, failed: 0 }));
const row = (before: number, after: number) => ({ months: months(before, after), eol: months(before, after) }) as unknown as StudyRow;
const design = (powerFactor: number): BatteryDesign => ({ ...newBattery("peak"), upgradeKva: 2000, powerFactor, feeBand: "tm", marginPct: 10 });
const upgrade = (pf: number, kva: number, peak: number, after: number, loads = Array(12).fill(peak)) =>
  upgradeOf(design(pf), row(peak, after), kva, { hours: 8760, minutes: 15, loadPeakKw: loads });

describe("tambah daya with the load's kVAr", () => {
  it.each([[0.8, 1000, 1000, 720, "1.040"], [0.65, 400, 319, 198, "422"], [0.75, 400, 319, 269, "389"]] as const)("is not avoidable at pf %d, %d kVA", (pf, kva, peak, after, real) => {
    const u = upgrade(pf, kva, peak, after);
    expect(u.state).toBe("no");
    expect(upgradeText(u)).toContain(`${real} kVA`);
  });
  it("lets a sunny month with little kW and much kVAr govern", () => {
    const loads = Array(12).fill(300); loads[5] = 480;
    expect(upgrade(0.75, 400, 300, 150, loads).state).toBe("no");
  });
  it("says the peak without a battery counts the sun, and gives the one without it", () => {
    const u = upgrade(0.95, 400, 390, 300, Array(12).fill(450));
    expect(u.state).toBe("potential");
    expect(upgradeText(u)).toMatch(/sudah dikurangi PLTS.*474 kVA tanpa matahari/);
  });
  it("does not call it a potential when only the upper estimate is above the connection", () => {
    // 300 kW at pf 0.75 is 400 kVA if kVAr peaks in the same step; with the sun it may be less.
    const u = upgrade(0.75, 400, 290, 150, Array(12).fill(320));
    expect(u.state).toBe("data");
    expect(upgradeText(u)).toMatch(/antara 387 dan \d+ kVA/);
  });
  it("needs the load's own monthly peaks", () => expect(upgradeOf(design(0.8), row(319, 100), 400, { hours: 8760, minutes: 15 }).state).toBe("data"));
});

describe("battery money", () => {
  const assume = { escalationPct: 0, discountRatePct: 0, lifetimeYears: 10 };
  const bare = { capacityPct: [], eolYear: null } as unknown as StudyRow;
  it("counts a replacement only with a source", () => {
    const d = { ...newBattery("self"), replaceYear: 8, replaceIdr: 1e8 };
    expect(moneyOf(d, bare, 1e8, 5e8, assume, 8760).gap).toContain("sumber");
    expect(moneyOf({ ...d, replaceSource: "penawaran" }, bare, 1e8, 5e8, assume, 8760).money).toEqual(money(1e8, 5e8, assume, bare, { year: 8, idr: 1e8 }, null));
  });
  it("keeps payback with a few hours missing, not with many", () => {
    expect(moneyOf(newBattery("self"), bare, 1e8, 5e8, assume, 8720).money).not.toBeNull();
    expect(moneyOf(newBattery("self"), bare, 1e8, 5e8, assume, 8600).money).toBeNull();
  });
});

describe("edge rows of a load file", () => {
  const z = (n: number) => String(n).padStart(2, "0");
  const lines = Array.from({ length: 8760 }, (_, i) => { const d = new Date(Date.UTC(2025, 0, 1) + i * 36e5); return `2025-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:00,100`; });
  const read = (extra: string) => parseLoad(["waktu,kW", ...lines, extra].join("\n"), "x.csv", { unit: null, utcOffsetH: 7 });
  it.each(["2025-12-31 23:00,100", "2026-01-01 00:00,100"])("drops %s and says so", (extra) => {
    const p = read(extra);
    expect([p.measured, p.file.calendarYear, p.file.twoYears]).toEqual([8760, 2025, undefined]);
    expect(p.notes.join()).toContain("ujung berkas");
  });
});
