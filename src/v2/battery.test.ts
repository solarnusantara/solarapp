import { describe, expect, it } from "vitest";
import { batteryOf, batteryResult, billNow, upgradeText, warningTexts, batteryRows, dayOf, toLocalClock, designedBattery, misfits, missingBattery, money, newBattery, verdict, outageHours, savingOf, siteAc, studyKey, toSystem, type BatteryDesign, type Situation, type Study, type StudyRow } from "./battery";
import { parseLoad, totalOf } from "./load";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
import { deriveDesign } from "./design";
import { batteryFeeder, inverterRows } from "./electrical";
import { sampleLayout } from "./sample";

const typed = (p: Partial<BatteryDesign> = {}): BatteryDesign => ({ ...newBattery("peak"), target: { mode: "pct", value: 20 }, count: 2, unit: { ...newBattery("peak").unit, name: "Kabinet A", source: "datasheet A", kwh: 100, chargeKw: 40, dischargeKw: 50, acVoltage: 400 }, ...p });
const layout = (d: BatteryDesign) => ({ settings: { battery: d } });
const site = siteAc({ model: "INV 100", acVoltage: "400 Vac 3-Ph", type: "String Inverter" });
const flat = [{ lwbp_rate_idr_per_kwh: null, flat_rate_idr_per_kwh: 1444.7, wbp_rate_idr_per_kwh: null, k_factor_wbp: null, wbp_hours: [], kvarh_price_idr_per_kvarh: null }];
const rates = [{ lwbp_rate_idr_per_kwh: 1035.78, flat_rate_idr_per_kwh: null, wbp_rate_idr_per_kwh: 1553.67, k_factor_wbp: 1.5, wbp_hours: [17, 18, 19, 20, 21], kvarh_price_idr_per_kvarh: 1114.74 }];
const row: StudyRow = { kEnds: [{ k: 1.4, battery: 90, pv: 0 }, { k: 2, battery: 130, pv: 0 }], count: 2, simId: "s2", usableKwh: 180, billIdr: 900, selfKwh: 1200, exportKwh: 0, lossKwh: 10, months: [{ month: 1, before: 100, after: 80, target: null, failed: 0 }], failed: [], capacityPct: [], eolYear: null, unservedKwh: 0, backedKwh: 0 };
const base = { simId: "s0", billIdr: 1000, selfKwh: 1000, exportKwh: 200, savingIdr: 0, pvKwh: 0 };
const run = { simulation_id: "run1", design_key: "k1" };
const bill = { tariff: "I-3", kva: 400 };
const keyOf = (d: BatteryDesign) => studyKey(d, run, "load1", bill, 2025);
const study = (d: BatteryDesign): Study => ({ key: keyOf(d), ranAt: "", engine: "", minutes: 15, warnings: [], base, rows: [row], rates });
const at = (d: BatteryDesign | null, p: Partial<Situation> = {}): Situation => ({ design: d, site, micro: false, full: true, loadId: "load1", measured: 8760, fileYear: 2025, run, bill, staleRun: null, assume: { escalationPct: 0, discountRatePct: 0, lifetimeYears: 10 },
  cached: d && { key: keyOf(d), study: study(d), step: "", error: "" }, ...p });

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
    expect(missingBattery(newBattery("backup"))).toContain("Isi cadangan yang ditahan (%)");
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
    const billed = { ...at(d).cached!, study: { ...study(d), base: { ...base, billIdr: 2e6 + 900 } } };
    const priced = batteryResult(at({ ...d, unit: { ...d.unit, priceIdr: 2e6 } }, { cached: billed }));
    expect(priced.state === "ready" && priced.money?.paybackYears).toBe(2);
  });
  it("counts a demand charge only when one is typed", () => {
    expect(savingOf(row, base, null, "")).toEqual({ energy: 100, demand: null, total: 100 });
    expect(savingOf(row, base, 10, "kontrak")).toEqual({ energy: 100, demand: 200, total: 300 });
    expect(savingOf(row, base, 10, " ")).toEqual({ energy: 100, demand: null, total: 100 });
  });
  it("lets the saving fall with capacity and takes a replacement in its year", () => {
    const m = money(100, 250, { escalationPct: 0, discountRatePct: 0, lifetimeYears: 4 }, { capacityPct: [100, 50], eolYear: null }, { year: 3, idr: 80 }, null);
    expect(m.years.map((y) => [y.saving, y.cost])).toEqual([[100, 0], [50, 0], [50, 80], [100, 0]]);
  });
  it("puts the engine's rows back on the local clock", () => {
    // Row 0 is 07.00 on 1 January, as the engine sends it for WIB.
    const local = Array.from({ length: 8760 }, (_, i) => (i + 7) % 8760), date = (l: number) => new Date(Date.UTC(2025, 0, 1, l));
    const h = toLocalClock({ month: local.map((l) => date(l).getUTCMonth() + 1), day: local.map((l) => date(l).getUTCDate()), hour: local.map((l) => date(l).getUTCHours()), load_power: local });
    expect(h.load_power.slice(0, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("reads a day from the hourly series", () => {
    const day = dayOf({ load_power: Array(48).fill(10), pv_to_load_power: Array(48).fill(4), grid_import_power: Array(48).fill(3) }, 1);
    expect([day.length, day[0].before, day[0].after]).toEqual([24, 6, 3]);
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

describe("one derived coupling", () => {
  const dc = layout(typed({ coupling: "dc" }));
  it("is a DC link only while a hybrid inverter is there", () => {
    expect(batteryOf(dc, { hybrid: true })!.bus).toBe("inverter-dc");
    expect(batteryOf(dc, { hybrid: false })!.bus).toBeNull();
    expect(batteryOf(dc)!.bus).toBeNull();
  });
  it("leaves no DC cable in the drawing list or the bill once the inverter is not hybrid", () => {
    const l = { ...sampleLayout(), settings: { ...sampleLayout().settings, battery: typed({ coupling: "dc" }) } } as ReturnType<typeof sampleLayout>;
    const d = deriveDesign(l, null);
    expect(d.battery!.bus).toBeNull();
    expect(designLines(d, l).filter((x) => x.id.startsWith("sync-batt")).map((x) => x.id)).toEqual(["sync-batt-unit"]);
    expect(cableList(d).cables.filter((c) => c.tag === "WB1")).toEqual([]);
  });
});

describe("the verdict", () => {
  const ready = (p: Partial<BatteryDesign>, billIdr: number) => {
    const d = typed(p), r = batteryResult(at(d, { cached: { key: keyOf(d), study: { ...study(d), rows: [{ ...row, billIdr }] }, step: "", error: "" } }));
    if (r.state !== "ready") throw new Error(r.state);
    return verdict(r);
  };
  it("says what is cut, and that nothing is saved and why", () => {
    expect(ready({}, 1000)).toContain("turun dari 100 menjadi 80 kW. Menurut mesin hitung tagihan tidak berubah, karena PLN tidak menagih puncak kW pada golongan I-3.");
    expect(ready({}, 1500)).toContain("tagihan naik");
    expect(ready({ demandIdrPerKva: 10, demandSource: "kontrak" }, 900)).toContain("Tagihan menurut mesin hitung turun");
    // No monthly peaks outside the peak goal, so a typed demand charge is said to be left out, not claimed.
    const self = typed({ goal: "self", demandIdrPerKva: 10, demandSource: "kontrak", reservePct: 20 });
    const r = batteryResult(at(self, { cached: { key: keyOf(self), study: { ...study(self), rows: [{ ...row, months: [] }] }, step: "", error: "" } }));
    expect(r.state === "ready" && verdict(r)).toMatch(/20 % isi ditahan.*Biaya beban tidak ikut dihitung/);
  });
});

describe("the connection that might not be needed", () => {
  const months = (after: number[], before = 200) => after.map((a, i) => ({ month: i + 1, before, after: a, target: null, failed: 0 }));
  const fits: StudyRow = { ...row, months: months(Array(12).fill(150)), eol: months(Array(12).fill(152)) }, ask = { upgradeKva: 260, powerFactor: 0.85, feeBand: "tm" as const, marginPct: 0 };
  const ready = (p: Partial<BatteryDesign>, r: StudyRow, more: Partial<Situation> = {}, minutes = 15) => {
    const d = typed({ ...ask, unit: { ...typed().unit, priceIdr: 1e8 }, ...p });
    const res = batteryResult(at(d, { bill: { tariff: "B-2", kva: 197 }, assume: { escalationPct: 0, discountRatePct: 10, lifetimeYears: 10 }, cached: { key: studyKey(d, run, "load1", { tariff: "B-2", kva: 197 }, 2025), study: { ...study(d), minutes, rows: [r], loadPeakKw: Array(12).fill(200), rates: flat }, step: "", error: "" }, ...more }));
    if (res.state !== "ready") throw new Error(res.state);
    return res;
  };
  // 200 kW at pf 0.85 asks 235.3 kVA: the credit stops at 236, whatever was planned.
  const idr = (236 - 197) * 1000 * 631;
  it("is potential only: never in the saving, the payback or the NPV", () => {
    const yes = ready({}, fits), none = ready({ upgradeKva: null }, fits);
    expect(yes.upgrade).toMatchObject({ state: "potential", idr, toKva: 236 });
    expect([yes.saving, yes.money]).toEqual([none.saving, none.money]);
    expect(upgradeText(yes.upgrade)).toMatch(/potensi, bersyarat.*tidak bisa dipakai satu kali saja/i);
  });
  it("never credits more than the measured peak asks for", () => {
    expect(ready({ upgradeKva: 5000 }, fits).upgrade).toMatchObject({ idr, toKva: 236, planKva: 5000 });
  });
  it("needs a full year of 15 minute data", () => {
    expect(ready({}, fits, { measured: 8000 }).upgrade.state).toBe("data");
    expect(ready({}, fits, {}, 60).upgrade.state).toBe("data");
  });
  it("must still hold with the margin and with the battery at end of life", () => {
    expect(ready({ marginPct: 20 }, fits).upgrade.state).toBe("no");
    const worn = ready({}, { ...fits, eol: months([150, 150, 180, ...Array(9).fill(150)]) }).upgrade;
    expect(worn.state === "no" && worn.why).toMatch(/akhir umur.*Maret/);
  });
  it("is data kurang without a power factor, not a silent 1", () => {
    expect(ready({ powerFactor: null }, fits).upgrade).toEqual({ state: "data", why: "faktor daya pelanggan" });
  });
  it("is not the battery's doing when the peaks fit without it, and refuses a fee outside its band", () => {
    expect(ready({}, { ...fits, months: months(Array(12).fill(100), 120) }).upgrade.state).toBe("no");
    expect(ready({ feeBand: "tr200" }, fits).upgrade.state).toBe("data");
  });
});

describe("money never flatters", () => {
  const priced = (p: Partial<BatteryDesign> = {}) => typed({ ...p, unit: { ...typed().unit, priceIdr: 200 * 1e6 } });
  const run1 = (d: BatteryDesign, r: Partial<StudyRow> = {}, more: Partial<Situation> = {}, billIdr = 900) => {
    const res = batteryResult(at(d, { assume: { escalationPct: 0, discountRatePct: 0, lifetimeYears: 25 }, cached: { key: keyOf(d), study: { ...study(d), base: { ...base, billIdr: 100e6 + billIdr }, rows: [{ ...row, billIdr: 900, ...r }] }, step: "", error: "" }, ...more }));
    if (res.state !== "ready") throw new Error(res.state);
    return res;
  };
  it("stops the saving at the end of battery life, so payback cannot come after it", () => {
    const d = priced(), long = run1(d), short = run1(d, { eolYear: 3 });
    expect(long.money!.paybackYears).toBeCloseTo(4, 3);
    expect(short.money!.paybackYears).toBeNull();
    expect(Object.fromEntries(batteryRows(short))["Umur baterai"]).toContain("tahun ke-3");
    expect(Object.fromEntries(batteryRows(short))["Balik modal baterai"]).toContain("sebelum umur baterai habis");
  });
  it("is a gap, not zero, when a replacement year has no cost", () => {
    const r = run1(priced({ replaceYear: 9 }));
    expect([r.money, r.gap]).toEqual([null, "biaya ganti di tahun ke-9 belum diisi"]);
  });
  it("counts payback only when the total stays positive, and never says zero years", () => {
    const m = money(100, 250, { escalationPct: 0, discountRatePct: 0, lifetimeYears: 8 }, { capacityPct: [], eolYear: null }, { year: 4, idr: 400 }, null);
    expect(m.paybackYears).toBeCloseTo(6.5, 8);
    expect(money(100, 1, { escalationPct: 0, discountRatePct: 0, lifetimeYears: 8 }, { capacityPct: [], eolYear: null }, { year: null, idr: null }, null).paybackYears).toBeGreaterThan(0);
  });
  it("takes a typed O&M off and says when none is included", () => {
    expect(run1(priced({ omIdr: 20e6 })).money!.paybackYears).toBeCloseTo(5, 3);
    expect(Object.fromEntries(batteryRows(run1(priced())))["Biaya baterai"]).toContain("belum termasuk pemasangan dan O&M baterai");
  });
  it("calls nothing yearly and gives no payback on less than a full year", () => {
    const r = run1(priced(), {}, { measured: 720 });
    expect(r.money).toBeNull();
    const text = [verdict(r), ...batteryRows(r).flat()].join(" ");
    expect(text).toContain("720 jam");
    expect(text).not.toMatch(/setahun(?! penuh)|per tahun|tahun pertama/);
  });
});

describe("values that cannot be right", () => {
  const unit = (p: object) => typed({ unit: { ...typed().unit, ...p } });
  it.each([{ kwh: 100000 }, { kwh: -100 }, { chargeKw: 0 }, { dischargeKw: 50000 }, { dischargeKw: -50 }, { rtePct: 0 }, { rtePct: 0.91 }, { socMin: -5 }, { priceIdr: 600 }, { priceIdr: -1 }])("asks about %o", (p) => {
    const why = missingBattery(unit(p));
    expect(why.length).toBeGreaterThan(0);
    expect(batteryResult(at(unit(p))).state).toBe("incomplete");
  });
  it("asks about negative money", () => {
    for (const p of [{ installIdr: -1 }, { replaceIdr: -1 }, { omIdr: -1 }, { demandIdrPerKva: -1 }]) expect(missingBattery(typed(p)).join()).toContain("minus");
  });
  it("takes the reserve off the usable energy and is not ready when none is left", () => {
    const one = (reservePct: number) => typed({ goal: "backup", count: 1, reservePct });
    expect(batteryOf(layout(one(50)))!.usableKwh).toBe(45);
    expect(batteryOf(layout(one(100)))!.usableKwh).toBe(0);
    expect(batteryResult(at(one(100))).state).toBe("incomplete");
  });
});

describe("a result lapses with its inputs", () => {
  const d = typed();
  const input = { project_name: "x", pln_tariff_code: "I-3", contracted_power_kva: 400, monthly_consumption_kwh: 1, export_limitation_mode: "zero_export", capex_per_kwp_idr: 1, module_count: 2, inverter_ac_kw: 3, latitude: 1 };
  const made = { ...run, condition_set_id: "c", input, output: { engine_build: "a" } };
  const key = (r: typeof made, b = bill, year = 2025) => studyKey(d, r, "load1", b, year);
  it("changes with every field of the request, the bill, the year and the engine build", () => {
    for (const k of Object.keys(input)) {
      const changed = { ...made, input: { ...input, [k]: `${(input as Record<string, unknown>)[k]}!` } };
      // The tariff and the connection are taken from the bill, not from the old run.
      if (k !== "pln_tariff_code" && k !== "contracted_power_kva") expect([k, key(changed)]).not.toEqual([k, key(made)]);
    }
    expect(key(made, { ...bill, tariff: "B-3" })).not.toBe(key(made));
    expect(key(made, { ...bill, kva: 555 })).not.toBe(key(made));
    expect(key(made, bill, 2024)).not.toBe(key(made));
    expect(key({ ...made, output: { engine_build: "b" } })).not.toBe(key(made));
    expect(key({ ...made, condition_set_id: "d" })).not.toBe(key(made));
  });
  it("takes the tariff and connection as typed now over the last Hitung", () => {
    expect(billNow({}, { tariffGroup: "B3/TM", installedKva: 555 }, made)).toEqual({ tariff: "B-3", kva: 555 });
    expect(billNow({ pln_tariff_code: "I-4", contracted_power_kva: 600 }, { tariffGroup: "B-3", installedKva: 555 }, made)).toEqual({ tariff: "I-4", kva: 600 });
    expect(billNow(null, null, made)).toEqual({ tariff: "I-3", kva: 400 });
  });
  it("asks for the load year on a WBP tariff instead of guessing it", () => {
    expect(batteryResult(at(d, { fileYear: null })).state).toBe("incomplete");
    expect(batteryResult(at(typed({ loadYear: 2025 }), { fileYear: null })).state).toBe("ready");
  });
});

describe("what the engine warns", () => {
  it("is said in a sentence, known code or not", () => {
    const [weekend, eol, unknown] = warningTexts(["WBP_WEEKEND_RULE_UNVERIFIED", "BESS_EOL_REACHED_YEAR_9", "SOMETHING_NEW"]);
    expect(weekend).toContain("akhir pekan");
    expect(eol).toContain("tahun ke-9");
    expect(unknown).toContain("SOMETHING_NEW");
    expect(warningTexts(["PV_ONLY", "NEW_HERE"], ["PV_ONLY"])).toEqual([expect.stringContaining("1 catatan"), expect.stringContaining("(NEW_HERE)")]);
    const d = typed(), r = batteryResult(at(d, { cached: { key: keyOf(d), study: { ...study(d), warnings: ["SOMETHING_NEW"] }, step: "", error: "" } }));
    expect(r.state === "ready" && batteryRows(r).map(([, v]) => v).join()).toContain("SOMETHING_NEW");
  });
});

describe("one hour never shows both directions", () => {
  it("draws the difference and keeps the balance", () => {
    const n = Array(24).fill(0), h = dayOf({ load_power: n.map(() => 100), soc_pct: n.map(() => 50), bess_charge_power: n.map(() => 10), grid_to_batt_power: n.map(() => 10), bess_discharge_power: n.map(() => 30), batt_to_load_power: n.map(() => 30), grid_to_load_power: n.map(() => 70), grid_import_power: n.map(() => 80) }, 0)[0];
    expect([h.netted, h.charge, h.discharge, h.batteryToLoad, h.gridToLoad, h.gridToBattery]).toEqual([true, 0, 20, 20, 80, 0]);
    expect(h.batteryToLoad + h.gridToLoad + h.sunToLoad).toBe(h.load);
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

describe("the year of the load data", () => {
  const z = (n: number) => String(n).padStart(2, "0");
  const csv = (from: number, days: number, kw: (d: Date) => number) => ["waktu,kW", ...Array.from({ length: days * 24 }, (_, i) => { const d = new Date(from + i * 36e5); return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())} ${z(d.getUTCHours())}:00,${kw(d)}`; })].join("\n");
  const weekend = (d: Date) => (d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 10 : 100);
  const read = (text: string) => parseLoad(text, "a.csv", { unit: null, utcOffsetH: 7 }).file;
  it("is the file's year, leap or started mid-year, and keeps weekdays", () => {
    for (const year of [2024, 2025]) {
      const f = read(csv(Date.UTC(year, 6, 1), 60, weekend));
      expect(f.calendarYear).toBe(year);
      // Every filled day follows the calendar of that year, on both sides of 29 February.
      for (const [m, day] of [[0, 4], [0, 6], [3, 6], [3, 8], [11, 28]]) {
        const slot = (Date.UTC(2025, m, day) - Date.UTC(2025, 0, 1)) / 36e5;
        expect([year, m, day, f.hourly[slot]]).toEqual([year, m, day, weekend(new Date(Date.UTC(year, m, day)))]);
      }
    }
  });
  it("is left out when the file spans two years, with weekdays still taken from each date", () => {
    const f = read(csv(Date.UTC(2025, 11, 1), 62, weekend));
    expect(f.calendarYear).toBeUndefined();
    const slot = (Date.UTC(2025, 5, 7) - Date.UTC(2025, 0, 1)) / 36e5;
    expect(f.hourly[slot]).toBe(weekend(new Date(Date.UTC(2026, 5, 7))));
  });
});

describe("money only from checked schedules, K and a manual PR", () => {
  it("prints no battery money when the engine's schedule differs from the PLN table, at any class", () => {
    const d = typed(), old = batteryResult(at(d, { cached: { key: keyOf(d), study: { ...study(d), rates: [{ ...rates[0], wbp_rate_idr_per_kwh: 1400 }] }, step: "", error: "" } }));
    expect(old).toMatchObject({ state: "blocked", on: "tariff" });
    expect("saving" in old).toBe(false);
    expect(batteryResult(at(d, { cached: { key: keyOf(d), study: { ...study(d), rates: undefined }, step: "", error: "" } })).state).toBe("blocked");
  });
  it("says K is assumed with the range beside the saving, until it is typed with a source", () => {
    const r = batteryResult(at(typed()));
    expect(r.state === "ready" && verdict(r)).toMatch(/K 1,5 anggapan, PLN menetapkan 1,4 sampai 2: hemat baterai Rp\s?90 sampai Rp\s?130/);
    expect(missingBattery(typed({ kFactor: 1.6, kSource: "-" }))).toContain("Isi sumber faktor K");
    const mine = typed({ kFactor: 1.6, kSource: "tagihan Oktober" });
    expect(keyOf(mine)).not.toBe(keyOf(typed()));
    const used = [{ ...rates[0], k_factor_wbp: 1.6, wbp_rate_idr_per_kwh: 1.6 * 1035.78 }];
    const k = batteryResult(at(mine, { cached: { key: keyOf(mine), study: { ...study(mine), rates: used }, step: "", error: "" } }));
    expect(k.state === "ready" && verdict(k)).toMatch(/K 1,60? menurut tagihan Oktober/);
  });
  it("shows no money while the report PR is set by hand", () => {
    const r = batteryResult(at(typed(), { manualPr: 50 }));
    expect(r).toMatchObject({ state: "blocked", on: "pr" });
    expect(r.state === "blocked" && r.title).toContain("50,0 %");
  });
});
