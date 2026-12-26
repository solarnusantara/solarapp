import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { plant } from "../cad/plantFixture";
import { beside } from "../format";
import { capShare, harmonics, parseSpectrum, stepped } from "./harmonics";
import { currentLimitPct } from "./limits";
import { loadFlow, type LfNode } from "./loadflow";
import { requirements } from "./require";
import { gridZ, shortCircuits, trafoZ } from "./short";
import { dutyOf, icuText } from "./fault";
import { caseVerdict, faultVerdict, orderVerdict, study, studyOf, totalVerdicts, voltVerdict, type Study } from "./study";
import { suggestions, worst } from "./suggest";
import { atMost, basisOf, within, worstOf, VERDICT } from "./verdict";
import { day } from "./study";
import { diagram } from "./diagram";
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

describe("short circuit", () => {
  const z = trafoZ({ kva: 1000, ukPct: 6, volts: 400 });
  // K_T = 0,95·1,05 / (1 + 0,6·0,06) on the transformer's own per unit reactance.
  const kt = 0.9975 / 1.036;
  it("gives 26,24 kA behind 6 % and 1.000 kVA without load losses", () => {
    expect(Math.hypot(z.r, z.x)).toBeCloseTo(0.0096 * kt, 12);
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z }], 400);
    expect(r.get("t")!.ik3).toBeCloseTo((1.05 * 400) / (Math.sqrt(3) * 0.0096 * kt) / 1000, 6);
    expect(r.get("s")!.ik3).toBeNull();
  });
  it("adds 100 m of 16 mm² copper to the transformer", () => {
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z }, { id: "p", parent: "t", max: { r: 1.15 * 0.1, x: 0 } }], 400);
    expect(Math.hypot(r.get("p")!.z.r, r.get("p")!.z.x)).toBeCloseTo(Math.hypot(0.115, 0.0096 * kt), 9);
  });
  it("splits a transformer by its load losses, and takes the grid from its power or its current", () => {
    const c = trafoZ({ kva: 1000, ukPct: 6, pkKw: 10.5, volts: 400 }), r = 0.00168, x = Math.sqrt(0.0096 ** 2 - r ** 2);
    expect(c.plain).toEqual({ r: expect.closeTo(r, 12), x: expect.closeTo(x, 12) });
    expect(c.kt).toBeCloseTo(0.9975 / (1 + 0.6 * (x / 0.16)), 9);
    expect(gridZ(400, { ka: 10 })!.x).toBeCloseTo((1.05 * 400) / (Math.sqrt(3) * 10000), 12);
    expect(gridZ(400, { mva: 250 })!.x).toBeCloseTo((1.05 * 400 ** 2) / 250e6, 12);
  });
  it("adds the inverters to every bus and follows the fault loop for one phase", () => {
    const r = shortCircuits([{ id: "s", parent: null }, { id: "t", parent: "s", max: z, loop: z }, { id: "p", parent: "t", max: { r: 0.01, x: 0 }, loop: { r: 0.03, x: 0 } }], 400, 500);
    expect(r.get("t")!.ik3).toBeCloseTo(26.24 + 0.5, 1);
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
const full = { iscOne: "Ya, dipakai sebagai maksimum dan minimum", capKvar: 0, sourcePct: 101, sourceMinPct: 98, gridXr: 7, trafoTapPct: 0, invPf: 1, acdbIcwKa: 36, lvmdpIcwKa: 36, acdbIpkKa: 75, lvmdpIpkKa: 75, trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", trafoCableRuns: 4, trafoKva: 630, trafoUkPct: 4, trafoPkKw: 6.5, skMaxMva: 250, skOne: "Ya, dipakai sebagai maksimum dan minimum", lvmdpM: 40, lvmdpBusA: 1250, acdbBusA: 630, lvmdpIcuKa: 36, acdbIcuKa: 36, loadPeakKw: 300, loadNormalKw: 180, loadDayMinKw: 30, loadPf: 0.85, earthing: "TN-C-S", invFaultA: 180, harmSpectrum: "3=0,4;5=1,5;7=1,1;11=0,8;13=0,6;2-50=0", invThdPct: 2.2, harmSource: "Laporan uji", exportKw: 0 };
const of = (layout: any, site = {}) => { const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...full, ...site } } }, null); return study({ design: d })!; };

