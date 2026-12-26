import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { drawingSet } from "./cad/set";
import { deriveDesign } from "./design";
import { inverterRows, protection } from "./electrical";
import { lightning } from "./lightning";
import { starterLayout } from "./quickStart";
import { currentStrings } from "./stringEdit";

const lps = { lpsExists: "Ada", lpsClass: "III", lpsDown: 2, lpsLengthM: 20, lpsGap: "Udara" };
const layout = (site: object) => { const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp: 100, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any; return { ...l, settings: { ...l.settings, siteData: site } }; };
const text = (l: any, no: string) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets.find((s) => s.no === no)!.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join(" ");

describe("lightning protection", () => {
  it("computes the separation distance from what was recorded", () => {
    expect(lightning({ ...lps, lpsDistM: 1 }).needM).toBeCloseTo(0.04 * 0.66 * 20, 6);
    expect(lightning({ ...lps, lpsGap: "Beton atau bata" }).needM).toBeCloseTo(2 * 0.528, 6);
    expect([lightning({ ...lps, lpsDistM: 1 }).state, lightning({ ...lps, lpsDistM: 0.2 }).state, lightning(lps).state]).toEqual(["apart", "close", "unproven"]);
    expect(lightning({ lpsExists: "Ada" }).missing.map((m) => m.key)).toContain("lpsClass");
  });
  it("prints it on the earthing sheet and follows with the surge protection", () => {
    const l = layout({ ...lps, lpsDistM: 0.2 }), d = deriveDesign(l, null);
    expect(text(l, "EL-003")).toContain("0,53 m");
    expect(text(l, "EL-001")).toContain("SPD AC tipe I+II");
    expect(protection(d, inverterRows(d), 0)!.ac.map((r) => r.item)).toContain("SPD AC tipe I+II");
    expect(designLines(d, l).find((x) => x.id === "sync-spd-ac")!.description).toBe("SPD AC tipe I+II");
  });
  it("says nothing new for a project that never recorded it", () => {
    expect(lightning({}).state).toBe("unknown");
    expect(text(layout({}), "EL-003")).toContain("Penangkal petir tidak");
    expect(text(layout({}), "EL-001")).toContain("SPD AC tipe II");
  });
});

describe("third inverter type", () => {
  it("shares the modules over all units and lets strings be assigned to it", () => {
    const l = layout({}), one = deriveDesign(l, null).solution!;
    const three = { ...l, electricalConfig: { inverterId: "huawei-sun2000-10ktl-m1", inverterCount: 4, secondaryInverterId: "huawei-sun2000-20ktl-m5", secondaryInverterCount: 1, otherInverters: [{ id: "huawei-sun2000-30ktl-m3", count: 1 }] } };
    const d = deriveDesign(three, null), s = d.solution!, rows = inverterRows(d);
    expect(one.units!.every((u) => u === one.inverter)).toBe(true);
    expect(s.units!.map((u) => u.id)).toContain("huawei-sun2000-30ktl-m3");
    expect(rows.at(-1)!.inverter.id).toBe("huawei-sun2000-30ktl-m3");
    expect(rows.at(-1)!.modules).toBeGreaterThan(0);
    expect(rows.reduce((a, r) => a + r.modules, 0)).toBe(d.modules);
    expect(designLines(d, three).find((x) => x.id === "sync-inv-3")!.quantity).toBe(1);
  });
});

describe("combiner boxes and Y connectors", () => {
  const l = layout({}), auto = deriveDesign(l, null), list = currentStrings(auto, l);
  const eight = list.slice(0, 8).map((x) => ({ ...x, inverter: 0, mppt: 1 }));
  const cfg = (joins: object) => ({ ...l, electricalConfig: { inverterId: auto.solution!.inverter.id, inverterCount: auto.solution!.inverterCount, manualStrings: [...eight, ...list.slice(8)], stringJoins: joins } });
  it("takes eight strings on one input, and puts the box on the SLD and in the BoQ", () => {
    const plain = deriveDesign(cfg({}), null), x = cfg({ "0/1": "box" }), d = deriveDesign(x, null);
    expect(inverterRows(plain)[0].mppt[0].check).toBe("error");
    expect(inverterRows(d)[0].mppt[0].check).toBe("ok");
    expect(text(x, "EL-001")).toContain("XC1 Combiner box, 8 string");
    expect(designLines(d, x).find((q) => q.id === "sync-join-1-1")!.description).toBe("Combiner box DC, 8 masukan");
    expect(inverterRows(d)[0].dcDropPct).toBeCloseTo(inverterRows(plain)[0].dcDropPct, 6);
  });
  it("counts one Y pair less than the strings", () => expect(designLines(deriveDesign(cfg({ "0/1": "y" }), null), cfg({ "0/1": "y" })).find((q) => q.id === "sync-join-1-1")!.quantity).toBe(7));
});
