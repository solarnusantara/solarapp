import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
import { drawingSet } from "./cad/set";
import { handover } from "./cad/more";
import { tagList } from "./cad/tags";
import { fromProject } from "./toolsCalc";
import { microCalc } from "./cad/microSheets";
import { buildSimRequest, deriveDesign } from "./design";
import { lossesOf } from "./losses";
import { collectWarnings } from "./warnings";
import { inverterRows, protection } from "./electrical";
import { divides } from "./mlpe";
import { starterLayout } from "./quickStart";

const layout = (site: object, kwp = 100) => { const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any; return { ...l, settings: { ...l.settings, siteData: site } }; };
const sheets = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!;
const words = (l: any, no: string) => sheets(l).sheets.find((s) => s.no === no)?.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join(" ") ?? "";
const opt = { mlpe: "Optimiser", optPer: 2, optInVmax: 125, optInImax: 20, optInPmax: 1300, optOutImax: 18, optStringV: 750, optMin: 4, optMax: 30, optStringPmax: 20000, optModel: "Uji O2" };
const micro = { mlpe: "Mikroinverter", microPer: 2, microInVmax: 65, microInImax: 25, microInPmax: 700, microW: 1000, microA: 4.35, microVac: 230, microBranchMax: 5, microTrunkMm2: 4, microGrid: "3 fasa" };

describe("optimisers", () => {
  it("does not show the plain Voc and MPPT checks as passed", () => {
    for (const site of [{ mlpe: "Optimiser" }, opt]) {
      const s = deriveDesign(layout(site), null).solution!, ids = s.validations.map((v) => v.id);
      expect(ids).not.toContain("voc-cold"); expect(ids).not.toContain("vmp-mppt");
      expect(s.validations.find((v) => v.id === "opt-vstring")!.status).toBe(site === opt ? "pass" : "warn");
      if (site !== opt) expect(s.overallStatus).not.toBe("pass");
    }
  });
  it("names what is missing and invents no drop or count", () => {
    const l = layout({ mlpe: "Optimiser" }), d = deriveDesign(l, null);
    expect(d.solution!.validations.find((v) => v.id === "opt-module")!.detail).toContain("datasheet optimiser");
    expect(designLines(d, l).find((x) => x.id === "sync-optimiser")!.quantity).toBeNull();
    expect(cableList(d).cables.find((c) => c.kind === "dc")!.dropPct).toBeNull();
    expect(Number.isNaN(inverterRows(d)[0].dcDropPct)).toBe(true);
  });
  it("counts them, marks them, and follows on the diagram, cables, labels and BoQ", () => {
    const l = layout(opt), d = deriveDesign(l, null), rows = inverterRows(d), list = cableList(d, rows);
    const n = d.solution!.stringGroups.flatMap((g) => g.slots).reduce((a, x) => a + Math.ceil(x.modules / 2), 0);
    expect(designLines(d, l).find((x) => x.id === "sync-optimiser")!.quantity).toBe(n);
    expect(tagList(d, rows, list).filter((t) => t.tag.startsWith("OP")).length).toBe(n);
    expect(list.cables.find((c) => c.kind === "dc")!.currentA).toBe(18);
    expect(words(l, "EL-001")).toContain("optimiser 1:2");
    expect(words(l, "PV-002")).toContain("Satu optimiser tiap 2 modul");
    expect(protection(d, rows, 0)!.dc[1].value).toBe(d.solution!.inverter.maxDcVoltageV);
    expect(d.solution!.validations.find((v) => v.id === "opt-module")!.status).toBe("pass");
    expect(deriveDesign(layout({ ...opt, optInVmax: 60 }), null).solution!.validations.find((v) => v.id === "opt-module")!.status).toBe("fail");
  });
});

describe("optimiser limits", () => {
  it("fails a current the MPPT cannot take, and marks the row", () => {
    const d = deriveDesign(layout({ ...opt, optOutImax: 40 }), null), rows = inverterRows(d);
    expect(d.solution!.validations.find((v) => v.id === "opt-current")!.status).toBe("fail");
    expect(rows.some((r) => r.mppt.some((m) => m.check === "error"))).toBe(true);
    expect(inverterRows(deriveDesign(layout({ mlpe: "Optimiser", optPer: 2 }), null))[0].mppt[0].check).toBe("need");
  });
});

