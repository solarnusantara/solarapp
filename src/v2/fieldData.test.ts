import { describe, expect, it } from "vitest";
import { generatePanelsForSegment, type FieldSegment } from "../PVLayout";
import { drawingSet } from "./cad/set";
import { proposePins, withPins } from "./cad/place";
import { deriveDesign } from "./design";
import { inverterRows, protection, serviceCable } from "./electrical";
import { GROUPS, filled, groupsFor, shortCircuit, siteOf, type SiteData } from "./siteData";

const seg = (): FieldSegment => {
  const s = { id: "s", name: "S", color: "#fff", polygon: [{ x: 5000, y: 5000 }, { x: 61000, y: 5000 }, { x: 61000, y: 20000 }, { x: 5000, y: 20000 }], orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, visible: true } as unknown as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s).map((p, i) => ({ ...p, id: i + 1 })) };
};
const doc = (siteData: SiteData = {}, more: any = {}): any => ({ settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000, siteData, ...more }, segments: [seg()] });
const full: SiteData = {
  skMaxMva: 250, skOne: "Ya, dipakai sebagai maksimum dan minimum", gridXr: 7, trafoPkKw: 6.5, trafoTapPct: 0, trafoCableRuns: 4, sourcePct: 101, sourceMinPct: 98, invPf: 1, acdbBusA: 630,
  trafoKva: 630, trafoUkPct: 4, lvmdpMainA: 800, lvmdpBusA: 1600, lvmdpM: 40, meter: "Lewat trafo arus (CT)", earthing: "TN-C-S", dcIsolator: "Bawaan inverter", dcSpd: "Bawaan inverter, tipe II", uvV: 195.5, ovV: 253, ufHz: 47.5, ofHz: 51.5,
  dropRoute: "Sisi timur, lewat shaft", trayWmm: 200, trayHmm: 100, electrode: "Taman timur", peRoute: "Satu tray dengan kabel DC", purlinDir: "Melintang lereng", purlinPitchMm: 1200, purlinFirstMm: 150,
  approvedBy: "A. Contoh", approvedNo: "123", approvedAt: "2026-12-01", approvedDoc: "S-1", docInverter: "sertifikat.pdf", docShort: "a", docFlow: "b", docHarmonics: "c", docStability: "d", docForecast: "e",
  trafoCableM: 15, trafoCableMm2: "NYY 240 mm² (Cu)", invFaultA: 180, loadPeakKw: 300, loadNormalKw: 180, loadDayMinKw: 30, loadPf: 0.85, lvmdpIcuKa: 36, lvmdpIcwKa: 36, lvmdpIpkKa: 75, acdbIcuKa: 36, acdbIcwKa: 36, acdbIpkKa: 75, capKvar: 0, invThdPct: 2.2, harmSpectrum: "3=0,4;5=1,5;7=1,1;11=0,8;13=0,6;2-50=0", harmSource: "Laporan uji",
  endOverhangMm: 50, cantileverPct: 40, railSource: "manual rel", clampMinMm: 300, clampMaxMm: 500, clampOverlapMm: 10, midTorqueNm: 18, endTorqueNm: 16, clampSource: "manual modul",
  attachName: "L", ribPitchMm: 250, ribHeightMm: 30, sheetMinMm: 0.45, screwSpec: "M6", waterproof: "EPDM", attachSource: "katalog", standOffMm: 100, parapetMm: 0, frameSource: "desain",
  invSideMm: 300, invTopMm: 500, invBottomMm: 500, invMountMm: 900, invTiltDeg: 15, invWall: "bata", invSource: "manual inverter",
};
import { studyOf } from "./grid/study";
const setOf = (l: any, energy = true) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null, energy })!;

describe("short circuit current", () => {
  it("follows from the nameplate of the transformer", () => {
    // 630 kVA, 4 %, 400 V: rated 909 A, over 0.04 is 22.7 kA, times 1.05.
    expect(shortCircuit({ trafoKva: 630, trafoUkPct: 4 }, 400)!.ka).toBeCloseTo(24.5, 1);
  });
  it("gives way to the number of the utility, and is never guessed", () => {
    expect(shortCircuit({ trafoKva: 630, trafoUkPct: 4, iscKa: 12, iscKaAt: "Di tegangan rendah" }, 400)).toEqual({ ka: 12, from: "PLN" });
    expect(shortCircuit({ trafoKva: 630, trafoUkPct: 4, iscKa: 12, iscKaAt: "Di 20 kV" }, 400)!.from).toBe("trafo");
    expect(shortCircuit({ trafoKva: 630 }, 400)).toBeNull();
  });
});

