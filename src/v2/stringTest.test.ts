import { describe, expect, it } from "vitest";
import { compareMonths } from "./ActualProduction";
import type { PvString } from "./cad/strings";
import { countStates, evaluate, orphans, siteNames, type Reading } from "./stringTest";
import { labelsHtml, stringReportHtml } from "./stringTestPrint";

const strings = Array.from({ length: 5 }, (_, i) => ({ name: `1.0${i + 1}`, key: `1.0${i + 1}`, inverter: 0, mppt: 1 + (i >> 1), at: Array(22).fill({ x: 0, y: 0 }) }) as unknown as PvString);
const module: any = { manufacturer: "M", model: "X", voc: 50, isc: 14, tempCoeffVoc: -0.25, tempCoeffIsc: 0.05 };
const run = (r: Record<string, Reading>, m: any = module, info = {}) => evaluate(strings, r, m, info);
const hot = { g: 800, t: 55 }, voc = 22 * 50 * (1 - 0.0025 * 30), isc = 14 * 0.8 * 1.015;

describe("string test", () => {
  it("names strings as on site", () => { expect([...siteNames(strings).values()]).toEqual(["M1-S1", "M1-S2", "M2-S1", "M2-S2", "M3-S1"]); });
  it("goes by the datasheet at the measured light and temperature", () => {
    const [a, b] = run({ "1.01": { ...hot, voc, isc, ins: "OL" } });
    expect(a).toMatchObject({ state: "ok", vocBy: "datasheet", iscBy: "datasheet", notes: [] });
    expect(a.vocExp).toBeCloseTo(1017.5, 6); expect(a.iscExp).toBeCloseTo(11.368, 6); expect(b.state).toBe("todo");
  });
  it("finds one missing module inside the tolerance, and several outside it", () => {
    const [a, b] = run({ "1.01": { ...hot, voc: (voc * 21) / 22, isc }, "1.02": { ...hot, voc: (voc * 19) / 22, isc } });
    expect(a.state).toBe("check"); expect(a.notes[0]).toContain("setara 1 modul");
    expect(b.state).toBe("fail"); expect(b.notes[0]).toContain("setara 3 modul");
  });
  it("reports swapped poles, bad insulation and low current", () => {
    const [a, b, c] = run({ "1.01": { ...hot, voc: -voc, isc }, "1.02": { ...hot, voc, isc, ins: 0.4 }, "1.03": { ...hot, voc, isc: isc * 0.8 } });
    expect(a.notes.join()).toContain("tertukar"); expect(b.notes.join()).toContain("isolasi"); expect(c.notes.join()).toContain("Isc kurang 20,0%");
    expect([a, b, c].map((x) => x.state)).toEqual(["fail", "fail", "fail"]);
  });
  it("compares equal strings when there is no module or no light", () => {
    const r = run({ "1.01": { voc: 900, isc: 4.5 }, "1.02": { voc: 902, isc: 4.6 }, "1.03": { voc: 780, isc: 4.55 } }, null);
    expect(r[0]).toMatchObject({ state: "ok", vocBy: "peers", iscBy: "peers" }); expect(r[2].state).toBe("fail");
    expect(run({ "1.01": { voc: 900, isc: 4.5 } }, null)[0].notes.join()).toContain("belum bisa dinilai");
  });
  it("asks for what is really missing", () => {
    const isc = (m: any, r: Reading) => run({ "1.01": { voc: 900, isc: 4, ...r } }, m)[0].notes.find((t) => t.startsWith("Isc"));
    expect(isc(null, { g: 800 })).toContain("pilih tipe modul"); expect(isc(module, {})).toContain("isi sinar");
  });
  it("compares currents per unit of light", () => {
    const r = run({ "1.01": { voc: 900, isc: 4, g: 500 }, "1.02": { voc: 900, isc: 6.4, g: 800 }, "1.03": { voc: 900, isc: 8, g: 1000 } }, null);
    expect(r.slice(0, 3).map((x) => Math.round(x.iscDev!))).toEqual([0, 0, 0]);
  });
  it("does not trust weak light or an old module count", () => {
    const [a, b] = run({ "1.01": { voc, isc: 3, g: 250, t: 30 }, "1.02": { ...hot, voc, isc, n: 20 } });
    expect(a.iscBy).toBeNull(); expect(a.state).toBe("check"); expect(b.notes[0]).toContain("Ukur ulang");
  });
  it("takes the limits of the project", () => {
    const r = { "1.01": { ...hot, voc, isc: isc * 0.93 } };
    expect(run(r)[0].state).toBe("ok"); expect(run(r, module, { iscTol: 5 })[0].state).toBe("fail");
  });
  it("prints two labels per string and escapes names", () => {
    const r = run({ "1.01": { ...hot, voc, isc, by: "<b>x" } }), html = stringReportHtml(r, {}, { name: "<i>P" } as any, null);
    expect(labelsHtml(r, "P", (n) => `https://x/${n}`).match(/class="l"/g)).toHaveLength(10);
    expect(html).not.toContain("<b>x"); expect(html).not.toContain("<i>P"); expect(html).toContain("1 lolos");
    expect(countStates(r)).toEqual({ todo: 4, ok: 1, check: 0, fail: 0 });
  });
  it("keeps readings of strings that are gone in sight", () => { expect(orphans(strings, { "2.01": { voc: 1 }, "1.01": { voc: 1 }, "3.01": {} })).toEqual(["2.01"]); });
});

it("compares only months that were metered", () => {
  const c = compareMonths(Array(12).fill(110), { "2026-01": 100, "2026-02": 0, "2025-03": 5 }, 2026);
  expect(c).toMatchObject({ months: 1, sim: 110, real: 100 }); expect(c.dev).toBeCloseTo(10, 6); expect(c.rows[1].dev).toBeNull(); expect(c.rows[2].real).toBeNull();
});