describe("microinverters", () => {
  it("replaces strings with AC branches on every output", () => {
    const panel = { mdpPin: { x: 0, y: 0 } }, l = { ...layout(micro), electricalConfig: panel }, d = deriveDesign(l, null), m = d.micro!;
    expect(d.solution).toBeNull();
    expect(m.units.reduce((a, u) => a + u.modules.length, 0)).toBe(d.modules);
    expect(m.branches.every((b) => b.units.length <= 5 && b.breakerA !== null)).toBe(true);
    expect(m.checks.every((c) => c.status === "pass")).toBe(true);
    const ids = designLines(d, l).map((x) => x.id), list = cableList(d);
    expect(ids).toContain("sync-micro"); expect(ids).not.toContain("sync-dc-cable"); expect(ids).not.toContain("sync-dc-isolator");
    expect(list.cables.filter((c) => c.kind === "dc")).toEqual([]);
    expect(list.cables.filter((c) => /^WA[1-9]/.test(c.tag)).length).toBe(m.branches.length);
    expect(tagList(d, [], list).map((t) => t.tag)).toEqual(expect.arrayContaining(["MI1", "QB1", "ACDB", "WA1"]));
    expect(words(l, "EL-001")).toContain("WT1 trunk");
    expect(words(l, "PV-002")).toContain("QB1");
    expect(sheets(l).blocked.map((b) => b.no)).not.toContain("EL-001");
  });
  it("says what is missing and who gives it, and draws nothing made up", () => {
    const l = layout({ mlpe: "Mikroinverter" }), d = deriveDesign(l, null), m = d.micro!;
    expect(m.units).toEqual([]);
    expect(m.checks.every((c) => c.status === "warn")).toBe(true);
    expect(m.missing.some((g) => g.text.includes("datasheet mikroinverter"))).toBe(true);
    expect(designLines(d, l).find((x) => x.id === "sync-micro")!.quantity).toBeNull();
    expect(words(l, "EL-001")).toContain("Tidak ada string DC");
  });
  it("works for a plant of thousands of modules", () => {
    const l = layout(micro, 2000);
    expect(deriveDesign(l, null).micro!.branches.length).toBeGreaterThan(100);
    expect(sheets(l).sheets.length).toBeGreaterThan(10);
  }, 30000);
});

describe("microinverter sheets and energy", () => {
  it("draws three lines, calculation, branch test form and cable schedule, and never says string", () => {
    const panel = { mdpPin: { x: 0, y: 0 } }, l = { ...layout(micro), electricalConfig: panel }, d = deriveDesign(l, null);
    const sheets = drawingSet({ design: d, layout: l, project: null })!.sheets, nos = sheets.map((x) => x.no);
    for (const no of ["EL-001", "EL-004", "EL-005", "EL-007", "PV-002", "TS-001", "TS-002"]) expect(nos).toContain(no);
    expect(nos).not.toContain("EL-006");
    const text = (no: string) => sheets.find((x) => x.no === no)!.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join("|");
    expect(text("TS-001")).toContain("UJI CABANG AC MIKROINVERTER");
    expect(text("EL-007")).toContain("WT1");
    expect(microCalc(d).rows.find((r) => r[0] === "Voc per input, dingin")![5]).toBe("Lolos");
    expect(buildSimRequest(d, lossesOf(l as any, null).condition, null)).toBeNull();
    expect(collectWarnings({ design: d, energy: null, energyFailed: false, losses: lossesOf(l as any, null), shading: { state: "none" } as never }).map((w) => w.id)).toContain("micro-energy");
  });
});

describe("calculator prefill with optimisers", () => {
  it("fills no module sums, and empties what is not known", () => {
    const l = layout({ mlpe: "Optimiser", optPer: 1 }), p = fromProject(deriveDesign(l, null))!;
    expect(p.string).toBeUndefined();
    expect(p.inverter).toBeUndefined();
    expect(p.cable.dcVolt).toBeNaN();
    expect(p.protection.voc).toBeNaN();
  });
});

describe("microinverter set", () => {
  const l = { ...layout(micro), electricalConfig: { mdpPin: { x: 0, y: 0 } } }, d = deriveDesign(l, null);
  it("has every sheet of a plant, the AC side up to the main panel, and unit numbers", () => {
    const set = drawingSet({ design: d, layout: l, project: null })!, nos = set.sheets.map((x) => x.no);
    for (const no of ["GN-002", "EL-002", "EL-007", "SG-001"]) expect(nos).toContain(no);
    const text = (no: string) => set.sheets.find((x) => x.no === no)!.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join("|");
    expect(text("PV-002")).toContain("MI1");
    expect(text("GN-001")).not.toContain("Inverter belum ada");
    expect(cableList(d, []).cables.map((c) => c.tag)).toContain("WA0");
    expect(handover({ design: d, layout: l, rows: [], drawn: nos }).find((r) => r.part === "Keadaan darurat")!.where).not.toContain("Lembar");
  });
  it("keeps the words of a branch off the symbols of the single line diagram", () => {
    for (const sheet of drawingSet({ design: d, layout: l, project: null })!.sheets.filter((x) => x.id.startsWith("sld"))) {
      const boxes = sheet.ents.flatMap((e) => (e.k === "line" && e.l === "SIMBOL" && e.pts.length === 4 ? [e.pts] : []));
      for (const e of sheet.ents) if (e.k === "text" && /^(PV cabang|MI\d|QB\d)/.test(e.t) && e.a !== "m") for (const b of boxes) {
        const xs = b.map((p) => p.x), ys = b.map((p) => p.y);
        expect(e.x >= Math.max(...xs) || e.x + e.t.length * e.h * 0.55 <= Math.min(...xs) || e.y <= Math.min(...ys) || e.y - e.h >= Math.max(...ys)).toBe(true);
      }
    }
  });
  it("offers fewer units when a branch cannot meet the drop, and wires the trunk between neighbours", () => {
    const far = { ...layout(micro, 500), electricalConfig: { mdpPin: { x: -600000, y: -600000 } } }, big = deriveDesign(far, null).micro!;
    expect(big.branches.some((b) => !b.cable)).toBe(true);
    expect(big.fit).not.toBeNull();
    expect(deriveDesign({ ...far, settings: { ...far.settings, siteData: { ...micro, microBranchUse: big.fit! } } }, null).micro!.branches.every((b) => b.cable)).toBe(true);
    const typical = d.micro!.branches.map((b) => b.trunkM).sort((a, b) => a - b);
    expect(typical.at(-1)!).toBeLessThan(typical[Math.floor(typical.length / 2)] * 3);
  });
});