describe("the study of a design", () => {
  const s = of(flat(360));
  it("solves every case and keeps the power balance", () => {
    expect(s.cases.map((c) => c.id)).toEqual(["puncak", "siang", "sepi", "normal", "ekspor"]);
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
    expect(of("sepi").invKw).toBe(0);
    expect(-of("ekspor").exchangeKw).toBeLessThanOrEqual(0.01);
    expect(of("ekspor").invKw).toBeLessThan(of("siang").invKw);
  });
  it("lowers the fault current along the cables, and loads the transformer by its rating", () => {
    const sc = s.sc!;
    expect(sc.get("tr")!.ik3!).toBeGreaterThan(sc.get("acdb-0")!.ik3!);
    expect(sc.get("acdb-0")!.ik3!).toBeGreaterThan(sc.get("inv-0")!.ik3!);
    expect(sc.get("main")!.ik1!).toBeLessThan(sc.get("main")!.ik3!);
    const b = s.cases[0].flow!.buses.get("tr")!;
    expect(b.loadingPct).toBeCloseTo((b.amps / ((630 * 1000) / (Math.sqrt(3) * 400))) * 100, 6);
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
    const lv = of(flat(360), { trafoKva: undefined, trafoUkPct: undefined, skMaxMva: undefined, iscMaxKa: 10, iscKaAt: "Di tegangan rendah" });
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

const verdicts = (s: Study) => ({
  flow: [...s.cases.map((c) => caseVerdict(c, s.basis.flow)), ...s.cases.flatMap((c) => s.net.nodes.map((n) => voltVerdict(c.range?.get(n.id), s.basis.flow)))],
  fault: s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb").map((n) => faultVerdict(n, s.sc?.get(n.id), s.basis.fault)),
  harm: [...(s.harm?.orders.map((o) => orderVerdict(o, s.basis.harm)) ?? []), ...Object.values(totalVerdicts(s))],
});

describe("results that cannot lie", () => {
  it("never calls a missing, partial or assumed value a pass", () => {
    const ok = basisOf([]), open = basisOf([{ text: "x" }]);
    expect(atMost(null, 25, ok)).toBe("belum"); expect(atMost(10, undefined, ok)).toBe("belum"); expect(atMost(NaN, 25, ok)).toBe("belum");
    expect(atMost(10, 25, open)).toBe("belum"); expect(atMost(30, 25, open)).toBe("gagal"); expect(atMost(25, 25, ok)).toBe("lolos");
    expect(within(undefined, 90, 105, ok)).toBe("belum"); expect(within(105.1, 90, 105, open)).toBe("gagal"); expect(within(100, 90, 105, open)).toBe("belum");
    expect(worstOf([])).toBe("belum"); expect(worstOf(["lolos", "belum"])).toBe("belum"); expect(worstOf(["lolos", "belum", "gagal"])).toBe("gagal");
  });
  const whole = of(flat(360));
  it("passes everything when everything is given", () => {
    const v = verdicts(whole);
    expect([whole.basis.flow.gaps, whole.basis.fault.gaps, whole.basis.harm.gaps]).toEqual([[], [], []]);
    for (const list of Object.values(v)) expect([...new Set(list)]).toEqual(["lolos"]);
  });
  // Every input a result rests on: without it, not one result of that kind is left a pass.
  const rests: Record<string, Array<"flow" | "fault" | "harm">> = {
    skMaxMva: ["flow", "fault", "harm"], gridXr: ["flow", "fault", "harm"], trafoKva: ["flow", "fault", "harm"], trafoUkPct: ["flow", "fault", "harm"], trafoPkKw: ["flow", "fault", "harm"],
    trafoTapPct: ["flow", "fault", "harm"], trafoCableM: ["flow", "fault", "harm"], trafoCableMm2: ["flow", "fault", "harm"], trafoCableRuns: ["flow", "fault", "harm"],
    sourcePct: ["flow"], sourceMinPct: ["flow"], invPf: ["flow"], loadPf: ["flow", "harm"], loadPeakKw: ["flow", "harm"], loadNormalKw: ["flow"], loadDayMinKw: ["flow"],
    lvmdpM: ["flow", "fault", "harm"], lvmdpBusA: ["flow"], acdbBusA: ["flow"], invFaultA: ["fault"], harmSpectrum: ["harm"], harmSource: ["harm"],
    lvmdpIcuKa: ["fault"], acdbIcuKa: ["fault"], lvmdpIcwKa: ["fault"], acdbIcwKa: ["fault"], lvmdpIpkKa: ["fault"], acdbIpkKa: ["fault"],
  };
  it.each(Object.entries(rests))("leaves no pass without %s", (key, kinds) => {
    const s = of(flat(360), { [key]: undefined }), v = verdicts(s);
    // Anything still unknown: nothing can be signed.
    expect(of(flat(360), { [key]: undefined, engSign: { name: "A", no: "1", at: "2026-12-26", key: s.key } }).signed).toBeNull();
    // A rating belongs to one panel; everything else takes every result of its kind with it.
    const rating = /Icu|Icw|Ipk/.test(key);
    for (const kind of kinds) rating ? expect(v[kind].filter((x) => x === "lolos").length).toBe(v[kind].length - 1) : expect(v[kind]).not.toContain("lolos");
  });
  it("keeps a fault check open while the inverters' share is unknown", () => expect(of(flat(360), { invFaultA: undefined }).scComplete).toBe(false));
  it("drops the sign-off by itself when an input changes", () => {
    const s = of(flat(360)), sign = { name: "A", no: "1", at: "2026-12-26", key: s.key };
    expect(of(flat(360), { engSign: sign }).signed).toEqual(sign);
    for (const change of [{ loadPeakKw: 310 }, { trafoUkPct: 4.5 }, { harmSource: "lain" }, { invFaultA: 190 }, { invThdPct: 1 }, { sourceMinPct: 97 }, { acdbIpkKa: 80 }]) {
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
    expect(requirements(null, { docShort: "Laporan 1" }, 600, false)[0].state).toBe("ahli");
    expect(requirements(s, full, 600, false).find((r) => r.id === "flow")!.state).toBe("ahli");
  });
  it("offers only fixes it has proved by computing them", () => {
    const layout = flat(360), site = { ...full, trafoCableM: 60, trafoCableMm2: "NYY 120 mm² (Cu)", trafoCableRuns: 4, sourcePct: 104, exportKw: undefined };
    const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: site } } as any, null), input = { design: d }, base = study(input)!;
    expect(worst(base).vMax).toBeGreaterThan(105);
    const fixes = suggestions(input, base);
    expect(fixes.length).toBeGreaterThan(0);
    const bad = (s: Study) => new Set(s.findings.map((f) => `${f.node}:${f.check}`));
    for (const f of fixes) if (f.apply?.site) {
      const after = study({ design: d, site: { ...d.site, ...f.apply.site } })!;
      // Nothing that was fine breaks, over every case and check.
      expect([...bad(after)].filter((x) => !bad(base).has(x))).toEqual([]);
      // A limiter never removes the case without it from judgement, and says so.
      if (f.id === "export") expect(f.proof).toContain("Kalau pembatas gagal tetap");
      else expect(worst(after).vMax).toBeLessThanOrEqual(105);
    }
  });
});

describe("what an independent check asked for", () => {
  const lv = "Di tegangan rendah", mvl = "Di 20 kV";
  it("needs the level of the utility's fault current, and refuses one the transformer contradicts", () => {
    const none = of(flat(360), { iscMaxKa: 12.5 });
    expect(none.basis.fault.gaps.map((g) => g.key)).toEqual(["iscKaAt"]);
    const high = of(flat(360), { skMaxMva: undefined, iscOne: undefined, iscMaxKa: 10, iscKaAt: mvl });
    // The grid's 346 MVA plus what the plant feeds into a fault there.
    expect(high.mvMva).toBeCloseTo(Math.sqrt(3) * 20 * high.sc!.get("mv")!.ik3!, 6);
    expect(high.mvMva!).toBeGreaterThan(Math.sqrt(3) * 200);
    // Only a maximum: nothing says how weak the network can be.
    expect(high.basis.flow.gaps.map((g) => g.key)).toEqual(["skMinMva"]);
    const wrong = of(flat(360), { iscMaxKa: 30, iscKaAt: lv });
    expect(wrong.basis.fault.gaps.map((g) => g.text).join()).toContain("Bertentangan: arus PLN 30,0 kA");
    expect(of(flat(360), { skMaxMva: 600 }).findings.map((f) => f.check)).toContain("cap");
  });
  it("gives no smallest fault current without the grid strength", () => {
    expect(of(flat(360)).sc!.get("main")!.ik1).toBeGreaterThan(1);
    expect(of(flat(360), { skMaxMva: undefined }).sc!.get("main")!.ik1).toBeNull();
  });
  it("does not pass an incomplete spectrum, and judges the 3 % voltage of each order", () => {
    const some = of(flat(360), { harmSpectrum: "3=0,5", invThdPct: 6 });
    expect(verdicts(some).harm).not.toContain("lolos");
    expect(some.harmMissing[0].text).toContain("orde 2, 4-50");
    // A datasheet bound above the spectrum is no contradiction: the spectrum is scaled up to it.
    expect(of(flat(360), { invThdPct: 6 }).harmMissing).toEqual([]);
    expect(of(flat(360), { invThdPct: 0.5 }).harmMissing[0].text).toContain("di atas THDi");
    expect(orderVerdict({ h: 7, amps: 1, pct: 1, limitPct: 4, vPct: 3.1, over: true, resonant: false }, basisOf([]))).toBe("gagal");
  });
  it("shows the distortion against the load and against the plant, and judges the worse", () => {
    const s = of(flat(360));
    expect(s.tdd.rows).toHaveLength(2);
    expect(s.tdd.worstPct).toBe(Math.max(...s.tdd.rows.map((r) => r.pct!)));
  });
  it.each([["plain", 360, {}], ["capacitor in steps", 360, { capKvar: 100, capSteps: 4, sourcePct: 104 }], ["load above the plant", 360, { loadPeakKw: 900 }], ["load below it", 360, { loadPeakKw: 60, capKvar: 150, capSteps: 3 }], ["no load known", 360, { loadPeakKw: undefined }], ["two panels", 5000, { trafoLvM: 20, capKvar: 100, capSteps: 2 }]] as const)("prints the worst total as the largest of the rows under it, on screen and EL-010: %s", (_, n, site) => {
    const layout: any = { ...flat(n), settings: { ...flat(n).settings, siteData: { ...full, ...site } } }, design = deriveDesign(layout, null), s = study({ design })!;
    const shown = s.tdd.rows.flatMap((r) => (r.pct === null ? [] : [r.pct]));
    expect(s.tdd.worstPct).toBe(Math.max(...shown));
    expect(s.tdd.worstPct!).toBeCloseTo(Math.max(s.harm!.tddPct!, ...shown), 6);
    const sheet = drawingSet({ design, layout, project: null })!.sheets.find((q) => q.no === "EL-010")!;
    const texts = sheet.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])), at = texts.findIndex((x) => x.startsWith("TDD arus")), end = texts.findIndex((x) => x.startsWith("Distorsi tegangan total"));
    const printed = texts.slice(at + 1, end).filter((x) => /^\d+,\d+$/.test(x)).map((x) => Number(x.replace(",", ".")));
    // The first is the worst, then the limit, then one for each row.
    expect(printed).toHaveLength(2 + shown.length);
    expect(printed[0]).toBe(Math.max(...printed.slice(2)));
  });
  it("shows one more digit where rounding would hide a limit passed", () => {
    expect(beside(105.04, 1, 105)).toBe("105,04"); expect(beside(100.3, 0, 100)).toBe("100,3"); expect(beside(89.96, 1, 90, 105)).toBe("89,96");
    expect(beside(105, 1, 105)).toBe("105,0"); expect(beside(104.2, 1, 105)).toBe("104,2"); expect(beside(5.0004, 2, 5)).toBe("5,0004");
  });
  it("judges a capacitor bank off and on, at every step", () => {
    const off = of(flat(360)), on = of(flat(360), { capKvar: 120, capSteps: 3 }), at = (s: Study) => s.cases.find((c) => c.id === "siang")!.range!.get("main")!;
    expect(at(on).vMax).toBeGreaterThan(at(off).vMax);
    expect(at(on).vMin).toBeCloseTo(at(off).vMin, 6);
    expect(on.harm!.resonances.map((r) => r.kvar)).toEqual([40, 80, 120]);
    expect(on.tdd.by).toMatch(/kapasitor (mati|\d+ kvar)/);
    expect(verdicts(of(flat(360), { capKvar: 120 })).flow).not.toContain("lolos");
  });
  it("leaves one phase inverters to an expert", () => {
    const s = of(flat(8));
    expect(s.net.rows[0].threePhase).toBe(false);
    expect(s.cases.every((c) => c.flow === null)).toBe(true);
    expect(s.sc).toBeNull();
    expect(verdicts(s).harm).not.toContain("lolos");
  });
  it("gives the breakers the current of the study, or a labelled estimate", () => {
    const duty = (site: object) => dutyOf(deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: site } } as any, null), 0)!;
    const s = of(flat(360)), firm = duty(full);
    expect(firm.firm).toBe(true);
    expect(firm.ka).toBeCloseTo(s.sc!.get("acdb-0")!.ik3!, 9);
    expect(icuText(duty({ ...full, invFaultA: undefined }))).toContain("(perkiraan)");
    expect(duty({ trafoKva: 630, trafoUkPct: 4 }).firm).toBe(false);
  });
  // Solved apart from this program, from the standards, for four other networks; the numbers as they came.
  const N = (k: number) => `NYY ${k} mm² (Cu)`, spec = "3=0,5;5=1,8;7=1,2;11=0,9;13=0,7;17=0,4;19=0,3;23=0,3;25=0,2;2-50=0";
  const common = { sourcePct: 100, sourceMinPct: 100, trafoTapPct: 0, invPf: 1, trafoCableRuns: 1, harmSpectrum: spec, harmSource: "x" };
  const nets: Array<[string, any, object, Record<string, [number, number, number]>, number]> = [
    ["250 kVA", flat(172), { trafoKva: 250, trafoUkPct: 4, trafoPkKw: 3.25, skMaxMva: 200, gridXr: 5, trafoCableM: 10, trafoCableMm2: N(240), lvmdpM: 30, loadPeakKw: 120, loadNormalKw: 70, loadDayMinKw: 15, loadPf: 0.88, earthing: "TN-C-S", invFaultA: 90 }, { "tr": [9.384, 9.474, 8.397], "main": [9.033, 9.123, 7.585], "acdb-0": [7.456, 7.546, 3.790], "inv-0": [7.085, 7.175, 3.275] }, 5.7735],
    ["1.000 kVA", flat(586), { trafoKva: 1000, trafoUkPct: 5, trafoPkKw: 10.5, skMaxMva: 350, gridXr: 8, trafoCableM: 15, trafoCableMm2: N(240), trafoCableRuns: 4, lvmdpM: 60, loadPeakKw: 600, loadNormalKw: 380, loadDayMinKw: 60, loadPf: 0.85, earthing: "TN-S", invFaultA: 180 }, { "tr": [29.379, 29.739, 26.421], "main": [28.170, 28.530, 23.743], "acdb-0": [20.447, 20.807, 10.235], "inv-0": [15.879, 16.239, 6.281] }, 10.1036],
    ["two transformers", plant(2), { trafoKva: 1600, trafoCableMm2: N(240), trafoCableRuns: 10, trafoUkPct: 6, trafoPkKw: 14, skMaxMva: 400, gridXr: 7, trafoLvM: 20, loadPeakKw: 1500, loadNormalKw: 900, loadDayMinKw: 200, loadPf: 0.9, earthing: "TN-S", invFaultA: 250 }, { "tr-0": [38.990, 43.240, 35.010], "acdb-0": [37.885, 42.135, 32.656], "inv-13": [14.745, 18.995, 4.780] }, 11.5470],
    ["a weak grid", flat(360), { trafoKva: 315, trafoUkPct: 6, trafoPkKw: 4.5, skMaxMva: 15, gridXr: 1.5, trafoCableM: 80, trafoCableMm2: N(150), trafoCableRuns: 2, lvmdpM: 250, loadPeakKw: 180, loadNormalKw: 90, loadDayMinKw: 10, loadPf: 0.8, earthing: "TN-C-S", invFaultA: 180 }, { "tr": [5.972, 6.512, 5.891], "main": [5.340, 5.880, 4.215], "acdb-0": [4.040, 4.580, 2.047], "inv-2": [3.637, 4.177, 1.524] }, 0.4330],
  ];
  it.each(nets)("agrees within 0,5 %% with an independent solution of %s", (_, layout, site, buses, mvKa) => {
    const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...common, ...site } } }, null), s = study({ design: d })!;
    const near = (a: number, b: number) => expect(Math.abs(a / b - 1)).toBeLessThan(0.005);
    near(s.mvKa!, mvKa);
    for (const [id, [grid, ik3, ik1]] of Object.entries(buses)) { const x = s.sc!.get(id)!; near(x.grid!, grid); near(x.ik3!, ik3); near(x.ik1!, ik1); }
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
    const s = set({ invFaultA: undefined, harmSpectrum: undefined, loadPf: undefined, skMaxMva: undefined });
    for (const q of grid(s)) expect(text(q).split("|")).not.toContain(VERDICT.lolos);
    expect(text(grid(s).find((q) => q.no === "EL-010")!)).toContain(VERDICT.belum);
  });
});

