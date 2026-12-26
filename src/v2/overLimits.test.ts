import { expect, it } from "vitest";
import { micro, optimiser, rich, standard } from "./cad/layout.fixtures";
import { deriveDesign } from "./design";
import { cableCounts } from "./badges";
import { inverterRows, protection } from "./electrical";
import { studyOf } from "./grid/study";
import { overLimits, rowOver, stillMissing } from "./overLimits";
import { loadVerdict } from "./loadVerdict";
import { roof } from "./roof/strength.fixture";

const of = (layout: any) => { const d = deriveDesign(layout, null); return { d, layout, over: overLimits(d, layout), id: (x: string) => overLimits(d, layout).find((w) => w.id === `over-${x}`) }; };
const site = (extra: object) => { const l = rich(); return { ...l, settings: { ...l.settings, siteData: { ...l.settings.siteData, ...extra } } }; };

it("says structure is over exactly when Beban struktur does", () => {
  for (const l of [roof(), roof({ member: {} }), roof({ survey: { capacityKnM2: 0.01 } }), roof({ survey: { capacityKnM2: 0.01 }, member: {} })]) {
    const x = of(l);
    expect(!!x.id("structure")).toBe(loadVerdict(x.d, x.layout).tone === "error");
  }
});
it("follows the marks of Kabel, Proteksi and Kajian PLN", () => {
  for (const l of [standard(), rich(), optimiser(), micro(), site({ lvmdpBusA: 200 }), site({ earthOhm: 9 }), site({ loadPeakKw: 5000 }), site({ trayWmm: 50, trayHmm: 25, trayFillPct: 40 })]) {
    const x = of(l), rows = inverterRows(x.d), study = x.d.solution ? studyOf(x.d, x.layout) : null;
    const drop = (x.d.solution?.validations ?? []).some((v) => v.id === "vdrop" && v.status !== "pass" && v.label.includes("di atas batas"));
    if (cableCounts(rows).limit) expect(!!x.id("cable") || drop).toBe(true);
    const p = rows.flatMap((_, i) => { const q = protection(x.d, rows, i); return q ? [...q.dc, ...q.ac, ...q.earth] : []; });
    expect(!!x.id("protection")).toBe(p.some(rowOver));
    expect(!!x.id("grid")).toBe(!!study && (study.findings.length > 0 || (study.harm?.over ?? 0) > 0));
    for (const w of x.over) expect([w.level, w.body.length > 5, w.body.includes("NaN")]).toEqual(["limit", true, false]);
  }
});
it("catches a small busbar, a bad earth electrode, an overloaded transformer and a full tray", () => {
  expect(of(site({ lvmdpBusA: 200 })).id("protection")?.body).toContain("Busbar LVMDP");
  expect(of(site({ earthOhm: 9 })).id("protection")?.body).toContain("Elektroda bumi");
  expect(of(site({ loadPeakKw: 5000 })).id("grid")).toBeTruthy();
  const tray = [{ id: "t", kind: "tray", points: [{ x: 4000, y: 4000 }, { x: 56000, y: 4000 }, { x: 56000, y: 30000 }] }];
  expect(of({ ...site({ trayWmm: 50, trayHmm: 25, trayFillPct: 40 }), roofLines: tray }).id("cable")?.body).toContain("Tray");
});

it("does not fail a ground array on the strength of a roof", () => {
  const x = of(roof({ system: "Ground-mounted", survey: { capacityKnM2: 0.01 } }));
  expect(x.id("structure")).toBeUndefined();
  expect(loadVerdict(x.d, x.layout).tone).toBe("warn");
});
it("counts lightning protection that is too close, for microinverters too", () => {
  const lps = { lpsExists: "Ada", lpsClass: "I", lpsDown: 1, lpsLengthM: 20, lpsGap: "Beton atau bata", lpsDistM: 0.3 };
  for (const make of [rich, micro]) { const l: any = make(); l.settings = { ...l.settings, siteData: { ...l.settings.siteData, ...lps } }; expect(of(l).id("lightning")).toBeTruthy(); }
});
it("counts the inputs Beban struktur lacks", () => {
  const l: any = roof({ member: {}, roofZones: {} }), d = deriveDesign(l, null);
  expect(stillMissing(d, l).find((w) => w.id === "need-structure")?.n).toBe(loadVerdict(d, l).gaps.length);
});
it("never calls loose ballast on sheet strong enough, though every number passes", () => {
  const base = roof().settings, of2 = (roofType: string) => { const l: any = roof({ survey: { capacityKnM2: 5, roofType }, member: { ...base.member, wCm3: 900, iCm4: 20000 }, mounting: { ...base.mounting, windMs: 20 }, roofZones: { ...base.roofZones, sds: 0.01, ballastKg: 100, blocks: { a: 300 }, friction: 0.8, safety: 1.1, ballastSource: "uji" } }); const d = deriveDesign(l, null); return { v: loadVerdict(d, l), ids: overLimits(d, l).map((w) => w.id) }; };
  const x = of2("Metal, bentang lebar");
  expect(x.v.gaps).toEqual([]);
  expect(x.v.tone).toBe("warn");
  expect(x.v.text).toContain("meluncur");
  expect(x.ids).toEqual(["over-slide"]);
});
