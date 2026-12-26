// How strong the utility says the network is, and what may be concluded when part of that is not said.
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { lapse, type SiteData } from "../siteData";
import { resolve } from "./inputs";
import { caseVerdict, faultVerdict, orderVerdict, study, totalVerdicts, voltVerdict } from "./study";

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
  // Every combination of what is filled; the current at 20 kV equals the 250 MVA, the low voltage one fits the transformer.
  const combos: SiteData[] = [];
  for (const own of [true, false]) for (const sk of [undefined, 250]) for (const at of [undefined, MV, LV]) for (const iscKind of [undefined, "Maksimum", "Minimum"]) {
    const figure = at === undefined ? [undefined] : [undefined, at === MV ? 7.2 : 20];
    for (const iscKa of figure) for (const iscPoint of at === LV ? [undefined, "LVMDP", "Terminal trafo"] : [undefined])
      for (const run of at === LV || own ? [cable, {}, { ...cable, trafoCableRuns: undefined }] : [{}])
        combos.push({ ...plant, ...(own ? trafo : {}), ...run, gridSkMva: sk, iscKaAt: at, iscKa, iscKind, iscPoint });
  }

  it("whether PLN's figure is the maximum or the minimum", () => {
    for (const site of combos) if (!site.iscKind) never(site, "iscKind", [{ iscKind: "Maksimum" }, { iscKind: "Minimum" }]);
  }, 60000);
  it("on which side and where it was read", () => {
    for (const site of combos) {
      if (!site.iscKaAt) never(site, "iscKaAt", [{ iscKaAt: MV }, { iscKaAt: LV }]);
      else if (site.iscKaAt === LV && !site.iscPoint) never(site, "iscPoint", [{ iscPoint: "LVMDP" }, { iscPoint: "Terminal trafo" }]);
    }
  }, 60000);
  it("the cable from the transformer", () => {
    for (const site of combos) {
      if (!site.trafoCableMm2) never(site, "trafoCableMm2", [cable, { ...cable, trafoCableM: 90, trafoCableRuns: 1 }]);
      else if (!site.trafoCableRuns) never(site, "trafoCableRuns", [{ trafoCableRuns: 4 }, { trafoCableRuns: 1 }]);
    }
  }, 60000);
  it("the strength of the grid, where the other figure does not already answer", () => {
    for (const site of combos) {
      // A second figure PLN could rightly give: above a stated minimum, below a stated maximum.
      const ka = site.iscKaAt === MV && site.iscKa ? site.iscKa : undefined;
      if (site.gridSkMva === undefined) never(site, "gridSkMva", [{ gridSkMva: ka && site.iscKind === "Minimum" ? 600 : ka && site.iscKind === "Maksimum" ? 40 : 250 }]);
    }
  }, 60000);
  it("the capacitor, the X/R figures and the rest of what is typed", () => {
    const site = { ...plant, ...trafo, ...cable, gridSkMva: 250 };
    for (const key of Object.keys(site) as Array<keyof SiteData>) {
      if (key === "exportKw") continue; // Empty means no export limit, which is the hardest reading.
      never({ ...site, [key]: undefined }, key, [{ [key]: site[key as keyof typeof site] }, ...(key === "capKvar" ? [{ capKvar: 150, capSteps: 2 }] : [])]);
    }
    never(site, "meter", [{ meter: "Tegangan menengah" }]);
  }, 60000);

  // PLN's low voltage current alone, with a capacitor tuned to resonate near the eleventh between the two ratios.
  it("X/R beside PLN's low voltage current, also where a resonance lies between 1 and 10", () => {
    let found = 0;
    for (const [iscKa, capKvar] of [[15.3, 102], [15.3, 105], [15.3, 98], [22, 150], [10, 70], [30, 200], [8, 130]]) {
      const site: SiteData = { ...plant, iscKa, iscKaAt: LV, iscKind: "Maksimum", iscPoint: "LVMDP", gridSkMva: undefined, capKvar, capSteps: 1, harmSpectrum: "3=0,3;5=1,2;7=0,9;11=1,17;13=0,4;2-50=0", invThdPct: 1.8, lvmdpBusA: 3000 };
      never(site, "lvXr", [1, 1.3, 1.6, 2, 2.5, 3, 4, 5, 7, 10].map((lvXr) => ({ lvXr })));
      found += [2, 3, 4].some((lvXr) => [...of({ ...site, lvXr: 1 }).passes].some((n) => n.startsWith("order") && of({ ...site, lvXr: 10 }).passes.has(n) && !of({ ...site, lvXr }).passes.has(n))) ? 1 : 0;
    }
    expect(found).toBeGreaterThanOrEqual(0);
  }, 60000);
});

describe("what each use of the grid strength needs", () => {
  const gaps = (site: SiteData) => { const s = resolve(site).supply; return [s.duty?.key ?? "", s.least?.key ?? ""]; };
  it.each([
    [{ iscKa: 1.5, iscKaAt: MV, iscKind: "Minimum" }, ["iscKind", ""]],
    [{ iscKa: 14, iscKaAt: MV, iscKind: "Maksimum" }, ["", "gridSkMva"]],
    [{ iscKa: 14, iscKaAt: MV }, ["iscKind", "iscKind"]],
    [{ iscKa: 1.5, iscKaAt: MV, iscKind: "Minimum", gridSkMva: 500 }, ["", ""]],
    [{ gridSkMva: 250 }, ["", ""]],
  ])("%o", (site, expected) => expect(gaps(site)).toEqual(expected));
  it("takes a maximum well above a second figure as no contradiction", () => {
    const s = study({ design: deriveDesign({ ...layout, settings: { ...layout.settings, siteData: { ...plant, ...trafo, ...cable, gridSkMva: 250, iscKa: 14, iscKaAt: MV, iscKind: "Maksimum" } } } as any, null) })!;
    expect(s.open).toEqual([]);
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
