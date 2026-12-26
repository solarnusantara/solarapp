import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { drawingSet } from "./cad/set";
import { deriveDesign } from "./design";
import { inverterRows, protection } from "./electrical";
import { lightning } from "./lightning";
import { starterLayout } from "./quickStart";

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
