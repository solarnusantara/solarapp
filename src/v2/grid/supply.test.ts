// How strong the utility says the network is, and what may be concluded when part of that is not said.
import { describe, expect, it } from "vitest";
import { plant as halls } from "../cad/plantFixture";
import { deriveDesign } from "../design";
import { harmonics } from "./harmonics";
import { zTo } from "./network";
import { gridZ } from "./short";
import { ONE, lapse, migrateSite, type SiteData } from "../siteData";
import { resolve } from "./inputs";
import { caseVerdict, faultVerdict, orderVerdict, study, totalVerdicts, voltVerdict, day } from "./study";

const layout = { settings: { areaWidth: 120000, areaHeight: 90000 }, segments: [{ id: "a", name: "a", tilt: 10, azimuth: 0, moduleWatts: 580, moduleWidth: 1134, moduleHeight: 2278, visible: true, panels: Array.from({ length: 360 }, (_, i) => ({ id: i + 1, x: (i % 40) * 1154, y: Math.floor(i / 40) * 2300, w: 1134, h: 2278 })) }] };
const plant = { capKvar: 0, sourcePct: 101, sourceMinPct: 98, gridXr: 7, trafoTapPct: 0, invPf: 1, acdbIcwKa: 36, lvmdpIcwKa: 36, acdbIpkKa: 75, lvmdpIpkKa: 75, acdbIcuKa: 36, lvmdpIcuKa: 36, lvmdpM: 40, lvmdpBusA: 1250, acdbBusA: 630, loadPeakKw: 300, loadNormalKw: 180, loadDayMinKw: 30, loadPf: 0.85, earthing: "TN-C-S", invFaultA: 180, harmSpectrum: "3=0,4;5=1,5;7=1,1;11=0,8;13=0,6;2-50=0", invThdPct: 2.2, harmSource: "Laporan uji", exportKw: 0 } satisfies SiteData;
const trafo = { trafoKva: 630, trafoUkPct: 4, trafoPkKw: 6.5 }, cable = { trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", trafoCableRuns: 4 };
const MV = "Di 20 kV", LV = "Di tegangan rendah";

const designs = new Map<string, ReturnType<typeof judge>>();
function judge(site: SiteData) {
  const s = study({ design: deriveDesign({ ...layout, settings: { ...layout.settings, siteData: site } } as any, null) })!;
  const panels = s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb");
  return {
    passes: new Set([
      ...s.cases.flatMap((c) => [[`case ${c.id}`, caseVerdict(c, s.basis.flow)] as const, ...panels.map((n) => [`${c.id} ${n.id}`, voltVerdict(c.range?.get(n.id), s.basis.flow)] as const)]),
      ...panels.map((n) => [`fault ${n.id}`, faultVerdict(n, s.sc?.get(n.id), s.basis.fault)] as const),
      ...(s.harm?.orders.map((o) => [`order ${o.h}`, orderVerdict(o, s.basis.harm)] as const) ?? []),
      ...Object.entries(totalVerdicts(s)),
    ].filter(([, v]) => v === "lolos").map(([name]) => name)),
    open: s.open.length,
  };
}
const of = (site: SiteData) => { const key = JSON.stringify(site); let v = designs.get(key); if (!v) designs.set(key, (v = judge(site))); return v; };
/** What passes with a question left open must pass under every answer to it. */
function never(site: SiteData, key: keyof SiteData, answers: Array<Partial<SiteData>>) {
  const empty = of(site);
  for (const answer of answers) {
    const said = of({ ...site, ...answer });
    expect([key, answer, site, [...empty.passes].filter((n) => !said.passes.has(n))]).toEqual([key, answer, site, []]);
    if (!empty.open) expect([key, answer, site, said.open]).toEqual([key, answer, site, 0]);
  }
}

describe("leaving a question open is never milder than answering it", () => {
  // Every combination of what is filled; a figure at 20 kV equals the 250 MVA, one at low voltage fits the transformer.
  const combos: SiteData[] = [];
  const figures = (value: number) => [[undefined, undefined], [value, undefined], [undefined, value], [value, value]];
  for (const own of [true, false]) for (const [skMaxMva, skMinMva] of figures(250)) for (const skOne of [undefined, ONE]) for (const iscKaAt of [undefined, MV, LV]) {
    if (skOne && (skMaxMva === undefined) === (skMinMva === undefined)) continue;
    for (const [iscMaxKa, iscMinKa] of iscKaAt ? figures(iscKaAt === MV ? 7.2 : 20) : [[undefined, undefined]]) for (const iscOne of [undefined, ONE]) {
      if (iscOne && (iscMaxKa === undefined) === (iscMinKa === undefined)) continue;
      for (const iscPoint of iscKaAt === LV ? [undefined, "LVMDP", "Terminal trafo"] : [undefined])
        for (const run of iscKaAt === LV || own ? [cable, {}, { ...cable, trafoCableRuns: undefined }] : [{}])
          combos.push({ ...plant, ...(own ? trafo : {}), ...run, skMaxMva, skMinMva, skOne, iscKaAt, iscMaxKa, iscMinKa, iscOne, iscPoint });
    }
  }
  // A thinned set of them: the whole set takes minutes.
  const some = combos.filter((_, i) => i % 3 === 0);

  it("that PLN gave only one figure", () => {
    // Unsaid, one figure answers only one of the two uses, so nothing that passes may rest on it silently.
    for (const site of some) {
      if (!site.skOne && (site.skMaxMva === undefined) !== (site.skMinMva === undefined)) never(site, "skOne", [{ skOne: ONE }]);
    }
  }, 90000);
  it("the other figure of a pair, where the one given does not stand for both", () => {
    for (const site of some) {
      // A second figure PLN could rightly give: at or above a minimum, at or below a maximum.
      if (site.skMaxMva === undefined && !site.skOne) never(site, "skMaxMva", [{ skMaxMva: 250 }, ...(site.iscKaAt === MV && (site.iscMaxKa || site.iscOne) ? [] : [{ skMaxMva: 600 }])]);
      if (site.skMinMva === undefined && !site.skOne) never(site, "skMinMva", [{ skMinMva: 250 }, ...(site.iscKaAt === MV && (site.iscMinKa || site.iscOne) ? [] : [{ skMinMva: 100 }])]);
    }
  }, 90000);
  it("on which side and where it was read", () => {
    for (const site of some) {
      if (site.iscKaAt === LV && !site.iscPoint) never(site, "iscPoint", [{ iscPoint: "LVMDP" }, { iscPoint: "Terminal trafo" }]);
      if (!site.iscKaAt) never(site, "iscKaAt", [{ iscKaAt: MV }, { iscKaAt: LV }]);
    }
  }, 90000);
  it("the cable from the transformer", () => {
    for (const site of some) {
      if (!site.trafoCableMm2) never(site, "trafoCableMm2", [cable, { ...cable, trafoCableM: 90, trafoCableRuns: 1 }]);
      else if (!site.trafoCableRuns) never(site, "trafoCableRuns", [{ trafoCableRuns: 4 }, { trafoCableRuns: 1 }]);
    }
  }, 90000);
  it("the capacitor, the X/R figures and the rest of what is typed", () => {
    const site: SiteData = { ...plant, ...trafo, ...cable, skMaxMva: 250, skMinMva: 250 };
    for (const key of Object.keys(site) as Array<keyof SiteData>) {
      if (key === "exportKw") continue; // Empty means no export limit, which is the hardest reading.
      never({ ...site, [key]: undefined }, key, [{ [key]: site[key] }, ...(key === "capKvar" ? [{ capKvar: 150, capSteps: 2 }] : [])]);
    }
    never(site, "meter", [{ meter: "Tegangan menengah" }]);
  }, 90000);

  // PLN's low voltage current alone, with a capacitor tuned to resonate near the eleventh between the two ratios.
  it("X/R beside PLN's low voltage current, also where a resonance lies between 1 and 10", () => {
    let within = 0;
    for (const [iscKa, capKvar, eleventh] of [[15.3, 102], [15.3, 105], [15.3, 98], [22, 150], [10, 70], [30, 200], [8, 137, 1], [9.1, 151, 1], [10.2, 172, 1]]) {
      const site: SiteData = { ...plant, iscMaxKa: iscKa, iscOne: ONE, iscKaAt: LV, iscPoint: "LVMDP", capKvar, capSteps: 1, harmSpectrum: eleventh ? "3=0,2;5=0,4;7=0,4;11=2,4;13=0,2;2-50=0" : "3=0,3;5=1,2;7=0,9;11=1,17;13=0,4;2-50=0", invThdPct: eleventh ? 2.6 : 1.8, lvmdpBusA: 3000 };
      never(site, "lvXr", [1, 1.3, 1.6, 2, 2.5, 3, 4, 5, 7, 10].map((lvXr) => ({ lvXr })));
      // The case is a real one: some ratio inside fails where both ends pass.
      const fails = (lvXr: number) => totalVerdicts(study({ design: deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...site, lvXr } } } as any, null) })!).tdd === "gagal";
      if (!fails(1) && !fails(10) && [1.3, 1.6, 2, 2.5, 3, 4, 5, 7].some(fails)) within++;
    }
    expect(within).toBeGreaterThan(0);
  }, 90000);

  it("in the hour view, the same X/R between the ends as in the load cases", () => {
    const d = deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...plant, iscMaxKa: 8, iscOne: ONE, iscKaAt: LV, iscPoint: "LVMDP", loadPf: 0.4 } } } as any, null), s = study({ design: d })!;
    const load = Array(24).fill(300), hours = day(s, s.site, load, Array(24).fill(0))!, seen = hours[12].range.get("main")!.vMin;
    for (const lvXr of [1.5, 2, 2.3, 3, 5]) {
      const one = study({ design: deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...s.site, lvXr } } } as any, null) })!;
      expect(seen).toBeLessThanOrEqual(day(one, one.site, load, Array(24).fill(0))![12].range.get("main")!.vMin + 0.02);
    }
  });
});

