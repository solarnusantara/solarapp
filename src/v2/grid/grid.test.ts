import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { plant } from "../cad/plantFixture";
import { capShare, harmonics, parseSpectrum } from "./harmonics";
import { currentLimitPct } from "./limits";
import { loadFlow, type LfNode } from "./loadflow";
import { requirements } from "./require";
import { gridZ, shortCircuits, trafoZ } from "./short";
import { study, studyOf } from "./study";
import { suggestions, worst } from "./suggest";
import { atMost, within, worstOf, VERDICT } from "./verdict";
import { drawingSet } from "../cad/set";

describe("load flow", () => {
  // Two buses have a closed form: V2⁴ + V2²(2(PR+QX) − V1²) + (P²+Q²)(R²+X²) = 0, line to line, total power.
  const closed = (v1: number, p: number, q: number, r: number, x: number) => { const b = 2 * (p * r + q * x) - v1 * v1, c = (p * p + q * q) * (r * r + x * x); return Math.sqrt((-b + Math.sqrt(b * b - 4 * c)) / 2); };
  it.each([[200, 90, 0.02, 0.03], [-150, 0, 0.02, 0.03], [-100, 40, 0.05, 0.01]])("agrees with the two bus solution, %i kW %i kvar", (p, q, r, x) => {
    const out = loadFlow([{ id: "s", parent: null }, { id: "l", parent: "s", feed: { r, x }, p, q }], 400);
    expect(out.converged).toBe(true);
    const v = out.buses.get("l")!.v;
    expect(v).toBeCloseTo(closed(400, p * 1000, q * 1000, r, x), 6);
    const i2 = (p * p + q * q) * 1e6 / (v * v);
    expect(out.lossKw).toBeCloseTo((i2 * r) / 1000, 6);
    // Power arriving at the node is what the load takes.
    expect(out.buses.get("l")!.p).toBeCloseTo(p, 6);
    if (p < 0 && q === 0) expect(v).toBeGreaterThan(400);
  });
  it("applies a transformer tap as an ideal ratio", () => {
    const out = loadFlow([{ id: "s", parent: null }, { id: "l", parent: "s", feed: { r: 0, x: 0.01, boost: 1.025 } }], 400);
    expect(out.buses.get("l")!.v).toBeCloseTo(410, 9);
  });
  // Baran and Wu (1989), 33 bus feeder at 12,66 kV, data of MATPOWER case33bw. Published: losses 202,68 kW
  // and 135,14 kvar, lowest voltage 0,9131 pu at bus 18.
  it("reproduces the 33 bus feeder of Baran and Wu", () => {
    const load = [[0, 0], [100, 60], [90, 40], [120, 80], [60, 30], [60, 20], [200, 100], [200, 100], [60, 20], [60, 20], [45, 30], [60, 35], [60, 35], [120, 80], [60, 10], [60, 20], [60, 20], [90, 40], [90, 40], [90, 40], [90, 40], [90, 40], [90, 50], [420, 200], [420, 200], [60, 25], [60, 25], [60, 20], [120, 70], [200, 600], [150, 70], [210, 100], [60, 40]];
    const lines = "1 2 .0922 .0470;2 3 .4930 .2511;3 4 .3660 .1864;4 5 .3811 .1941;5 6 .8190 .7070;6 7 .1872 .6188;7 8 .7114 .2351;8 9 1.0300 .7400;9 10 1.0440 .7400;10 11 .1966 .0650;11 12 .3744 .1238;12 13 1.4680 1.1550;13 14 .5416 .7129;14 15 .5910 .5260;15 16 .7463 .5450;16 17 1.2890 1.7210;17 18 .7320 .5740;2 19 .1640 .1565;19 20 1.5042 1.3554;20 21 .4095 .4784;21 22 .7089 .9373;3 23 .4512 .3083;23 24 .8980 .7091;24 25 .8960 .7011;6 26 .2030 .1034;26 27 .2842 .1447;27 28 1.0590 .9337;28 29 .8042 .7006;29 30 .5075 .2585;30 31 .9744 .9630;31 32 .3105 .3619;32 33 .3410 .5302".split(";").map((l) => l.split(" ").map(Number));
    const nodes: LfNode[] = [{ id: "1", parent: null }, ...lines.map(([from, to, r, x]) => ({ id: String(to), parent: String(from), feed: { r, x }, p: load[to - 1][0], q: load[to - 1][1] }))];
    const out = loadFlow([...nodes].reverse(), 12660);
    expect(out.converged).toBe(true);
    expect(out.lossKw).toBeCloseTo(202.68, 1); expect(out.lossKvar).toBeCloseTo(135.14, 1);
    const worst = [...out.buses].reduce((a, b) => (b[1].v < a[1].v ? b : a));
    expect(worst[0]).toBe("18"); expect(worst[1].v / 12660).toBeCloseTo(0.9131, 4);
  });
});

