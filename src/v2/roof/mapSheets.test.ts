import { describe, expect, it } from "vitest";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { roof } from "./strength.fixture";
import { percent, strength } from "./strength";

const set = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets;
const words = (l: any, no: string) => set(l).find((s) => s.no === no)!.ents.map((e) => (e.k === "text" ? e.t : "")).join("\n");

describe("map sheets", () => {
  const base = roof(), l = roof({ rules: { edgeM: 1, pathM: 1.2, maxArrayM: 40, source: "uji" }, roofZones: { ...base.settings.roofZones, clampUpliftN: 1000 } });
  it("print the same numbers as the map and Beban struktur", () => {
    const s = strength(deriveDesign(l, null), l), text = words(l, "ST-003");
    for (const r of s.rows) if (r.worst.uplift) expect(text).toContain(percent(r.worst.uplift.ratio));
    expect(words(l, "ST-001")).toContain(Math.round(s.worst.uplift!.demand).toLocaleString("id-ID"));
    expect(text).toContain("Belum disetujui ahli struktur");
  });
  it("list the findings and say it is no approval", () => {
    expect(words(l, "PV-012")).toContain("persetujuan");
    expect(words(l, "PV-012-2")).toContain("LANGGAR");
    expect(words(l, "PV-012-2")).toContain("BELUM ADA DATA");
  });
  it("appear only where there is something to say", () => {
    const bare = roof({ roofZones: {}, rules: {} });
    expect(set(bare).map((s) => s.no)).not.toContain("ST-003");
    expect(set(bare).map((s) => s.no)).not.toContain("PV-012");
  });
});
