import { expect, it } from "vitest";
import { provisional } from "./BoqScreen";

it("colours a quantity only while it rests on something unsettled", () => {
  for (const from of ["Saran otomatis, belum dipilih", "Tebakan dari ukuran dan daya, tipe belum dipilih", "Asumsi tiap 1,4 m, isi di Struktur", "2 jalur inverter, posisi panel AC otomatis"]) expect(provisional({ quantity: 2, from })).toBe(true);
  expect(provisional({ quantity: null, from: "Isi data tiang" })).toBe(true);
  for (const from of ["Layout, 2 segmen", "2 per string", "Listrik, Proteksi", "Diisi manual"]) expect(provisional({ quantity: 2, from })).toBe(false);
});
