import { expect, it } from "vitest";
import { everyPlace, findPlaces, pathOf } from "./places";

const first = (t: string) => findPlaces(t, true)[0]?.label;
it("finds things by their own, CAD and English names", () => {
  expect(first("tangga")).toBe("Tangga akses");
  expect(first("xref")).toBe("Gambar acuan DXF, DWG atau PDF");
  expect(first("title block")).toBe("Kop gambar, logo dan pemeriksa");
  expect(first("ballast")).toBe("Pemberat atap datar");
  expect(first("boq")).toBe("BoQ");
  expect(findPlaces("zzzz", true)).toEqual([]);
});
it("offers project things only inside a project, and names each once", () => {
  expect(findPlaces("tangga", false)).toEqual([]);
  expect(new Set(everyPlace.map((p) => p.label)).size).toBe(everyPlace.length);
  expect(pathOf(everyPlace.find((p) => p.label === "Tangga akses")!)).toBe("Layout › Atap dan modul › Perlengkapan");
});
