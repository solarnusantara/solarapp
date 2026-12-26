import { describe, expect, it } from "vitest";
import { deriveDesign } from "./design";
import { rich } from "./cad/layout.fixtures";
import { mountingRows } from "./mountingRows";
import { roofUplift } from "./roofUplift";

const suction = (layout: any) => mountingRows(deriveDesign(layout, null), layout).loads.find((x) => x.item === "Hisap angin di atap")!;
describe("roof suction", () => {
  it("is computed from the same zone coefficients the zone table uses, never reported missing beside them", () => {
    const row = suction(rich());
    // q 0,609 kN/m² times 1,3 to 2,6.
    expect(row.value).toBe("0,792 sampai 1,585");
    expect(row.from).toContain("sudut 2,60");
  });
  it("names the zone that is missing", () => {
    const layout = rich();
    delete layout.settings.roofZones.coef.corner;
    expect(suction(layout)).toMatchObject({ value: null, from: expect.stringContaining("zona sudut belum diisi") });
  });
  it("falls back to the single coefficient of an older project", () => {
    const layout = rich();
    delete layout.settings.roofZones;
    layout.settings.member = { upliftCoef: 1.5 };
    expect(roofUplift(layout, false)).toMatchObject({ from: "single", high: 1.5 });
    expect(suction(layout).value).toBe("0,914");
  });
});