describe("short circuit, the same numbers as the engine", () => {
  const z = trafoZ({ kva: 1000, ukPct: 6, volts: 400 });
  it("gives 25,26 kA behind 6 % and 1.000 kVA", () => {
    expect(Math.hypot(z.r, z.x)).toBeCloseTo(0.0096, 12);
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z }], 400);
    expect(r.get("t")!.ik3).toBeCloseTo(25.26, 1);
    expect(r.get("s")!.ik3).toBeNull();
  });
  it("adds 100 m of 16 mm² copper as the engine does", () => {
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z }, { id: "p", parent: "t", max: { r: 1.15 * 0.1, x: 0 } }], 400);
    expect(Math.hypot(r.get("p")!.z.r, r.get("p")!.z.x)).toBeCloseTo(Math.hypot(0.115, 0.0096), 9);
  });
  it("corrects a transformer whose losses are known, and takes the grid from its power or its current", () => {
    const c = trafoZ({ kva: 1000, ukPct: 6, pkKw: 10.5, volts: 400 });
    // R = Pk·U²/S² = 1,68 mΩ, X = √(Z² − R²), K_T = 0,95·1,05/(1 + 0,6·x_T)
    const r = 0.00168, x = Math.sqrt(0.0096 ** 2 - r ** 2), kt = (0.95 * 1.05) / (1 + 0.6 * (x / 0.0096));
    expect(c.r).toBeCloseTo(r * kt, 9); expect(c.x).toBeCloseTo(x * kt, 9);
    expect(gridZ(400, { ka: 10 })!.x).toBeCloseTo((1.05 * 400) / (Math.sqrt(3) * 10000), 12);
    expect(gridZ(400, { mva: 250 })!.x).toBeCloseTo((1.05 * 400 ** 2) / 250e6, 12);
  });
  it("adds the inverters to every bus and follows the fault loop for one phase", () => {
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z, loop: z }, { id: "p", parent: "t", max: { r: 0.01, x: 0 }, loop: { r: 0.03, x: 0 } }], 400, 500);
    expect(r.get("t")!.ik3).toBeCloseTo(25.26 + 0.5, 1);
    expect(r.get("p")!.ik1).toBeCloseTo((0.95 * 400) / Math.sqrt(3) / Math.hypot(0.03, z.x) / 1000, 9);
  });
});

describe("harmonics", () => {
  it("reads a typed or pasted spectrum and says what it could not read", () => {
    const r = parseSpectrum("3=0,5; 5: 1.8\n7\t1,2 %\nh11 0,6; sebelas");
    expect([...r.orders]).toEqual([[3, 0.5], [5, 1.8], [7, 1.2], [11, 0.6]]);
    expect(r.bad).toEqual(["sebelas"]);
  });
  it("has the limits of the distribution code", () => expect([3, 5, 13, 19, 25, 37, 4].map(currentLimitPct)).toEqual([4, 4, 2, 1.5, 0.6, 0.3, 1]));
  it("sums the inverters, relates them to the demand current and raises a voltage over the impedance", () => {
    const r = harmonics({ spectrum: new Map([[5, 3], [7, 4]]), ratedA: [100, 100], ilA: 400, volts: 400, z: { r: 0, x: 0.01 } });
    expect(r.orders[0].amps).toBeCloseTo(6, 9); expect(r.orders[0].pct).toBeCloseTo(1.5, 9);
    expect(r.orders[0].vPct).toBeCloseTo((6 * 0.05 / (400 / Math.sqrt(3))) * 100, 9);
    expect(r.tddPct).toBeCloseTo(2.5, 9); expect(r.over).toBe(0);
  });
  it("finds the resonance of a capacitor bank and the current it amplifies", () => {
    // 2 mΩ reactance at 400 V and 200 kvar: X_C = 0,8 Ω, resonance at √(0,8 / 0,002) = 20.
    const at = { r: 0.0001, x: 0.002 }, r = harmonics({ spectrum: new Map([[19, 1]]), ratedA: [1000], ilA: 1000, volts: 400, z: at, capKvar: 200 });
    expect(r.resonance).toBeCloseTo(20, 6);
    expect(capShare(19, at, 400, 200)).toBeGreaterThan(8);
    expect(r.orders[0].amps).toBeGreaterThan(80); expect(r.over).toBeGreaterThan(0);
  });
});