describe("what each use of the grid strength needs", () => {
  const gaps = (site: SiteData) => { const s = resolve(site).supply; return [s.duty?.key ?? "", s.least?.key ?? ""]; };
  it.each([
    [{ iscMinKa: 1.5, iscKaAt: MV }, ["skMaxMva", ""]],
    [{ iscMaxKa: 14, iscKaAt: MV }, ["", "skMinMva"]],
    [{ iscMaxKa: 14, iscKaAt: MV, iscOne: ONE }, ["", ""]],
    [{ iscMaxKa: 14, iscMinKa: 9, iscKaAt: MV }, ["", ""]],
    [{ skMaxMva: 250 }, ["", "skMinMva"]],
    [{ skMaxMva: 250, skOne: ONE }, ["", ""]],
    [{ iscMaxKa: 10, iscKaAt: LV }, ["", "iscMinKa"]],
    [{ iscKa: 10, iscKaAt: LV }, ["iscKa", "iscKa"]],
    [{ gridSkMva: 250 }, ["gridSkMva", "gridSkMva"]],
  ])("%o", (site, expected) => expect(gaps(site)).toEqual(expected));

  const signed = (site: SiteData) => study({ design: deriveDesign({ ...layout, settings: { ...layout.settings, siteData: site } } as any, null) })!;
  it("lets a plant whose only source is PLN's current pass, with both figures or a single one", () => {
    for (const two of [{ iscMaxKa: 20, iscMinKa: 18 }, { iscMaxKa: 20, iscOne: ONE }]) {
      const s = signed({ ...plant, ...cable, iscKaAt: LV, iscPoint: "LVMDP", ...two });
      expect([s.basis.flow.gaps, s.basis.fault.gaps, s.basis.harm.gaps]).toEqual([[], [], []]);
      expect(s.assumed.some((a) => a.startsWith("PLN hanya memberi satu angka"))).toBe("iscOne" in two);
    }
  });
  it("takes a minimum well below the maximum as no contradiction, and one above it as one", () => {
    expect(signed({ ...plant, ...trafo, ...cable, skMaxMva: 500, skMinMva: 150 }).open).toEqual([]);
    expect(signed({ ...plant, ...trafo, ...cable, skMaxMva: 150, skMinMva: 500 }).open.map((g) => g.text).join()).toContain("Bertentangan");
  });
  it("moves a stored current to the figure PLN called it, and leaves an uncalled one to be asked", () => {
    expect(migrateSite({ iscKa: 10, iscKind: "Minimum" })).toEqual({ iscMinKa: 10 });
    expect(migrateSite({ iscKa: 10, iscKind: "Maksimum", iscMaxKa: 12 })).toEqual({ iscMaxKa: 12 });
    expect(migrateSite({ iscKa: 10 })).toEqual({ iscKa: 10 });
  });
});