describe("the 20 kV bus", () => {
  it("is given at its own voltage, with no one phase loop", () => {
    const s = of(flat(360)), mv = s.sc!.get("mv")!;
    expect(mv.grid).toBeCloseTo(s.mvKa!, 9);
    expect(mv.ik3!).toBeCloseTo(250 / (Math.sqrt(3) * 20), 1);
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

describe("inputs that contradict or are missing", () => {
  const lv = "Di tegangan rendah", mvl = "Di 20 kV", N = (k: number) => `NYY ${k} mm² (Cu)`;
  const design = (layout: any, site: object) => deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...full, ...site } } } as any, null);
  const none = (s: Study, kinds: Array<"flow" | "fault" | "harm">) => { const v = verdicts(s); for (const k of kinds) expect(v[k]).not.toContain("lolos"); };
  const all = ["flow", "fault", "harm"] as const;

  // Random pairs that cannot both be true, on random plants: none of them ever ends in a pass or a ready document.
  it("never passes a random contradiction", () => {
    let seed = 7;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a: number, b: number) => a + (b - a) * R();
    const whole = of(flat(360)), lvKa = whole.sc!.get("main")!.grid!, ib = whole.net.rows[0].ibA, thd = Math.hypot(0.4, 1.5, 1.1, 0.8, 0.6);
    const pairs: Array<[() => object, Array<"flow" | "fault" | "harm">]> = [
      [() => ({ iscMaxKa: lvKa * U(0.05, 0.8), iscKaAt: lv }), [...all]], [() => ({ iscMaxKa: lvKa * U(1.25, 4), iscKaAt: lv }), [...all]],
      [() => { const skMaxMva = U(20, 400); return { skMaxMva, iscMaxKa: (skMaxMva * (R() < 0.5 ? U(0.2, 0.85) : U(1.2, 3))) / (Math.sqrt(3) * 20), iscKaAt: mvl }; }, [...all]],
      [() => ({ iscMaxKa: U(1, 60) }), [...all]],
      [() => ({ loadPeakKw: 100, loadNormalKw: U(120, 900) }), ["flow", "harm"]], [() => ({ loadPeakKw: 100, loadDayMinKw: U(120, 900), loadNormalKw: 100 }), ["flow", "harm"]],
      [() => ({ sourcePct: U(90, 99), sourceMinPct: U(100, 105) }), ["flow"]], [() => ({ invFaultA: ib * U(0.01, 0.95) }), ["fault"]],
      [() => ({ invThdPct: thd * U(0.1, 0.8) }), ["harm"]],
      [() => ({ harmSpectrum: "5=1,5;7=1,1;2-50=0;5=1" }), ["harm"]], [() => ({ harmSpectrum: "2-50=0" }), ["harm"]], [() => ({ harmSpectrum: "5=1;7=1;11=0,5;13=0,5" }), ["harm"]],
    ];
    for (let i = 0; i < 120; i++) {
      const [make, kinds] = pairs[i % pairs.length], site = make(), s = of(flat([200, 360, 500][i % 3]), site);
      // A current below the calculated one only contradicts while it is below this plant's too.
      none(s, kinds);
      const reqs = requirements(s, full, 600, true);
      for (const k of kinds) expect(reqs.find((r) => r.id === (k === "fault" ? "short" : k))!.state).not.toBe("siap");
    }
  });
  it("uses one network for faults, flow and harmonics, with PLN's current as the check", () => {
    const base = of(flat(360)), said = of(flat(360), { iscMaxKa: 5, iscKaAt: lv, lvmdpIcuKa: 8, acdbIcuKa: 8 });
    expect(said.sc!.get("main")!.ik3).toBeCloseTo(base.sc!.get("main")!.ik3!, 9);
    expect(said.findings.map((f) => f.check)).toContain("icu");
    none(said, [...all]);
    const d60 = design(flat(360), { iscMaxKa: 60, iscKaAt: lv }), duty = dutyOf(d60, 0)!, high = study({ design: d60 })!.sc!;
    // PLN's figure is for the main panel; the ACDB sees it through its cable.
    expect(high.get("main")!.grid).toBeCloseTo(60, 9);
    expect([duty.firm, duty.ka]).toEqual([false, high.get("acdb-0")!.ik3]);
    expect(duty.ka).toBeGreaterThan(base.sc!.get("acdb-0")!.ik3!);
  });
  it("judges a transformer's loading from its kVA alone", () => {
    const s = of(flat(360), { trafoKva: 100, trafoUkPct: undefined, skMaxMva: undefined, iscMaxKa: 10, iscKaAt: lv });
    expect(s.findings.some((f) => f.check === "load" && f.node === "main")).toBe(true);
    expect(s.basis.flow.gaps.map((g) => g.key)).toContain("trafoUkPct");
    expect(verdicts(s).flow).not.toContain("lolos");
  });
  it("wants every order with a limit, and takes a declared zero", () => {
    expect([...parseSpectrum("5=1; 14-50=0; genap=0").zero]).toEqual(expect.arrayContaining([2, 14, 49, 50]));
    expect(parseSpectrum("5=6;5=1").bad).toEqual(["5=1"]);
    for (const harmSpectrum of ["5=1;7=1;11=0,5;13=0,5", "5=0;7=0;2-50=0"]) none(of(flat(360), { harmSpectrum }), ["harm"]);
    const only = of(flat(360), { harmSpectrum: undefined, invThdPct: 3 });
    expect(only.thdOnly).toEqual({ thdPct: 3 });
    expect(only.tdd.worstPct).toBeNull();
  });
  it("counts the plant at the 500 MVA check", () => {
    const s = of(flat(360), { skMaxMva: 499.9 });
    expect(s.mvMva!).toBeGreaterThan(500);
    expect(s.findings.find((f) => f.check === "cap")!.text).toContain("termasuk kontribusi PLTS");
  });
  it("keeps the capacitor in the hour view and never shows an unsettled hour as fine", () => {
    const d = design(flat(360), { capKvar: 300, capSteps: 1 }), s = study({ design: d })!;
    expect(day(s, d.site, [100], [0])![0].buses.get("main")!.vPct).toBeGreaterThan(day(s, { ...d.site, capKvar: undefined }, [100], [0])![0].buses.get("main")!.vPct);
    const far = design(flat(360), { trafoCableM: 2000, trafoCableRuns: 1, trafoCableMm2: N(4) }), w = study({ design: far })!, hour = day(w, far.site, [700], [0])![0];
    expect(hour.converged).toBe(false);
    for (const n of diagram(w, { flow: hour }).nodes) if (n.value) expect([n.value, n.verdict]).toEqual(["tidak konvergen", "gagal"]);
  });
  it("asks another source for its fault current and whole spectrum, and counts it in the export limit", () => {
    const d = design(flat(360), {}), source = { id: "b", label: "Baterai", bus: "main", pKw: 400 };
    const s = study({ design: d, extra: [source] })!;
    none(s, ["fault", "harm"]);
    expect(s.findings.map((f) => f.check)).toContain("export");
    expect(caseVerdict(s.cases.find((c) => c.id === "ekspor")!, s.basis.flow)).toBe("gagal");
    expect(() => study({ design: d, extra: [{ ...source, bus: "lvmdp" }] })).toThrow("tidak ada di jaringan");
    const spectrum = Object.fromEntries(Array.from({ length: 49 }, (_, i) => [i + 2, i === 3 ? 1 : 0]));
    const given = study({ design: design(flat(360), { harmSpectrum: undefined }), extra: [{ ...source, pKw: 0, faultA: 100, harmonicsA: spectrum }] })!;
    none(given, ["harm"]);
  });
  it("is never ready with something past a limit, and an attached study lapses with the design", () => {
    const bad = of(flat(360), { acdbIcuKa: 6 }), sign = { name: "A", no: "1", at: "2026-12-26", key: bad.key };
    const signed = of(flat(360), { acdbIcuKa: 6, engSign: sign });
    expect(requirements(signed, { ...full, engSign: sign }, 209, true)[0].state).toBe("batas");
    const s = of(flat(360)), at = (key: string) => requirements(s, { ...full, docShort: "Laporan 1", docFor: { docShort: key } }, 209, true)[0];
    expect(at(s.key).state).toBe("siap");
    expect([at("lama").state, at("lama").stale]).toEqual(["ahli", "docShort"]);
    // Nor over data that contradicts itself.
    const torn = of(flat(360), { iscMaxKa: 5, iscKaAt: lv });
    expect(requirements(torn, { ...full, docShort: "Laporan 1", docFor: { docShort: torn.key } }, 209, true)[0].state).toBe("data");
  });
  it("says when a fix makes something already past a limit worse, and lists what a bigger transformer drags along", () => {
    const d = design(flat(360), { trafoKva: 315, loadPeakKw: 300, lvmdpIcuKa: 15, lvmdpIcwKa: 15 }), trafo = suggestions({ design: d }, study({ design: d })!).find((f) => f.id === "trafo")!;
    expect(trafo.proof).toContain("Icu");
  });
});