const flat = (n: number) => ({ settings: { areaWidth: 120000, areaHeight: 90000 }, segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, visible: true, panels: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: (i % 40) * 1154, y: Math.floor(i / 40) * 2300, w: 1134, h: 2278 })) }] });
const full = { trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", trafoCableRuns: 4, trafoKva: 630, trafoUkPct: 4, trafoPkKw: 6.5, gridSkMva: 250, lvmdpM: 40, lvmdpBusA: 1250, acdbBusA: 630, lvmdpIcuKa: 36, acdbIcuKa: 25, loadPeakKw: 300, loadNormalKw: 180, loadDayMinKw: 30, loadPf: 0.85, earthing: "TN-C-S", invFaultA: 180, harmSpectrum: "3=0,4;5=1,5;7=1,1;11=0,8;13=0,6", harmSource: "Laporan uji", exportKw: 0 };
const of = (layout: any, site = {}) => { const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...full, ...site } } }, null); return study({ design: d })!; };

describe("the study of a design", () => {
  const s = of(flat(360));
  it("solves every case and keeps the power balance", () => {
    expect(s.cases.map((c) => c.id)).toEqual(["puncak", "siang", "normal", "ekspor"]);
    for (const c of s.cases) {
      const f = c.flow!;
      expect(f.converged).toBe(true);
      expect(f.exchangeKw).toBeCloseTo(f.loadKw - f.invKw + f.lossKw - f.buses.get("mv")!.lossKw - f.buses.get("tr")!.lossKw - f.buses.get("main")!.lossKw, 3);
    }
  });
  it("shows reverse power when the sun gives more than the building takes, and holds the export limit", () => {
    const of = (id: string) => s.cases.find((c) => c.id === id)!.flow!;
    expect(of("puncak").buses.get("main")!.p).toBeGreaterThan(0);
    expect(of("siang").exchangeKw).toBeLessThan(-50);
    expect(of("siang").buses.get("inv-0")!.p).toBeLessThan(0);
    expect(-of("ekspor").exchangeKw).toBeLessThanOrEqual(0.01);
    expect(of("ekspor").invKw).toBeLessThan(of("siang").invKw);
  });
  it("lowers the fault current along the cables, and loads the transformer by its rating", () => {
    const sc = s.sc!;
    expect(sc.get("tr")!.ik3!).toBeGreaterThan(sc.get("acdb-0")!.ik3!);
    expect(sc.get("acdb-0")!.ik3!).toBeGreaterThan(sc.get("inv-0")!.ik3!);
    expect(sc.get("main")!.ik1!).toBeLessThan(sc.get("main")!.ik3!);
    const b = s.cases[0].flow!.buses.get("tr")!;
    expect(b.loadingPct).toBeCloseTo((Math.hypot(b.p, b.q) / 630) * 100, 6);
  });
  it("flags a breaker that cannot break the current", () => expect(of(flat(360), { acdbIcuKa: 6 }).findings.some((f) => f.text.includes("Icu"))).toBe(true));
  it("says what is missing and computes nothing from a guess", () => {
    const none = of(flat(360), { trafoKva: undefined, loadPeakKw: undefined, loadPf: undefined, harmSpectrum: undefined });
    expect(none.sc).toBeNull();
    expect(none.scMissing[0].key).toBe("trafoKva");
    expect(none.cases.every((c) => c.flow === null)).toBe(true);
    expect(none.cases[0].missing.map((m) => m.key)).toEqual(["trafoKva", "loadPeakKw", "loadPf"]);
    expect(none.harm).toBeNull();
    expect(none.harmMissing.map((m) => m.key)).toContain("harmSpectrum");
  });
  it("takes a supply without its own transformer from the utility's fault current", () => {
    const lv = of(flat(360), { trafoKva: undefined, trafoUkPct: undefined, gridSkMva: undefined, iscKa: 10 });
    expect(lv.sc!.get("main")!.ik3!).toBeCloseTo(10 + lv.sc!.get("main")!.inverters, 3);
    expect(lv.cases[0].flow!.converged).toBe(true);
  });
  it("lets another source sit on a bus", () => {
    const d = deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: full } } as any, null);
    const b = study({ design: d, extra: [{ id: "bat", label: "Baterai", bus: "main", pKw: { siang: -50 }, faultA: 100, harmonicsA: { 5: 3 } }] })!;
    expect(b.cases[1].flow!.exchangeKw).toBeCloseTo(s.cases[1].flow!.exchangeKw + 50, 0);
    expect(b.sc!.get("main")!.inverters - s.sc!.get("main")!.inverters).toBeCloseTo(0.1, 9);
    expect(b.harm!.orders.find((o) => o.h === 5)!.amps).toBeGreaterThan(s.harm!.orders.find((o) => o.h === 5)!.amps);
  });
  it("gives a large plant a transformer and a panel each", () => {
    const d = deriveDesign({ ...plant(3), settings: { ...plant(3).settings, siteData: { ...full, trafoKva: undefined, trafoUkPct: 6, lvmdpM: undefined, trafoLvM: 20, loadPeakKw: 1500, loadNormalKw: 900, loadDayMinKw: 200, exportKw: undefined, meter: "Tegangan menengah (CT dan PT)" } } }, null);
    const big = study({ design: d })!;
    expect(big.net.many).toBe(true);
    expect(big.net.nodes.filter((n) => n.kind === "trafo").length).toBeGreaterThan(1);
    expect(big.cases.every((c) => c.flow?.converged)).toBe(true);
    expect(big.cases[1].flow!.exchangeKw).toBeLessThan(0);
    expect(big.mvKa).toBeGreaterThan(5);
  });
});

