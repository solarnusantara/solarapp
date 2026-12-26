import { describe, expect, it } from "vitest";
import { batteryOf, batteryResult, batteryRows, dayOf, toLocalClock, designedBattery, misfits, missingBattery, money, newBattery, rowOf, outageHours, savingOf, siteAc, studyKey, toSystem, type BatteryDesign, type Situation, type Study, type StudyRow } from "./battery";
import { parseLoad, totalOf } from "./load";
import { designLines } from "./boq";
import { deriveDesign } from "./design";
import { batteryFeeder, inverterRows } from "./electrical";
import { sampleLayout } from "./sample";

const typed = (p: Partial<BatteryDesign> = {}): BatteryDesign => ({ ...newBattery("peak"), target: { mode: "pct", value: 20 }, count: 2, unit: { ...newBattery("peak").unit, name: "Kabinet A", source: "datasheet A", kwh: 100, chargeKw: 40, dischargeKw: 50, acVoltage: 400 }, ...p });
const layout = (d: BatteryDesign) => ({ settings: { battery: d } });
const site = siteAc({ model: "INV 100", acVoltage: "400 Vac 3-Ph", type: "String Inverter" });
const row: StudyRow = { count: 2, simId: "s2", usableKwh: 180, billIdr: 900, selfKwh: 1200, exportKwh: 0, lossKwh: 10, months: [{ month: 1, before: 100, after: 80, target: null, failed: 0 }], failed: [], capacityPct: [], eolYear: null, unservedKwh: 0, backedKwh: 0, phantomKwh: 0 };
const base = { simId: "s0", billIdr: 1000, selfKwh: 1000, exportKwh: 200, savingIdr: 0, pvKwh: 0 };
const run = { simulation_id: "run1", design_key: "k1" };
const study = (d: BatteryDesign): Study => ({ key: studyKey(d, run, "load1"), ranAt: "", engine: "", minutes: 15, warnings: [], base, rows: [row] });
const at = (d: BatteryDesign | null, p: Partial<Situation> = {}): Situation => ({ design: d, site, micro: false, full: true, loadId: "load1", run, staleRun: null, assume: { escalationPct: 0, discountRatePct: 0, lifetimeYears: 10 },
  cached: d && { key: studyKey(d, run, "load1"), study: study(d), step: "", error: "" }, ...p });

describe("battery design", () => {
  it("is absent until one is designed and sized", () => {
    expect(designedBattery({ settings: {} })).toBeNull();
    expect(batteryOf(layout(newBattery("self")))).toBeNull();
  });
  it("adds up the cabinets and computes a current only from typed numbers", () => {
    const b = batteryOf(layout(typed()))!;
    expect([b.powerKw, b.capacityKwh, b.usableKwh, b.bus]).toEqual([100, 200, 180, "panel-ac"]);
    expect(b.acCurrentA).toBeCloseTo(100000 / (Math.sqrt(3) * 400 * 0.98), 5);
    expect(batteryOf(layout(typed({ unit: { ...typed().unit, acVoltage: null } })))!.acCurrentA).toBeNull();
    expect(batteryOf(layout(typed({ unit: { ...typed().unit, acCurrentA: 80 } })))!.acCurrentA).toBe(160);
  });
  it("sends the engine the whole stack and a round trip split over both ways", () => {
    const s = toSystem(typed({ reservePct: 20 }), 3, 7);
    expect([s.capacity_kwh, s.discharge_power_kw, s.topology, s.dispatch.strategy]).toEqual([300, 150, "ac_coupled", "peak_shaving"]);
    expect((s.charge_efficiency_pct * s.discharge_efficiency_pct) / 100).toBeCloseTo(91, 8);
    expect(toSystem(typed({ target: { mode: "pct", value: 25 } }), 1, 7).dispatch.peak_shaving.targets[0]).toEqual({ month: 1, target_pct: 75 });
    expect(toSystem(typed({ target: { mode: "auto", value: null } }), 1, 7).dispatch.peak_shaving.mode).toBe("look_behind");
  });
  it("names what is missing and what cannot be connected", () => {
    expect(missingBattery(newBattery("backup"))).toContain("cadangan yang ditahan (%)");
    expect(misfits(typed({ coupling: "dc" }), site)[0]).toContain("bukan inverter hybrid");
    expect(misfits(typed({ unit: { ...typed().unit, acVoltage: 230 } }), site)[0]).toContain("tidak cocok");
    expect(misfits(typed(), siteAc({ model: "x", acVoltage: "230 Vac 1-Ph" }))[0]).toContain("1 fasa");
    expect(misfits(typed(), site)).toEqual([]);
  });
  it("numbers blackout hours as the engine's rows, which start at the weather's UTC hour", () => {
    expect(outageHours({ date: "1-2", hour: 18, hours: 2 }, 7)).toEqual([36, 37]);
    expect(outageHours({ date: "1-1", hour: 6, hours: 2 }, 7)).toEqual([1, 8760]);
    expect(outageHours(null, 7)).toEqual([]);
  });
});