describe("a small spectrum", () => {
  const unit = (site: Partial<SiteData>) => resolve({ ...plant, ...site }).spectrumGaps.some((g) => g.key === "harmUnit");
  it("is questioned as fractions, also with a THDi of 0,35", () => {
    expect(unit({ harmSpectrum: "5=0,2;7=0,15;2-50=0", invThdPct: 0.35 })).toBe(true);
    expect(unit({ harmSpectrum: "5=0,2;7=0,15;2-50=0", invThdPct: 0.35, harmUnit: "Ya, memang persen" })).toBe(false);
  });
  it("loses its confirmation when the spectrum or its total changes", () => {
    const was = { harmSpectrum: "5=0,2", invThdPct: 0.35, harmUnit: "Ya, memang persen" };
    expect(lapse(was, { ...was })).toHaveProperty("harmUnit");
    expect(lapse(was, { ...was, harmSpectrum: "5=0,3" })).not.toHaveProperty("harmUnit");
    expect(lapse(was, { ...was, invThdPct: 0.4 })).not.toHaveProperty("harmUnit");
  });
});

// Whatever the figures came from, no network between the weakest and the strongest they allow may be worse for
// harmonics than what is printed, with the capacitor anywhere in its tolerance.
describe("harmonics with a capacitor, over every network the figures allow", () => {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, between = (a: number, b: number) => a + (b - a) * rand(), pick = <T,>(l: T[]) => l[Math.floor(rand() * l.length)];
  const sizes = [layout, halls(2), halls(3)], fixed = (site: SiteData, at = layout) => study({ design: deriveDesign({ ...at, settings: { ...at.settings, siteData: site } } as any, null) })!;

  /** A plant with one to three transformers and any mix of figures, mostly ones that do not contradict. */
  function draw(): { site: SiteData; at: typeof layout } {
    const at = pick([layout, layout, layout, ...sizes]), many = at !== layout;
    const a = [between(0.1, 0.6), between(0.4, 1.8), between(0.3, 1.4), between(0.2, 1.3), between(0.1, 0.9)].map((v) => +v.toFixed(2));
    const site: SiteData = { ...plant, ...cable, trafoLvM: 20, trafoKva: many ? 1600 : pick([630, 1000, 1600]), trafoUkPct: pick([4, 5, 6]), trafoPkKw: pick([6.5, 10.5, 14]), loadPeakKw: many ? 900 : 300, capKvar: pick([50, 100, 150, 250, 400, 600]), capSteps: pick([1, 2, 4]), lvmdpBusA: 3000, acdbBusA: 3000,
      gridXr: between(4, 20), harmSpectrum: `3=${a[0]};5=${a[1]};7=${a[2]};11=${a[3]};13=${a[4]};2-50=0`.replace(/\./g, ","), invThdPct: +(Math.hypot(...a) + 0.01).toFixed(2), meter: pick([undefined, "Tegangan menengah"]) };
    const mva = between(80, 400);
    if (rand() < 0.7) Object.assign(site, rand() < 0.5 ? { skMaxMva: +mva.toFixed(1), skMinMva: +(mva * between(0.3, 1)).toFixed(1) } : { skMinMva: +mva.toFixed(1), skOne: ONE });
    // PLN's current on the low voltage side, with or without a transformer of the plant's own.
    if (!many && rand() < 0.65) {
      const ka = between(10, 28);
      Object.assign(site, { iscKaAt: LV, iscPoint: pick(["LVMDP", "Terminal trafo", undefined]), lvXr: pick([undefined, +between(2, 9).toFixed(1)]) }, pick([{ iscMaxKa: +ka.toFixed(1), iscMinKa: +(ka * between(0.4, 1)).toFixed(1) }, { iscMinKa: +ka.toFixed(1) }, { iscMaxKa: +ka.toFixed(1), iscOne: ONE }]));
      if (rand() < 0.4) Object.assign(site, { trafoUkPct: undefined, trafoPkKw: undefined, skMaxMva: undefined, skMinMva: undefined, skOne: undefined });
    } else if (rand() < 0.3) Object.assign(site, { iscKaAt: MV, iscMaxKa: +between(3, 12).toFixed(1), iscMinKa: +between(2, 3).toFixed(1) });
    return { site, at };
  }

  it("prints no less than any network and capacitor value inside the range gives", () => {
    let judged = 0, inside = 0, several = 0;
    for (let n = 0; n < 80; n++) {
      const { site, at } = draw(), s = fixed(site, at), printed = s.harm!;
      const places = [s.net.loadAt, ...(s.net.many ? s.net.nodes.filter((x) => x.kind === "acdb").map((x) => x.id) : [])];
      // Without a figure for the 20 kV side of several transformers there is no range, and then nothing may pass.
      if (s.nets.some((x) => !Math.hypot(zTo(x, x.pcc).r, zTo(x, x.pcc).x))) { expect(totalVerdicts(s).tdd).not.toBe("lolos"); continue; }
      if (printed.resonant) continue;
      judged++;
      if (s.net.many) several++;
      const ratedA = s.net.rows.map((x) => x.ibA), { spectrum } = resolve(site, null), steps = site.capSteps!;
      for (const place of places) {
        const corners = s.nets.map((x) => zTo(x, place)), pcc = zTo(s.net, s.net.pcc), first = zTo(s.net, place);
        const size = corners.map((z) => Math.hypot(z.r, z.x)), angle = corners.map((z) => Math.atan2(z.x, z.r));
        // With PLN's low voltage current and no X/R, its own part runs from 1 to 10.
        if (!s.net.many && s.nets.some((x) => x.corner.lvKa) && !site.lvXr) for (const x of s.nets) if (x.corner.lvKa) for (const xr of [1, 10]) {
          const z = zTo(x, place), own = gridZ(x.volts, { ka: x.corner.lvKa, xr: x.corner.xr })!, other = gridZ(x.volts, { ka: x.corner.lvKa, xr })!;
          angle.push(Math.atan2(z.x - own.x + other.x, z.r - own.r + other.r)); size.push(Math.hypot(z.r - own.r + other.r, z.x - own.x + other.x));
        }
        for (let k = 0; k < 400; k++) {
          const m = between(Math.min(...size), Math.max(...size)), phi = between(Math.min(...angle), Math.max(...angle)), z = { r: m * Math.cos(phi), x: m * Math.sin(phi) };
          // Half of the draws sit where one order is tuned exactly, which is where a gap between samples would show.
          const q = (site.capKvar! / steps) * (1 + Math.floor(rand() * steps)), h = pick([...spectrum.orders.keys()]), tuned = (s.net.volts ** 2 * z.x) / (z.r * z.r + z.x * z.x * h * h) / 1000;
          const capKvar = k % 2 ? q * between(0.9, 1.1) : Math.min(q * 1.1, Math.max(q * 0.9, tuned));
          const got = harmonics({ spectrum: spectrum.orders, ratedA, ilA: s.ilA, volts: s.net.volts, z: { r: z.r - first.r + pcc.r, x: z.x - first.x + pcc.x }, capZ: z, capKvar });
          inside++;
          const worse = [...(got.tddPct! > printed.tddPct! * 1.01 ? [["TDD", got.tddPct, printed.tddPct]] : []), ...(got.thdvPct! > printed.thdvPct! * 1.01 ? [["THDv", got.thdvPct, printed.thdvPct]] : []),
            ...got.orders.flatMap((o, i) => (o.pct! > printed.orders[i].pct! * 1.01 || o.vPct! > printed.orders[i].vPct! * 1.01 ? [[o.h, o.pct, printed.orders[i].pct]] : []))];
          if (worse.length) expect([n, site, place, z, capKvar, worse]).toEqual([]);
        }
      }
    }
    expect([judged > 30, several > 3, inside > 10000]).toEqual([true, true, true]);
  }, 100000);

  // PLN's current as a maximum and a minimum: what one of the values between them gives is never above the range's.
  it("gives no less for a range of PLN's current than for a single current inside it", () => {
    const only = (iscMaxKa: number, iscMinKa: number): SiteData => ({ ...plant, iscMaxKa, iscMinKa, iscKaAt: LV, iscPoint: "LVMDP", lvXr: 5.3, capKvar: 250, capSteps: 1, lvmdpBusA: 3000, harmSpectrum: "3=0,17;5=0,54;7=0,41;11=0,24;13=0,2;2-50=0", invThdPct: 0.78, harmUnit: "Ya, memang persen" });
    let worst = 0;
    const range = fixed(only(26, 14)).tdd.worstPct!;
    for (let ka = 14; ka <= 26; ka += 0.25) worst = Math.max(worst, fixed(only(ka, ka)).tdd.worstPct!);
    expect(worst).toBeGreaterThan(Math.max(fixed(only(14, 14)).tdd.worstPct!, fixed(only(26, 26)).tdd.worstPct!) * 2);
    expect(range * 1.01).toBeGreaterThanOrEqual(worst);
  });

  // A minimum allows everything up to what transformer and grid can give, also as PLN would state that current.
  it("gives no less for a minimum than for a current between it and the calculated fault current", () => {
    const at = (iscMinKa: number): SiteData => ({ ...plant, trafoKva: 250, trafoUkPct: 5, trafoPkKw: 2.6, trafoCableM: 9.5, trafoCableMm2: cable.trafoCableMm2, trafoCableRuns: 2, lvmdpM: 23.5, loadPeakKw: 125, skMaxMva: 257.4, skOne: ONE, iscKaAt: LV, iscPoint: "LVMDP", lvXr: 5, iscMinKa, capKvar: 300, capSteps: 1, lvmdpBusA: 3000, harmSpectrum: "3=0,36;5=1,34;7=0,98;11=0,71;13=0,54;2-50=0", invThdPct: 1.93, harmUnit: "Ya, memang persen" });
    const small = { ...layout, segments: [{ ...layout.segments[0], panels: layout.segments[0].panels.slice(0, 172) }] };
    const h5 = (ka: number) => fixed(at(ka), small).harm!.orders.find((o) => o.h === 5)!.pct!;
    expect(h5(6.8) * 1.01).toBeGreaterThanOrEqual(h5(7.5));
  });
});