// Figures of an independent check: each of these once ended in "Lolos".
// The same, with a customer's meter file beside the typed load.
const metered = (site: object, load: any) => study({ design: deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, ...site } } } as any, null), load })!;

describe("two sources of one quantity", () => {
  const lv = "Di tegangan rendah", mv = "Di 20 kV";
  const fault = (s: Study) => s.net.nodes.filter((n) => n.kind === "main").map((n) => faultVerdict(n, s.sc?.get(n.id), s.basis.fault))[0];
  it("fails Icu 23 kA when PLN says 24,9 kA on the low voltage side", () => {
    const s = of(flat(360), { iscMaxKa: 24.9, iscKaAt: lv, lvmdpIcuKa: 23, lvmdpIcwKa: 23, lvmdpIpkKa: 47 });
    expect(fault(s)).toBe("gagal");
    expect(s.sc!.get("main")!.grid).toBeCloseTo(24.9, 9);
    expect(dutyOf(deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, iscMaxKa: 24.9, iscKaAt: lv, lvmdpM: 1 } } } as any, null))!.ka).toBeGreaterThan(24.9);
  });
  it("takes the stronger of 100 MVA and 3,2 kA at 20 kV for Icu: 21,02 kA against 20,9", () => {
    const s = of(flat(360), { skMaxMva: 100, iscMaxKa: 3.2, iscKaAt: mv, lvmdpIcuKa: 20.9, lvmdpIcwKa: 20.9 });
    expect(s.sc!.get("main")!.ik3).toBeCloseTo(21.02, 2);
    expect(fault(s)).toBe("gagal");
    expect(s.from.get("main")).toContain("arus di 20 kV");
  });
  it("takes the weaker of 22 MVA and 0,58 kA at 20 kV for the voltage: 105,001 %", () => {
    const s = of(flat(360), { skMaxMva: 22, gridXr: 1, iscMaxKa: 0.58, iscKaAt: mv, sourcePct: 103.21, sourceMinPct: 98, exportKw: undefined, loadDayMinKw: 0 });
    const top = Math.max(...s.cases.flatMap((c) => [...c.range!.values()].map((r) => r.vMax)));
    expect(top).toBeGreaterThan(105);
    expect(verdicts(s).flow).toContain("gagal");
  });
  it("compares PLN's low voltage current at the main panel, not behind the ACDB cable", () => {
    const s = of(flat(360), { iscMaxKa: 15.8, iscKaAt: lv });
    expect(s.basis.fault.gaps.map((g) => g.key)).toContain("iscMaxKa");
    expect(verdicts(s).fault).not.toContain("lolos");
  });
  // The property behind all of them: a second source can only make a verdict harder.
  it("never judges two sources better than either alone", () => {
    let seed = 11;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a: number, b: number) => a + (b - a) * R();
    const rank = { gagal: 0, belum: 1, lolos: 2 } as const, meter = (peakKw: number, dayKw: number, dayMinKw: number) => ({ id: "l", name: "m", stepMin: 60, utcOffsetH: 7, kwh: 1, peakKw, measured: 8760, dayKw, dayMinKw });
    const base = of(flat(360)), lvKa = base.sc!.get("main")!.grid!;
    // Verdicts by name: a supply known only by PLN's current has no transformer node of its own.
    const named = (s: Study) => new Map([
      ...s.cases.map((c) => [`case ${c.id}`, caseVerdict(c, s.basis.flow)] as const),
      ...s.cases.flatMap((c) => s.net.nodes.map((n) => [`${c.id} ${n.id}`, voltVerdict(c.range?.get(n.id), s.basis.flow)] as const)),
      ...s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb").map((n) => [`fault ${n.id}`, faultVerdict(n, s.sc?.get(n.id), s.basis.fault)] as const),
      ...(s.harm?.orders.map((o) => [`order ${o.h}`, orderVerdict(o, s.basis.harm)] as const) ?? []),
      ...Object.entries(totalVerdicts(s)),
    ]);
    // One source nobody called a maximum or minimum is a gap by itself; two of them may then pass, never past a fail.
    const worse = (both: Study, one: Study, lone = false) => {
      const b = named(one);
      for (const [name, v] of named(both)) if (b.has(name)) expect(`${name} ${rank[v] <= rank[b.get(name)!] || (lone && b.get(name) === "belum")}`).toBe(`${name} true`);
    };
    for (let i = 0; i < 60; i++) {
      const limits = { lvmdpIcuKa: U(19, 27), lvmdpIcwKa: U(19, 27), sourcePct: U(100, 105), sourceMinPct: U(92, 99), trafoKva: [400, 630, 1000][i % 3] };
      if (i % 3 === 0) {
        const sk = U(40, 400), ka = (sk * U(0.91, 1.1)) / (Math.sqrt(3) * 20), x = { ...limits, skMaxMva: sk }, y = { ...limits, skMaxMva: undefined, iscMaxKa: ka, iscKaAt: mv };
        const both = of(flat(360), { ...x, iscMaxKa: ka, iscKaAt: mv });
        worse(both, of(flat(360), x)); worse(both, of(flat(360), y), true);
      } else if (i % 3 === 1) {
        // The panel figure and the transformer calculation.
        const said = { iscMaxKa: lvKa * U(0.92, 1.09), iscKaAt: lv }, both = of(flat(360), { ...limits, ...said });
        worse(both, of(flat(360), limits)); worse(both, of(flat(360), { ...limits, ...said, trafoKva: undefined, trafoUkPct: undefined, trafoPkKw: undefined }), true);
      } else {
        const typed = { loadPeakKw: U(200, 600), loadNormalKw: U(100, 190), loadDayMinKw: U(20, 90) }, load = meter(typed.loadPeakKw * U(0.91, 1.09), typed.loadNormalKw * U(0.91, 1.09), typed.loadDayMinKw * U(0.91, 1.09));
        const both = metered({ ...limits, ...typed }, load);
        worse(both, of(flat(360), { ...limits, ...typed })); worse(both, metered({ ...limits, loadPeakKw: undefined, loadNormalKw: undefined, loadDayMinKw: undefined }, load));
      }
    }
  });
});