describe("battery result", () => {
  it("has numbers only when they belong to the inputs on screen", () => {
    const d = typed(), ready = batteryResult(at(d));
    expect(ready.state).toBe("ready");
    const old = at(d).cached;
    // Another cabinet, another Hitung, another load file: each one makes the kept answer unreadable.
    expect(batteryResult(at(typed({ unit: { ...d.unit, kwh: 120 } }), { cached: old })).state).toBe("pending");
    expect(batteryResult(at(d, { run: { simulation_id: "run2", design_key: "k1" }, cached: old })).state).toBe("pending");
    expect(batteryResult(at(d, { loadId: "load2", cached: old })).state).toBe("pending");
    expect(batteryResult(at(d, { staleRun: "Hasil Hitung dari layout lama", cached: old })).state).toBe("blocked");
    expect(batteryResult(at(typed({ count: 3 }), { cached: old })).state).toBe("pending");
    expect(batteryResult(at(d, { loadId: null })).state).toBe("blocked");
    expect(batteryResult(at(newBattery("peak"))).state).toBe("incomplete");
    expect(batteryResult(at(null)).state).toBe("none");
    expect("saving" in batteryResult(at(d, { staleRun: "lama" }))).toBe(false);
  });
  it("keeps a price change without a new run, and says nothing about payback without a price", () => {
    const d = typed(), r = batteryResult(at(d));
    if (r.state !== "ready") throw new Error(r.state);
    expect([r.capex, r.money]).toEqual([null, null]);
    expect(batteryRows(r).map(([, v]) => v)).toContain("harga belum diisi");
    const priced = batteryResult(at({ ...d, unit: { ...d.unit, priceIdr: 100 } }, { cached: at(d).cached }));
    expect(priced.state === "ready" && priced.money?.paybackYears).toBe(2);
  });
  it("counts a demand charge only when one is typed", () => {
    expect(savingOf(row, base, null)).toEqual({ energy: 100, demand: null, total: 100 });
    expect(savingOf(row, base, 10)).toEqual({ energy: 100, demand: 200, total: 300 });
  });
  it("lets the saving fall with capacity and takes a replacement in its year", () => {
    const m = money(100, 250, { escalationPct: 0, discountRatePct: 0, lifetimeYears: 4 }, [100, 50], { year: 3, idr: 80 });
    expect(m.years.map((y) => [y.saving, y.cost])).toEqual([[100, 0], [50, 0], [50, 80], [100, 0]]);
  });
  it("puts the engine's rows back on the local clock", () => {
    // Row 0 is 07.00 on 1 January, as the engine sends it for WIB.
    const local = Array.from({ length: 8760 }, (_, i) => (i + 7) % 8760), date = (l: number) => new Date(Date.UTC(2025, 0, 1, l));
    const h = toLocalClock({ month: local.map((l) => date(l).getUTCMonth() + 1), day: local.map((l) => date(l).getUTCDate()), hour: local.map((l) => date(l).getUTCHours()), load_power: local });
    expect(h.load_power.slice(0, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("reads a day from the hourly series", () => {
    const day = dayOf({ load_power: Array(48).fill(10), pv_to_load_power: Array(48).fill(4), grid_import_power: Array(48).fill(3) }, 1, { kwh: 100, rtePct: 91 });
    expect([day.length, day[0].before, day[0].after]).toEqual([24, 6, 3]);
  });
});

describe("charge booked into a full battery", () => {
  const out = (charge: number, exportKwh: number) => ({ simulation_id: "s", post_solar_annual_pln_bill_idr: 1, annual_self_consumed_kwh: 5000, annual_grid_export_kwh: exportKwh, battery: { usable_kwh: 90, annual_charge_kwh: charge, annual_discharge_kwh: 910 } });
  it("takes it out of the loss, keeps what was delivered, and does not guess an export", () => {
    const honest = rowOf(1, out(1000, 0), 91);
    expect([honest.phantomKwh, honest.selfKwh, Math.round(honest.lossKwh)]).toEqual([0, 5000, 90]);
    const full = rowOf(1, out(4000, 0), 91);
    expect([Math.round(full.phantomKwh), Math.round(full.selfKwh), Math.round(full.lossKwh), full.exportKwh]).toEqual([3000, 5000, 90, 0]);
    expect(rowOf(1, out(4000, 7), 91).exportKwh).toBeNull();
  });
  it("shows no charge in an hour where the state of charge did not move", () => {
    const flat = dayOf({ soc_pct: Array(48).fill(95), bess_charge_power: Array(48).fill(40), pv_to_batt_power: Array(48).fill(40), pv_to_load_power: Array(48).fill(10) }, 1, { kwh: 100, rtePct: 91 });
    expect([flat[12].charge, flat[12].sunToBattery, flat[12].sun]).toEqual([0, 0, 10]);
  });
});

describe("one design object", () => {
  const plain = sampleLayout(), withBattery = { ...plain, settings: { ...plain.settings, battery: typed({ unit: { ...typed().unit, priceIdr: 5 } }) } } as typeof plain;
  const lines = (l: typeof plain) => designLines(deriveDesign(l, null), l);
  it("adds nothing to a project without a battery", () => {
    const d = deriveDesign(plain, null);
    expect(d.battery).toBeUndefined();
    expect(batteryFeeder(d, inverterRows(d))).toBeNull();
    expect(lines(plain).filter((l) => l.id.startsWith("sync-batt"))).toEqual([]);
  });
  it("feeds the breaker, the cable and the bill of quantities", () => {
    const d = deriveDesign(withBattery, null), feed = batteryFeeder(d, inverterRows(d))!;
    expect(feed.currentA).toBeCloseTo(batteryOf(withBattery)!.acCurrentA!, 5);
    const added = lines(withBattery).filter((l) => l.id.startsWith("sync-batt"));
    expect(added.map((l) => l.id)).toEqual(["sync-batt-unit", "sync-batt-mccb", "sync-batt-cable"]);
    expect([added[0].quantity, added[0].price]).toEqual([2, 5]);
  });
});

describe("15 minute load", () => {
  it("keeps the intervals, so a short peak is not averaged away", () => {
    const z = (n: number) => String(n).padStart(2, "0"), rows = ["waktu,kW"];
    for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2025, 0, 15); t += 900000) {
      const d = new Date(t);
      rows.push(`2025-01-${z(d.getUTCDate())} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())},${d.getUTCHours() === 10 && d.getUTCMinutes() === 15 ? 100 : 20}`);
    }
    const p = parseLoad(rows.join("\n"), "a.csv", { unit: null, utcOffsetH: 7 });
    expect(p.file.fine).toHaveLength(8760 * 4);
    expect(p.file.fine![10 * 4 + 1]).toBe(25);
    expect(totalOf(p.file.fine!)).toBeCloseTo(totalOf(p.file.hourly), 0);
  });
});
