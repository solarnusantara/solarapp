import { describe, expect, it } from "vitest";
import { siteCoords } from "./design";
import { layoutDxf } from "./drawings";
import { parseDxf, stemOf } from "./dxf";

const file = (entities: string, before = "") => `0|SECTION|2|HEADER|9|$INSUNITS|70|6|0|ENDSEC|${before}0|SECTION|2|ENTITIES|${entities}0|ENDSEC|0|EOF`.split("|").join("\n");

describe("reading a DXF", () => {
  it("knows the unit and the size", () => {
    const d = parseDxf(file("0|LINE|8|ATAP|10|0|20|0|11|60|21|0|0|LINE|8|ATAP|10|60|20|0|11|60|21|40|"));
    expect(d.mmPerUnit).toBe(1000);
    expect(d.box).toEqual({ x: 0, y: 0, w: 60, h: 40 });
    expect(d.paths).toHaveLength(2);
  });
  it("says so when the file names no unit", () => expect(parseDxf("0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n5\n21\n5\n0\nENDSEC\n0\nEOF").mmPerUnit).toBeNull());
  it("follows a bulge around a half circle", () => {
    const d = parseDxf(file("0|LWPOLYLINE|8|A|90|2|70|0|10|0|20|0|42|1|10|10|20|0|"));
    expect(d.box.h).toBeCloseTo(5, 6);
    expect(d.box.y).toBeCloseTo(-5, 6);
  });
  it("places blocks with base point, scale and rotation", () => {
    const blocks = "0|SECTION|2|BLOCKS|0|BLOCK|8|0|2|MOD|70|0|10|1|20|0|0|LINE|8|0|10|1|20|0|11|3|21|0|0|ENDBLK|0|ENDSEC|";
    const d = parseDxf(file("0|INSERT|8|SKYLIGHT|2|MOD|10|10|20|10|41|2|42|2|50|90|0|LINE|8|A|10|0|20|0|11|1|21|1|", blocks));
    const [a, b] = d.paths[0].pts;
    expect(a[0]).toBeCloseTo(10); expect(a[1]).toBeCloseTo(10);
    expect(b[0]).toBeCloseTo(10); expect(b[1]).toBeCloseTo(14);
    expect(d.paths[0].layer).toBe("SKYLIGHT");
  });
  it("leaves out hidden layers and paper space, and counts what it cannot draw", () => {
    const layers = "0|SECTION|2|TABLES|0|TABLE|2|LAYER|0|LAYER|2|MATI|70|0|62|-7|0|LAYER|2|BEKU|70|1|62|7|0|ENDTAB|0|ENDSEC|";
    const d = parseDxf(file("0|LINE|8|BEKU|10|0|20|0|11|777|21|777|0|LINE|8|MATI|10|0|20|0|11|999|21|999|0|LINE|8|A|67|1|10|0|20|0|11|888|21|888|0|SPLINE|8|A|0|LINE|8|A|10|0|20|0|11|1|21|1|", layers));
    expect(d.box.w).toBe(1);
    expect(d.skipped).toEqual({ SPLINE: 1 });
  });
  it("refuses a file without line work", () => expect(() => parseDxf(file("0|TEXT|8|A|10|0|20|0|1|halo|"))).toThrow(/Tidak ada garis/));
});

describe("the layout as DXF", () => {
  const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  const text = layoutDxf({
    modules: [{ x: 1000, y: 1000, w: 2278, h: 1134 }], areas: [{ name: "Segmen A", pts: box(700, 700, 9000, 5000), modules: 1 }], site: box(0, 0, 65000, 34000),
    obstacles: [{ x: 5000, y: 5000, w: 1000, h: 2000, label: "AC", heightM: 1.5 }, { x: 0, y: 0, w: 1, h: 1, visible: false }], walkways: [{ x: 0, y: 9000, w: 9000, h: 600 }],
  });
  it("reads back at the same size, north up", () => {
    const d = parseDxf(text), of = (l: string) => d.paths.filter((p) => p.layer === l);
    expect(d.box).toEqual({ x: 0, y: -34000, w: 65000, h: 34000 });
    expect(of("PV_MODUL")[0].pts[0]).toEqual([1000, -1000]);
    expect(["BATAS_AREA", "SEGMEN", "PV_MODUL", "PENGHALANG", "JALUR_JALAN"].map((l) => of(l).length)).toEqual([1, 1, 1, 1, 1]);
  });
  it("names the obstacle height and the unit", () => { expect(text).toContain("AC, tinggi 1.5 m"); expect(text).toContain("1 unit = 1 mm"); });
});

describe("where the project is", () => {
  const medan = { lat: 3.5952, lng: 98.6722 } as any;
  it("stays with the project when the layout has no point", () => expect(siteCoords({ site: { address: "" } } as any, medan)).toEqual({ lat: 3.5952, lng: 98.6722 }));
});

describe("drawings that refer to other files", () => {
  const dxf = (body: string) => body.split("|").join("\n");
  const host = dxf("0|SECTION|2|HEADER|9|$INSUNITS|70|4|0|ENDSEC|0|SECTION|2|BLOCKS|0|BLOCK|2|STR|70|4|10|0|20|0|1|..\\konsultan\\Struktur.dwg|0|ENDBLK|0|ENDSEC|0|SECTION|2|ENTITIES|0|LINE|8|A|10|0|20|0|11|1000|21|900|0|INSERT|8|0|2|STR|10|500|20|500|0|ENDSEC|0|EOF|");
  const other = dxf("0|SECTION|2|HEADER|9|$INSUNITS|70|6|0|ENDSEC|0|SECTION|2|ENTITIES|0|LINE|8|KOLOM|10|0|20|0|11|0|21|2|0|ENDSEC|0|EOF|");

  it("names the file that is missing", () => expect(parseDxf(host).absent).toEqual(["Struktur.dwg"]));

  it("draws it in place when given, in its own units and on layers of its own", () => {
    const d = parseDxf(host, new Map([[stemOf("struktur.DXF"), other]]));
    expect(d.absent).toEqual([]);
    expect(d.paths[1]).toMatchObject({ layer: "STR|KOLOM", pts: [[500, 500], [500, 2500]] });
  });

  it("stops at a file that refers to itself", () => expect(parseDxf(host, new Map([["struktur", host]])).absent).toEqual(["Struktur.dwg"]));
});