describe("results that cannot lie", () => {
  it("never calls a missing or partial value a pass", () => {
    expect(atMost(null, 25)).toBe("belum"); expect(atMost(10, undefined)).toBe("belum"); expect(atMost(NaN, 25)).toBe("belum");
    expect(atMost(10, 25, false)).toBe("belum"); expect(atMost(30, 25, false)).toBe("gagal"); expect(atMost(25, 25)).toBe("lolos");
    expect(within(undefined, 90, 105)).toBe("belum"); expect(within(105.1, 90, 105)).toBe("gagal");
    expect(worstOf([])).toBe("belum"); expect(worstOf(["lolos", "belum"])).toBe("belum"); expect(worstOf(["lolos", "belum", "gagal"])).toBe("gagal");
  });
  it("keeps a fault check open while the inverters' share is unknown", () => expect(of(flat(360), { invFaultA: undefined }).scComplete).toBe(false));
  it("drops the sign-off by itself when an input changes", () => {
    const s = of(flat(360)), sign = { name: "A", no: "1", at: "2026-12-26", key: s.key };
    expect(of(flat(360), { engSign: sign }).signed).toEqual(sign);
    for (const change of [{ loadPeakKw: 310 }, { trafoUkPct: 4.5 }, { harmSource: "lain" }, { invFaultA: 190 }]) {
      const after = of(flat(360), { engSign: sign, ...change });
      expect(after.signed).toBeNull(); expect(after.lapsed).toBe(true);
    }
    expect(of(flat(361), { engSign: sign }).signed).toBeNull();
    const d = deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, engSign: sign } } } as any, null), r = requirements(study({ design: d }), d.site, 209, false);
    expect(r.find((x) => x.id === "flow")!.state).toBe("siap");
  });
  it("asks each class for its own documents, and an attached study counts first", () => {
    const s = of(flat(360));
    expect(requirements(s, full, 90, false).filter((r) => r.asked)).toHaveLength(0);
    expect(requirements(s, full, 200, false).filter((r) => r.asked).map((r) => r.id)).toEqual(["short", "flow", "harm", "load", "freq"]);
    expect(requirements(s, full, 600, false).filter((r) => r.asked)).toHaveLength(6);
    expect(requirements(null, { docShort: "Laporan 1" }, 600, false)[0].state).toBe("siap");
    expect(requirements(s, full, 600, false).find((r) => r.id === "flow")!.state).toBe("ahli");
  });
  it("offers only fixes it has proved by computing them", () => {
    const layout = flat(360), site = { ...full, trafoCableM: 60, trafoCableMm2: "NYY 120 mm² (Cu)", trafoCableRuns: 4, sourcePct: 104, exportKw: undefined };
    const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: site } } as any, null), input = { design: d }, base = study(input)!;
    expect(worst(base).vMax).toBeGreaterThan(105);
    const fixes = suggestions(input, base);
    expect(fixes.length).toBeGreaterThan(0);
    for (const f of fixes) if (f.apply?.site) expect(worst(study({ design: d, site: { ...d.site, ...f.apply.site } })!).vMax).toBeLessThanOrEqual(105);
  });
});

