// How strong the utility says the network is, and what may be concluded when part of that is not said.
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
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
    for (const [iscKa, capKvar] of [[15.3, 102], [15.3, 105], [15.3, 98], [22, 150], [10, 70], [30, 200], [8, 130]]) {
      const site: SiteData = { ...plant, iscMaxKa: iscKa, iscOne: ONE, iscKaAt: LV, iscPoint: "LVMDP", capKvar, capSteps: 1, harmSpectrum: "3=0,3;5=1,2;7=0,9;11=1,17;13=0,4;2-50=0", invThdPct: 1.8, lvmdpBusA: 3000 };
      never(site, "lvXr", [1, 1.3, 1.6, 2, 2.5, 3, 4, 5, 7, 10].map((lvXr) => ({ lvXr })));
    }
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