describe("the cable to the main panel", () => {
  const cable = (lvmdpM: number) => { const d = deriveDesign(doc({ lvmdpM }), null), rows = inverterRows(d); return { c: serviceCable(d, rows, protection(d, rows, 0)!.incomerA)!, incomer: protection(d, rows, 0)!.incomerA! }; };
  it("carries the incomer and stays within 2 %", () => { for (const m of [10, 80, 200]) { const { c, incomer } = cable(m); expect(c.izA).toBeGreaterThanOrEqual(incomer); expect(c.dropPct).toBeLessThanOrEqual(2); } });
  it("grows with the length", () => { const a = cable(10).c, b = cable(200).c; expect(b.runs * b.cable.sizeMm2).toBeGreaterThan(a.runs * a.cable.sizeMm2); });
  it("waits for a length", () => { const d = deriveDesign(doc(), null); expect(serviceCable(d, inverterRows(d), 400)).toBeNull(); });
});

describe("the main busbar", () => {
  const check = (lvmdpBusA: number) => { const d = deriveDesign(doc({ lvmdpMainA: 800, lvmdpBusA }), null); return protection(d, inverterRows(d), 0)!.ac.find((r) => r.item === "Busbar LVMDP")!.check; };
  it("has to carry both sources", () => { expect(check(1600)).toBe("ok"); expect(check(800)).toBe("warn"); });
});

describe("gaps on the sheets", () => {
  it("each point to a field that exists, or to a screen", () => {
    const keys = new Set(GROUPS.flatMap((g) => g.fields.map((f) => f.key)));
    for (const s of setOf(doc()).sheets) for (const m of s.missing) expect(m.key ? keys.has(m.key) : !!m.to, `${s.no}: ${m.text}`).toBe(true);
  });
  it("lead to a field that is shown for that project", () => {
    const shown = new Set(groupsFor({ ground: false, many: false, cls: 2 }).flatMap((g) => g.fields.map((f) => f.key)));
    for (const s of setOf(doc()).sheets) for (const m of s.missing) if (m.key) expect(shown.has(m.key), m.key).toBe(true);
  });
  it("are all gone once everything is filled in", () => {
    const more = { mounting: { supportSpacingM: 1.2 }, grounding: { soilOhmM: 100, rodM: 3, rodMm: 16 }, load: { id: "x", name: "x" }, attachments: [{ id: "weather-datasheet1", kind: "datasheet", name: "modul.pdf" }, { id: "weather-testresult", kind: "test", name: "uji.pdf" }], survey: { roofType: "Metal, bentang lebar", heightM: 8 },
      equipment: Object.fromEntries(["sync-pv", "sync-inv-1", "sync-dc-cable", "sync-mc4", "sync-ac-cable", "sync-mccb", "sync-incomer", "sync-spd-ac", "sync-dc-isolator", "sync-dc-spd", "sync-acdb", "sync-gland", "sync-conduit", "sync-signs"].map((id) => [id, { brand: "A", origin: "B", year: "2026" }])) };
    let l = doc({ ...full, trayFillPct: 40, trayWmm: 200, trayHmm: 50, traySpanM: 1.5, trayLenM: 3, trayRunM: 20, traySource: "Katalog", earthMm2: 16 }, more); l = { ...withPins(l, proposePins(deriveDesign(l, null))!) };
    l.roofLines = [{ id: "t", kind: "tray", points: [{ x: 4000, y: 4000 }, { x: 62000, y: 4000 }] }];
    l.sitePins = Object.fromEntries((["lvmdp", "meter", "access", "electrode", "road"] as const).map((kind, i) => [kind, { kind, x: 64000 + i * 1000, y: 22000 }])); l.electricalConfig = { ...l.electricalConfig, inverterId: deriveDesign(l, null).solution!.inverter.id, inverterCount: deriveDesign(l, null).solution!.inverterCount };
    // Attached studies count once they are recorded for this design.
    const key = studyOf(deriveDesign(l, null), l)!.key;
    l.settings = { ...l.settings, siteData: { ...l.settings.siteData, invFaultA: 320, docFor: { docShort: key, docFlow: key, docHarmonics: key, docStability: key } } };
    l.settings.siteData.docFor = Object.fromEntries(["docShort", "docFlow", "docHarmonics", "docStability"].map((k) => [k, studyOf(deriveDesign(l, null), l)!.key]));
    const left = setOf(l).sheets.flatMap((s) => s.missing.map((m) => `${s.no}: ${m.text}`)).filter((t) => !/Lokasi proyek|Tipe modul|tipe modul|DOC-002/.test(t));
    expect(left).toEqual([]);
  });
  it("print the values, not only drop the warning", () => {
    const text = (no: string) => setOf(doc(full)).sheets.find((s) => s.no === no)!.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ");
    expect(text("EL-001")).toContain("Icu ≥ 16,0 kA"); expect(text("EL-001")).toContain("Trafo 630 kVA"); expect(text("EL-001")).not.toContain("menunggu");
    expect(text("EL-002")).toContain("Tray 200 × 100 mm"); expect(text("EL-003")).toContain("Taman timur"); expect(text("ST-001")).toContain("A. Contoh");
  });
  it("needs no value it does not have", () => { expect(filled(siteOf(doc()), "trafoKva")).toBe(false); });
});
