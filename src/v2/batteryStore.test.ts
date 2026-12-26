import { describe, expect, it, vi } from "vitest";

const waiting: Array<() => void> = [], asked: number[][] = [];
vi.mock("./batteryRun", () => ({
  runStudy: (job: { counts: number[]; prior: { rows: Array<{ count: number }> } | null }) => new Promise((done) => {
    asked.push(job.counts);
    waiting.push(() => done({ rows: [...(job.prior?.rows ?? []), ...job.counts.map((count) => ({ count }))] }));
  }),
}));
vi.mock("./load", async (original) => ({ ...(await original<typeof import("./load")>()), readLoad: () => Promise.resolve({}) }));

import { newBattery } from "./battery";
import { assumptionsNow, ensure, noteAssumptions } from "./batteryStore";
import { DEFAULT_ASSUMPTIONS } from "./economics";

const tick = () => new Promise((done) => setTimeout(done, 0));
describe("battery store", () => {
  it("computes a size asked while another is running, instead of hanging on it", async () => {
    const design = { ...newBattery("self"), count: 1 }, data = { project: { id: "p" }, layout: {}, load: { id: "l" }, engineResult: { simulation_id: "r" } } as never;
    const bill = { tariff: "R-1", kva: 5 };
    const one = ensure({ data, design, bill, counts: [1] }), two = ensure({ data, design: { ...design, count: 2 }, bill, counts: [2] });
    await tick(); waiting.shift()!();
    await one; await tick(); waiting.shift()!();
    await two;
    expect(asked).toEqual([[1], [2]]);
  });
  it("hands an edited assumption to every screen at once", () => {
    for (const k of ["escalationPct", "discountRatePct", "lifetimeYears"] as const) {
      noteAssumptions("q", { ...DEFAULT_ASSUMPTIONS, [k]: 11 });
      expect(assumptionsNow("q")![k]).toBe(11);
    }
  });
});
