import { beforeEach, describe, expect, it, vi } from "vitest";

const simulate = vi.fn();
vi.mock("../engine/client", () => ({ simulate: (...a: unknown[]) => simulate(...a) }));
vi.mock("../engine/sceneAdapter", () => ({ layoutToScene: () => ({ scene: null }) }));

import { newBattery, savingOf, type BatteryDesign } from "./battery";
import { runStudy, type StudyJob } from "./batteryRun";

const design = (p: Partial<BatteryDesign> = {}): BatteryDesign => ({ ...newBattery("backup"), count: 1, reservePct: 50, unit: { ...newBattery("backup").unit, kwh: 100, chargeKw: 50, dischargeKw: 50, source: "d" }, ...p });
type Sent = { battery: null | { capacity_kwh: number; dispatch: { outage_hours: number[] } }; consumption: { calendar_year?: number } };
// A blackout lowers the bill in this engine, as a real one would: less is bought while the grid is off.
const answer = (input: Sent) => {
  const dark = input.battery?.dispatch.outage_hours.length ?? 0;
  return Promise.resolve({ output: { engine_build: "e1", simulation_id: "s", post_solar_annual_pln_bill_idr: input.battery ? 900 - dark : 1000, annual_self_consumed_kwh: 1, annual_grid_export_kwh: 0, annual_savings_idr: 5, annual_p50_kwh: 9, warnings: [],
    battery: input.battery && { usable_kwh: 90, annual_charge_kwh: 10, annual_discharge_kwh: 9, annual_unserved_load_kwh: dark * 70, annual_backup_avoided_unserved_kwh: dark ? 45 : 0 } } });
};
const job = (d: BatteryDesign, p: Partial<StudyJob> = {}): StudyJob => ({
  design: d, result: { simulation_id: "r", input: {} } as StudyJob["result"], layout: {} as StudyJob["layout"], load: { name: "l", stepMin: 60, utcOffsetH: 7, hourly: [1] }, loadId: "l", bill: { tariff: "I-3", kva: 400 }, year: 2025,
  counts: [1], prior: null, onStep: () => {}, signal: new AbortController().signal, ...p,
});

describe("battery runs", () => {
  beforeEach(() => { simulate.mockReset(); simulate.mockImplementation(answer); });
  it("never lets a blackout into a bill: a week dark saves exactly what no blackout saves", async () => {
    const week = await runStudy(job(design({ outage: { date: "28-07", hour: 15, hours: 168 } }))), none = await runStudy(job(design()));
    expect(savingOf(week.rows[0], week.base, null, "")).toEqual(savingOf(none.rows[0], none.base, null, ""));
    expect(none.rows[0].usableKwh).toBe(45);
    expect([week.rows[0].backedKwh, week.rows[0].unservedKwh > 0]).toEqual([45, true]);
    expect((simulate.mock.calls[0][0] as Sent).consumption.calendar_year).toBe(2025);
  });
  it("asks again at end-of-life capacity when an upgrade is weighed", async () => {
    await runStudy(job(design({ goal: "peak", reservePct: null, upgradeKva: 500 })));
    expect(simulate.mock.calls.map((c) => (c[0] as Sent).battery?.capacity_kwh ?? 0)).toEqual([0, 100, 70]);
  });
  it("throws the kept answers away when the engine has been rebuilt since", async () => {
    const first = await runStudy(job(design()));
    const next = await runStudy(job(design(), { counts: [2], prior: { ...first, engine: "old" } }));
    expect([next.engine, next.rows.map((r) => r.count)]).toEqual(["e1", [1, 2]]);
  });
});