describe("the sheets", () => {
  const load = { id: "l", name: "meter", stepMin: 60, utcOffsetH: 7, kwh: 1, peakKw: 300, measured: 8760 };
  const set = (site: object, n = 360) => { const base = flat(n), layout: any = { ...base, settings: { ...base.settings, load, siteData: { ...full, ...site } } }; const design = deriveDesign(layout, null); return { design, layout, all: drawingSet({ design, layout, project: null })! }; };
  const text = (sheet: { ents: any[] }) => sheet.ents.filter((e) => e.k === "text").map((e) => e.text ?? e.s ?? e.t ?? e.value).join("|");
  const grid = (s: ReturnType<typeof set>) => s.all.sheets.filter((q) => /^EL-0(08|09|10|11)/.test(q.no));

  it("adds them from 100 kWp, marked until an engineer signs", () => {
    const small = set({}, 100), big = set({});
    expect(grid(small)).toHaveLength(0);
    expect(grid(big).map((q) => q.no)).toEqual(expect.arrayContaining(["EL-008", "EL-009", "EL-010"]));
    for (const q of grid(big)) expect(text(q)).toContain("BELUM DIPERIKSA AHLI");
    const signed = set({ engSign: { name: "Ahli Uji", no: "1", at: "2026-12-26", key: studyOf(big.design, big.layout)!.key } });
    for (const q of grid(signed)) expect(text(q)).not.toContain("BELUM DIPERIKSA AHLI");
    expect(text(grid(signed)[0])).toContain("Ahli Uji");
    expect(text(signed.all.sheets.find((q) => q.no === "GN-002")!)).toContain("diperiksa Ahli Uji");
  });
  it("never words an unknown as a pass", () => {
    const s = set({ invFaultA: undefined, harmSpectrum: undefined, loadPf: undefined, gridSkMva: undefined });
    for (const q of grid(s)) expect(text(q).split("|")).not.toContain(VERDICT.lolos);
    expect(text(grid(s).find((q) => q.no === "EL-010")!)).toContain(VERDICT.belum);
  });
});

describe("the 20 kV bus", () => {
  it("is given at its own voltage, with no one phase loop", () => {
    const s = of(flat(360)), mv = s.sc!.get("mv")!;
    expect(mv.ik3).toBeCloseTo(s.mvKa!, 9);
    expect(mv.ik3!).toBeCloseTo((1.05 * 250) / (Math.sqrt(3) * 20), 0);
    expect(mv.ik1).toBeNull();
  });
});

describe("what is printed", () => {
  it("cuts no caption short, with one panel or two", () => {
    for (const n of [360, 5000]) {
      const base = flat(n), layout: any = { ...base, settings: { ...base.settings, load: { id: "l", name: "m", stepMin: 60, utcOffsetH: 7, kwh: 1, peakKw: 300, measured: 8760 }, siteData: { ...full, trafoLvM: 20 } } };
      const set = drawingSet({ design: deriveDesign(layout, null), layout, project: null })!;
      for (const q of set.sheets.filter((x) => /^EL-0(08|09|10|11)/.test(x.no))) expect(q.ents.flatMap((e) => (e.k === "text" && e.t.endsWith("..") ? [`${q.no} ${e.t}`] : []))).toEqual([]);
    }
  });
});