describe("inputs that once passed", () => {
  const meter = (peakKw: number, measured = 8760) => ({ id: "l", name: "m", stepMin: 60, utcOffsetH: 7, kwh: 1, peakKw, measured, dayKw: 300, dayMinKw: 20 });
  const typed = { loadPeakKw: 100, loadNormalKw: 100, loadDayMinKw: 60 }, none = { loadPeakKw: undefined, loadNormalKw: undefined, loadDayMinKw: undefined };
  it("asks for the panel ratings before anything can be signed", () => {
    const x = { lvmdpIcuKa: undefined, acdbIcuKa: undefined }, key = of(flat(360), x).key, s = of(flat(360), { ...x, engSign: { name: "A", no: "1", at: "2026-12-26", key } });
    expect(s.signed).toBeNull();
    expect(s.open.length).toBeGreaterThan(0);
    expect(requirements(s, full, 600, true).find((r) => r.id === "short")!.state).toBe("data");
  });
  it.each([65, 20, 0.65])("refuses %f kW of load losses on 630 kVA", (trafoPkKw) => {
    const s = of(flat(360), { trafoPkKw });
    expect(s.basis.fault.gaps.map((g) => g.key)).toContain("trafoPkKw");
    expect(verdicts(s).fault).not.toContain("lolos");
  });
  it.each([{ gridXr: 0 }, { loadPf: 85 }, { invPf: 95 }, { invFaultA: 0 }, { skMaxMva: -1 }, { trafoKva: "630" }])("refuses the stored %o", (change) => {
    const s = of(flat(360), change);
    expect(s.open.map((g) => g.key)).toContain(Object.keys(change)[0]);
    expect(verdicts(s).flow.concat(verdicts(s).harm)).not.toContain("lolos");
  });
  it("sets a typed load against the meter file, and needs four weeks of it", () => {
    for (const peak of [600, 700]) expect(metered(typed, meter(peak)).basis.flow.gaps.map((g) => g.key)).toContain("loadPeakKw");
    expect(metered(none, meter(300, 24)).basis.flow.gaps.map((g) => g.text).join()).toContain("672 jam");
    // A daytime load above the peak is the peak.
    expect(of(flat(360), { loadPeakKw: 455, loadNormalKw: 500 }).loads.peakKw).toMatchObject({ low: 455, high: 500 });
  });
  it("wants THDi, judges the larger of the two totals, and catches fractions", () => {
    expect(of(flat(360), { invThdPct: undefined }).basis.harm.gaps.map((g) => g.key)).toContain("invThdPct");
    const s = of(flat(360), { harmSpectrum: "5=3,5;7=3,2;11=1;2-50=0", invThdPct: 5.3 });
    expect(s.tdd.worstPct).toBeCloseTo(5.3, 6);
    expect(totalVerdicts(s).tdd).toBe("gagal");
    for (const harmSpectrum of ["3=0,004;5=0,015;7=0,011;2-50=0", "5=0,1;2-50=0"]) expect(of(flat(360), { harmSpectrum, invThdPct: undefined }).basis.harm.gaps.length).toBeGreaterThan(0);
    expect(of(flat(360), { harmSpectrum: "3=0,004;5=0,015;7=0,011;2-50=0", invThdPct: 0.019 }).basis.harm.gaps.map((g) => g.text).join()).toContain("pecahan");
  });
  it("warns about a resonance at an order declared zero, anywhere within 10 % of the capacitor", () => {
    const s = of(flat(360), { capKvar: 600, capSteps: 1, harmSpectrum: "11=2,2;2-50=0" });
    expect(s.warnings.join()).toContain("Harmonisa dari beban pabrik tidak dihitung");
    expect(s.notCovered.join()).toContain("satu spektrum");
  });
  it("counts a problem per case when it judges a fix", () => {
    const site = { sourcePct: 104, sourceMinPct: 90, loadDayMinKw: 0, trafoCableM: 120, lvmdpM: 150, trafoCableRuns: 2 };
    const d = deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, ...site } } } as any, null), before = study({ design: d })!;
    for (const f of suggestions({ design: d }, before).filter((q) => q.apply && !/Tapi/.test(q.proof))) {
      const layout: any = { ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, ...site, ...f.apply!.site } } };
      if (f.apply!.electrical) layout.electricalConfig = { ...d.config, ...f.apply!.electrical, manualModulesPerString: null };
      const after = study({ design: deriveDesign(layout, null) })!;
      for (const c of after.cases) if (caseVerdict(before.cases.find((x) => x.id === c.id)!, before.basis.flow) === "lolos") expect(caseVerdict(c, after.basis.flow)).not.toBe("gagal");
    }
  });
});