describe("AC route to the main panel", () => {
  const sitePins = { a: { kind: "lvmdp", x: 90000, y: 40000 }, b: { kind: "meter", x: 95000, y: 40000 } };
  it("gives its drawn length to the schedule and stops asking for it", () => {
    for (const site of [{}, micro]) {
      const l = { ...layout(site), sitePins }, d = deriveDesign(l, null), wa0 = cableList(d).cables.find((c) => c.tag === "WA0")!;
      expect(wa0.lengthM).toBeGreaterThan(20);
      expect(wa0.route).not.toBeNull();
      const set = drawingSet({ design: d, layout: l, project: null })!;
      expect(set.sheets.flatMap((s) => s.missing.map((m) => m.text)).join("|")).not.toContain("Panjang kabel ACDB ke LVMDP");
    }
  });
  it("draws the equipment under the markers of the safety sheet", () => {
    const l = { ...layout({}), sitePins }, sheet = drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((s) => s.no === "SG-001")!;
    const words = sheet.ents.flatMap((e) => (e.k === "text" ? [e.t] : []));
    expect(words).toEqual(expect.arrayContaining(["LVMDP", "kWh"]));
  });
});

describe("derived hand-over text", () => {
  const words = (l: any, no: string) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.filter((s) => s.no.startsWith(no)).flatMap((s) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : []))).join(" ");
  it("writes the shutdown order in the tags of the single line diagram", () => {
    expect(words(layout({}), "GN-004")).toContain("QA1");
    const l = layout(micro);
    expect(words(l, "GN-004")).toContain("QB1");
    expect(words(l, "GN-004")).not.toContain("QD1");
  });
  it("fills the earthing sheet from what was entered and keeps the rest as not there", () => {
    expect(words(layout({}), "EL-003")).toContain("belum ada");
    const done = words(layout({ earthRods: 3, earthMm2: 50 }), "EL-003");
    expect(done).toContain("3 batang");
    expect(done).toContain("50 mm² Cu");
  });
});

describe("optimiser string division", () => {
  const opt2 = { mlpe: "Optimiser", optPer: 2, optInVmax: 125, optInImax: 20, optInPmax: 1300, optOutImax: 18, optStringV: 750, optMin: 8, optMax: 25, optStringPmax: 30000 };
  const lengths = (d: ReturnType<typeof deriveDesign>) => d.solution!.stringGroups.flatMap((g) => g.slots.map((x) => x.modules));
  it("never leaves a last string below the minimum while another division works", () => {
    for (let kwp = 20; kwp <= 140; kwp += 7) {
      const d = deriveDesign(layout(opt2, kwp), null), min = 15;
      if (d.solution!.stringGroups.every((g) => (g.sides ?? []).every((c) => !c || divides(c, { min, max: 50 })))) {
        expect({ kwp, short: lengths(d).filter((l) => l < min), loose: d.solution!.stringGroups.reduce((a, g) => a + g.remainderModules, 0) }).toEqual({ kwp, short: [], loose: 0 });
      }
    }
  }, 60000);
  it("says which counts would work when none does", () => {
    expect(divides(14, { min: 15, max: 20 })).toBe(false);
    expect(divides(23, { min: 15, max: 20 })).toBe(false);
    expect(divides(30, { min: 15, max: 20 })).toBe(true);
    const d = deriveDesign(layout(opt2, 6), null), check = d.solution!.validations.find((v) => v.id === "opt-string")!;
    expect(check.status).toBe("fail");
    expect(check.detail).toMatch(/Yang bisa: (\d+ atau )?15 modul/);
  });
});
