import { describe, expect, it } from "vitest";
import { averageDay, parseLoad, selfUse, selfUseOf, totalOf, type LoadFile } from "./load";

const z = (v: number) => String(v).padStart(2, "0");
/** One row per `step` minutes from 1 January, value from the date. */
function rows(year: number, days: number, step: number, value: (d: Date) => string, sep = ",", stamp = (d: Date) => `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`) {
  const out: string[] = [];
  for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year, 0, 1 + days); t += step * 60000) { const d = new Date(t); out.push(stamp(d) + sep + value(d)); }
  return out.join("\n");
}
const o = { unit: null, utcOffsetH: 7 } as const;

describe("measured load", () => {
  it.each([15, 30, 60])("adds a year of %i-minute kWh up to hours", (step) => {
    const p = parseLoad(`waktu,kwh\n${rows(2025, 365, step, () => String(step / 60))}`, "meter.csv", o);
    expect([p.file.stepMin, p.file.hourly.length, p.measured, p.peakKw]).toEqual([step, 8760, 8760, 1]);
    expect(totalOf(p.file.hourly)).toBeCloseTo(8760, 6);
    expect(p.notes).toEqual([]);
  });
  it("reads kW as an average, so 15 minutes of 40 kW is 10 kWh", () => {
    const p = parseLoad(`Tanggal;Daya (kW)\n${rows(2025, 365, 15, () => "40,0", ";")}`, "x.csv", o);
    expect([p.unit, p.file.hourly[0], p.peakKw]).toEqual(["kw", 40, 40]);
  });
  it("reads day first, separate time columns and thousands with a comma decimal", () => {
    const stamp = (d: Date) => `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()};${z(d.getUTCHours())}.${z(d.getUTCMinutes())}`;
    const p = parseLoad(`Tanggal;Jam;Pemakaian kWh\n${rows(2025, 365, 60, (d) => (d.getUTCMonth() === 1 && d.getUTCDate() === 3 ? "1.250,5" : "10"), ";", stamp)}`, "x.csv", o);
    expect(p.file.hourly[(31 + 2) * 24]).toBe(1250.5);
    expect(p.file.hourly[(28 + 31 + 1) * 24]).toBe(10);
  });
  it("leaves 29 February out", () => {
    const p = parseLoad(`time,kwh\n${rows(2024, 366, 60, (d) => (d.getUTCMonth() === 1 && d.getUTCDate() === 29 ? "999" : "1"))}`, "x.csv", o);
    expect(Math.max(...p.file.hourly)).toBe(1);
    expect(p.measured).toBe(8760);
  });
  it("repeats the same weekday and hour where nothing was measured, and says how much", () => {
    // Two weeks: closed on Sundays, 100 kWh from 8 to 16 on other days.
    const value = (d: Date) => (d.getUTCDay() !== 0 && d.getUTCHours() >= 8 && d.getUTCHours() < 16 ? "100" : "5");
    const p = parseLoad(`time,kwh\n${rows(2025, 14, 60, value)}`, "x.csv", o);
    const whole = parseLoad(`time,kwh\n${rows(2025, 365, 60, value)}`, "x.csv", o);
    expect(p.file.hourly).toEqual(whole.file.hourly);
    expect(p.measured).toBe(336);
    expect(p.notes[0]).toContain("8.424 jam lain");
  });
  it.each([
    ["a", "Judul kolom"], ["time,kwh\n2025-01-01 00:00,1\n2025-01-01 00:10,1", "10 menit"], ["time,kwh\n2025-01-01 00:00,1\n2025-01-01 00:00,1", "dua kali"],
    ["time,kwh\n2025-13-01 00:00,1", "tidak dikenali"], ["time,kwh\n2025-01-01 00:00,-1", "negatif"], ["time,beban\n2025-01-01 00:00,1", "satuan"],
    [`time,kwh\n${rows(2025, 3, 60, () => "1")}`, "satu minggu"], [`time,kwh\n${rows(2024, 400, 60, () => "1")}`, "lebih dari satu tahun"],
    [`time,kwh\n${rows(2025, 30, 60, (d) => String(1000 + d.getTime() / 3600000 - 482000))}`, "berdiri meter"],
  ])("refuses what it cannot trust (%#)", (text, why) => { expect(() => parseLoad(text, "x.csv", o)).toThrow(why); });
});

describe("self-use", () => {
  const load = (f: (h: number) => number, utcOffsetH = 7): LoadFile => ({ name: "x", stepMin: 60, utcOffsetH, hourly: Array.from({ length: 8760 }, (_, i) => f(i % 24)) });
  const noon = Array.from({ length: 8760 }, (_, i) => (i % 24 === 12 ? 10 : 0));
  it("takes the smaller of sun and load each hour, not of the year", () => {
    const s = selfUse(noon, 7, load((h) => (h === 12 ? 4 : 100)));
    expect(s.usedKwh).toBe(4 * 365);
    expect(s.exportKwh).toBe(6 * 365);
    expect(s.share).toBeCloseTo(0.4, 9);
    expect(selfUse(noon, 7, load((h) => (h === 12 ? 0 : 100))).usedKwh).toBe(0);
  });
  it("lines up clocks that differ: noon UTC+8 is 11 WIB", () => {
    expect(selfUse(noon, 8, load((h) => (h === 11 ? 10 : 0), 7)).share).toBe(1);
    expect(selfUse(noon, 0, load((h) => (h === 19 ? 10 : 0), 7)).share).toBe(1);
  });
  it("never uses more than was made", () => expect(selfUseOf(1000, 600, 500)).toMatchObject({ usedKwh: 500, exportKwh: 0, share: 1 }));
  it("averages a day", () => expect(averageDay(load((h) => h).hourly)).toEqual(Array.from({ length: 24 }, (_, h) => h)));
});