describe("measured data only makes it harsher", () => {
  const meter = (peakKw: number, dayKw: number, dayMinKw: number, measured: number) => ({ id: "l", name: "m", stepMin: 60, utcOffsetH: 7, kwh: 1, peakKw, measured, dayKw, dayMinKw });
  const rank = { gagal: 0, belum: 1, lolos: 2 } as const;
  const run = (site: object, load?: ReturnType<typeof meter>) => study({ design: deriveDesign({ ...flat(360), settings: { ...flat(360).settings, siteData: { ...full, ...site } } } as any, null), load })!;
  const listed = (s: Study) => [...s.cases.map((c) => caseVerdict(c, s.basis.flow)), ...s.cases.flatMap((c) => s.net.nodes.map((n) => voltVerdict(c.range?.get(n.id), s.basis.flow))), ...s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb").map((n) => faultVerdict(n, s.sc?.get(n.id), s.basis.fault)), ...Object.values(totalVerdicts(s))];
  const never = (site: object, load: ReturnType<typeof meter>) => { const a = run(site, load), b = listed(run(site)); listed(a).forEach((v, i) => { if (b[i] !== undefined) expect(rank[v]).toBeLessThanOrEqual(rank[b[i]]); }); };
  it("never turns a non-pass into a pass when a measurement is added", () => {
    let seed = 5;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, U = (a: number, b: number) => a + (b - a) * R();
    for (let i = 0; i < 50; i++) {
      // Typed loads that are sometimes impossible by themselves, and a file of any length that says something else.
      const site = { loadPeakKw: U(100, 700), loadNormalKw: U(20, 700), loadDayMinKw: U(0, 200), sourcePct: U(101, 105), lvmdpM: U(20, 150), trafoKva: [400, 630, 1000][i % 3], trafoPkKw: [4.6, 6.5, 10.5][i % 3], ...(i % 5 === 0 ? { loadDayMinKw: undefined } : {}) };
      never(site, meter(U(50, 900), U(20, 600), U(0, 200), Math.round(U(168, 671))));
      if (i % 5) never(site, meter(U(50, 900), U(20, 600), U(0, 200), 8760));
    }
  });
  it("lets a short file disprove the typed load", () => {
    const s = run({}, meter(700, 180, 30, 671));
    expect(listed(s)).toContain("gagal");
    expect(s.loads.peakKw).toMatchObject({ low: 300, high: 700 });
    expect(run({ loadDayMinKw: 100 }, meter(300, 180, 0, 671)).loads.dayMinKw).toMatchObject({ low: 0, high: 100 });
  });
  it("allows small loads a small absolute difference", () => {
    for (const [typed, read] of [[3, 2], [0, 0.4]]) expect(run({ loadDayMinKw: typed }, meter(300, 180, read, 8760)).basis.flow.gaps).toEqual([]);
  });
});

describe("a supply known only from PLN's low voltage current", () => {
  const only = { trafoKva: undefined, trafoUkPct: undefined, trafoPkKw: undefined, trafoTapPct: undefined, trafoCableM: undefined, trafoCableMm2: undefined, trafoCableRuns: undefined, skMaxMva: undefined, iscMaxKa: 8, iscKaAt: "Di tegangan rendah", iscPoint: "LVMDP", sourcePct: 103.5, loadDayMinKw: 0, exportKw: undefined, lvmdpM: 20 };
  const top = (s: Study) => Math.max(...s.cases.flatMap((c) => [...c.range!.values()].map((r) => r.vMax)));
  it("does not borrow the 20 kV ratio: both a low and a high one are judged", () => {
    const s = of(flat(360), { ...only, gridXr: 7 });
    expect(top(s)).toBeGreaterThan(105);
    expect(verdicts(s).flow).toContain("gagal");
    expect(s.assumed.join()).toContain("dihitung dengan 1 dan 10");
    expect(top(of(flat(360), { ...only, lvXr: 2 }))).toBeGreaterThan(105);
  });
  it("does not take a minimum for the breaking duty", () => {
    expect(of(flat(360), { ...only, iscMaxKa: undefined, iscOne: undefined, iscMinKa: 8 }).basis.fault.gaps.map((g) => g.key)).toContain("iscMaxKa");
  });
  it("takes a current read at the terminals where the cable to the panel is long", () => {
    const base = of(flat(360), { trafoCableM: 80, trafoCableRuns: 2 }), at = +base.sc!.get("tr")!.grid!.toFixed(1);
    const said = (iscPoint?: string) => of(flat(360), { trafoCableM: 80, trafoCableRuns: 2, iscMaxKa: at, iscKaAt: "Di tegangan rendah", iscPoint }).open;
    expect(said("Terminal trafo")).toEqual([]);
    // It fits only one of the two places, so the place is asked.
    expect(said().map((g) => g.key)).toEqual(["iscPoint"]);
  });
});

describe("figures that are unusual and real", () => {
  it.each([[25, 4, 0.425], [25, 4, 0.8], [50, 4, 1.35], [100, 4, 2.7], [630, 4, 6.5], [1000, 5, 10.5], [3150, 6, 23], [30000, 12.5, 130], [60000, 12.5, 220]])("takes %i kVA at uk %f with %f kW", (trafoKva, trafoUkPct, trafoPkKw) => {
    expect(of(flat(360), { trafoKva, trafoUkPct, trafoPkKw }).open.filter((g) => g.key === "trafoPkKw")).toEqual([]);
  });
  it("questions 12 kW on 630 kVA", () => expect(of(flat(360), { trafoPkKw: 12 }).open.map((g) => g.key)).toContain("trafoPkKw"));
  it("takes a spectrum of 0,27 % once its unit is confirmed", () => {
    const site = { harmSpectrum: "5=0,2;7=0,15;11=0,1;2-50=0", invThdPct: 0.27 };
    expect(of(flat(360), site).basis.harm.gaps.map((g) => g.key)).toContain("harmUnit");
    expect(of(flat(360), { ...site, harmUnit: "Ya, memang persen" }).basis.harm.gaps).toEqual([]);
  });
});

describe("a capacitor anywhere in its band", () => {
  it("finds the worst point on a resistive network, which is not where it is tuned", () => {
    const o = { spectrum: new Map([[5, 1]]), ratedA: [500], ilA: 500, volts: 400, z: { r: 0.004, x: 0.008 } }, kvar = (400 ** 2 / (25 * 0.008)) / 1000;
    const worst = stepped([o], [kvar]).orders[0].amps;
    for (let f = 0.9; f <= 1.1; f += 0.001) expect(worst).toBeGreaterThanOrEqual(harmonics({ ...o, capKvar: kvar * f }).orders[0].amps - 1e-9);
  });
});
