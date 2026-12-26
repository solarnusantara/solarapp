import { expect, it } from "vitest";
import { micro, optimiser, rich, standard } from "./cad/layout.fixtures";
import { deriveDesign } from "./design";
import { cableCounts } from "./badges";
import { inverterRows, protection } from "./electrical";
import { studyOf } from "./grid/study";
import { overLimits, rowOver } from "./overLimits";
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
