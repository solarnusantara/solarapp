import { describe, expect, it } from "vitest";
import type { HourlySimResponse } from "../api";
import { branchResults } from "./branchCheck";
import { microCircuit } from "../engine/microCircuit";
import { wantedConditions } from "../engine/projectConditions";
import type { ConditionSet, Scene } from "../engine/types";
import { conversionOf, decidedByMlpe, type MicroPlant } from "./mlpe";
import { addSims } from "./simulate";

const plant: MicroPlant = { model: null, per: 2, units: 24, unitW: 800, effPct: 97, vac: 230, module: { wp: 580, voc: 52, vmp: 43, imp: 13.5, isc: 14.3, tempCoeffVoc: -0.25, tempCoeffPmax: -0.29 } };
const scene = (a: number, b: number) => ({ modules: [...Array(a + b).keys()].map((i) => ({ id: `m${i}`, field_segment_id: i < a ? "east" : "west" })) }) as unknown as Scene;

describe("microinverter circuit for the engine", () => {
  const c = microCircuit(scene(41, 7), plant, "M");
  const inverters = c.nodes.filter((n) => n.type === "inverter") as any[], strings = c.nodes.filter((n) => n.type === "string") as any[];
  it("keeps each unit's AC power, per roof and modules per unit", () => {
    // East: 20 full units and one with a single module. West: 3 full units and one with a single module.
    expect(inverters.map((n) => n.nominal_ac_power_kw)).toEqual([16, 0.8, 2.4, 0.8]);
  });
  it("puts every module on exactly one string, with equal strings on one input", () => {
    expect(strings.flatMap((s) => s.module_ids).sort()).toEqual(scene(41, 7).modules.map((m) => m.id).sort());
    for (const i of inverters) for (const input of i.mppt_inputs) expect(new Set(input.string_ids.map((id: string) => strings.find((s) => s.id === id).module_ids.length)).size).toBe(1);
  });
  it("has no MLPE node: the efficiency is applied once, by the condition set", () => expect(c.nodes.some((n) => n.type === "mlpe")).toBe(false));
});

describe("what the module electronics decide", () => {
  const base = { inverter_efficiency_pct: 96, mismatch: { pct: 2 }, dc_wiring: { mode: "pct", pct: 1.5 } } as unknown as ConditionSet;
  const micro = { kind: "micro", plant } as const, string = { kind: "string" } as const;
  it("is unknown, never a default, while the datasheet efficiency is missing", () => {
    const gaps = [{ key: "microEff" as const, text: "Efisiensi" }];
    expect(conversionOf({ site: { mlpe: "Mikroinverter" }, micro: { plant: null, energyGaps: gaps } as any })).toEqual({ kind: "unknown", missing: gaps });
    expect(conversionOf({ site: { mlpe: "Optimiser" } }).kind).toBe("unknown");
  });
  it("replaces conversion, mismatch and DC wiring for microinverters, and gives them back to strings", () => {
    const put = wantedConditions({}, undefined, base, micro);
    expect(put.inverter_efficiency_pct).toBe(97);
    expect(put.mismatch?.pct).toBe(0);
    expect(decidedByMlpe(micro)).toEqual(["mismatchLossPct", "dcWiringLossPct"]);
    expect(wantedConditions({}, undefined, base, string, put).inverter_efficiency_pct).toBe(96);
    expect(wantedConditions({}, undefined, base, string, null).inverter_efficiency_pct).toBeUndefined();
  });
});

describe("runs of one plant added together", () => {
  const run = (kwp: number, kwh: number, poa: number, loss: number) => ({ capacityKwp: kwp, inverterAcKw: kwp, energyAcKwh: kwh, poaKwhM2: poa, avgWeightedCellTempC: 40, losses: { clippingPct: loss },
    monthly: [{ month: "Jan", energyAcKwh: kwh, clippingKwh: 1, poaKwhM2: poa, avgWeightedCellTempC: 40 }], heatmap12x24: [[1, 2]], hourlyAcKwh: [kwh] }) as unknown as HourlySimResponse;
  it("adds energy and weighs shares", () => {
    const s = addSims([run(10, 14000, 1800, 1), run(30, 42000, 1600, 3)]);
    expect([s.energyAcKwh, s.capacityKwp, s.specificYield, s.poaKwhM2]).toEqual([56000, 40, 1400, 1650]);
    expect(s.losses.clippingPct).toBeCloseTo(2.5);
    expect(s.monthly[0].clippingKwh).toBe(2);
    expect([s.heatmap12x24, s.hourlyAcKwh]).toEqual([[[2, 4]], [56000]]);
  });
});

describe("AC branch tests", () => {
  const micro = { branches: [{ no: 1, units: [0, 1, 2] }] } as any;
  const at = (r: object) => branchResults(micro, { branchTests: { 1: r } } as any)[0];
  const all = { pe: true, polarity: true, live: true, vac: 231, ins: 50, seen: 3, n: 3 };
  it("needs every test, and every unit seen", () => {
    expect([at({}).state, at(all).state, at({ ...all, vac: undefined }).state]).toEqual(["todo", "ok", "check"]);
    expect([at({ ...all, seen: 2 }).state, at({ ...all, ins: 0.4 }).state, at({ ...all, n: 4 }).state]).toEqual(["fail", "fail", "check"]);
  });
});
