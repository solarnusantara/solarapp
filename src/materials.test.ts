import { describe, expect, it } from "vitest";
import { clampCapacity, ownSheet, readNumber, type Material } from "./materials";
import { applySheet, dropStale, sheetOf } from "./v2/mountingCatalog";

const material = (kind: string, specs: Record<string, number | string>): Material =>
  ({ id: "m1", kind, manufacturer: "Index", model: "PSEC414800", specs: Object.fromEntries(Object.entries(specs).map(([k, value]) => [k, { value, source: "rel.pdf hal. 3" }])) });

describe("own materials", () => {
  it("reads numbers as typed in Indonesian and refuses the ambiguous ones", () => {
    expect(["1500", "1,5", "1.500,5", "0.79"].map(readNumber)).toEqual([1500, 1.5, 1500.5, 0.79]);
    expect(["1.500", "abc", "-3", ""].map(readNumber)).toEqual([null, null, null, null]);
  });

  it("a rail fills the bar and its weight, names its page, and lapses when a number is typed over", () => {
    const sheet = ownSheet(material("mounting", { mounting_type: "rail", length_mm: 4800, weight_kg_per_m: 0.79 }))!;
    const settings = applySheet({ mounting: { wastePct: 5 } }, "rail", sheet.id, [sheet]);
    expect(settings.mounting).toEqual({ wastePct: 5, railStockM: 4.8, railKgPerM: 0.79 });
    expect(settings.siteData.railSource).toBe("Index PSEC414800, datasheet perusahaan Anda, rel.pdf hal. 3");
    // Found from the design alone: another person opening it has no list of materials yet.
    expect(sheetOf("rail", { settings } as any)?.id).toBe("own:m1");
    expect(dropStale({ ...settings, mounting: { ...settings.mounting, railKgPerM: 1 } }).siteData.railSource).toBeUndefined();
    const back = applySheet(settings, "rail", "");
    expect([back.mounting, back.ownSheets]).toEqual([{ wastePct: 5 }, []]);
  });

  it("offers only what the design has a field for", () => {
    expect(ownSheet(material("mounting", { mounting_type: "l_foot", length_mm: 4800 }))).toBeNull();
    expect(ownSheet(material("mounting", { mounting_type: "rail", length_mm: 200 }))).toBeNull();
    expect(ownSheet(material("cable_tray", { length_mm: 2400 }))?.site).toEqual({ trayLenM: 2.4 });
  });

  it("a breaking load never passes as an allowable one", () => {
    const cap = { uplift_capacity_n: 3963, shear_capacity_n: 1017 };
    expect(clampCapacity(material("clamp", { ...cap, capacity_basis: "allowable" }))).toMatchObject({ warning: "", values: { clampUpliftN: 3963, clampShearN: 1017, clampBasis: "izin" } });
    expect(clampCapacity(material("clamp", { ...cap, capacity_basis: "design" }))?.values.clampBasis).toBe("reduksi");
    const broken = clampCapacity(material("clamp", { ...cap, capacity_basis: "ultimate" }))!;
    expect([broken.values.clampBasis, broken.warning.includes("bukan beban izin")]).toEqual(["", true]);
    expect(clampCapacity(material("clamp", { torque_nm: 14 }))).toBeNull();
  });
});
