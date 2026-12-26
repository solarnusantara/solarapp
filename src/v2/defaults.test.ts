import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ELECTRICAL_DEFAULTS } from "../electricalEngine";
import { deriveDesign } from "./design";
import { starterLayout } from "./quickStart";

describe("nilai bawaan kelistrikan", () => {
  it("sama sebelum dan sesudah editor layout menyimpannya", () => {
    const l = starterLayout({ at: { lat: -6.39, lng: 108.34 }, address: "", kwp: 200, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } });
    const picked = { inverterId: "huawei-sun2000-150k-mg0", inverterCount: 1 };
    const before = deriveDesign({ ...l, electricalConfig: picked } as any, null).solution!, after = deriveDesign({ ...l, electricalConfig: { ...picked, ...ELECTRICAL_DEFAULTS } } as any, null).solution!;
    expect([before.tMinC, before.stringVocColdV, before.stringCable.id]).toEqual([after.tMinC, after.stringVocColdV, after.stringCable.id]);
  });
  it("hanya ditulis di satu tempat", () => {
    for (const f of ["PVLayout.tsx", "BOQ.tsx", "EngineeringReport.tsx", "v2/design.ts"]) {
      const s = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      expect(s, f).not.toMatch(/tMinC[^\n]*(?:\?\?|\|\||:)\s*\d/);
      expect(s, f).not.toMatch(/stringCableId[^\n]*"\d+-Cu"/);
    }
  });
});
