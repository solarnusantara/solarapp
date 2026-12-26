import { describe, expect, it } from "vitest";
import { changesOf, compareModules, reasonFor, sameChanges, type Frozen, type Mod , lockAsBuilt, unlessLocked } from "./asBuilt";

const grid = (nx: number, ny: number, dx = 0): Mod[] => Array.from({ length: nx * ny }, (_, i) => ({ x: (i % nx) * 1154 + dx, y: Math.floor(i / nx) * 2402, w: 1134, h: 2382, rot: 0 }));
const flat = (m: Mod[]) => m.flatMap((p) => [p.x, p.y, p.w, p.h, p.rot]);
const base = (m: Mod[], x: Partial<Frozen> = {}): Frozen => ({ module: "A", inverter: "2 × B", stringCable: "6 mm² Cu", acCable: "95 mm² Cu", roofs: { a: { name: "Atap 1", tilt: 10, azimuth: 0, outline: [0, 0, 9000, 0, 9000, 9000], modules: flat(m) } }, keepouts: {}, strings: { S1: [18, 0, 1], S2: [18, 0, 2] }, equipment: { "INV-1": [0, 0] }, ...x });

describe("as-built", () => {
  it("tidak menemukan apa pun pada desain yang sama, juga dengan pembulatan", () => {
    expect(changesOf(base(grid(20, 5)), base(grid(20, 5, 4)))).toEqual([]);
  });
  it("membedakan modul yang dihapus, ditambah dan digeser", () => {
    const d = compareModules(grid(10, 1), [...grid(10, 1).slice(2), { x: 20_000, y: 0, w: 1134, h: 2382, rot: 0 }]);
    expect([d.same.length, d.moved.length, d.gone.length, d.added.length]).toEqual([8, 0, 2, 1]);
    const shift = compareModules(grid(10, 3), grid(10, 3, 300));
    expect([shift.same.length, shift.moved.length, shift.gone.length, shift.added.length]).toEqual([0, 30, 0, 0]);
  });
  it("menulis satu perubahan per atap, dengan angkanya", () => {
    expect(changesOf(base(grid(10, 3)), base(grid(10, 3, 300).slice(1)))[0]).toEqual({ key: "atap:a", subject: "Atap 1", detail: "1 modul dihapus; 29 modul digeser, paling jauh 0,30 m; total 30 menjadi 29" });
  });
  it("menyebut susunan yang bergeser semua sebagai disusun ulang", () => {
    const down = grid(10, 3).map((m) => ({ ...m, y: m.y + 1000 }));
    expect(changesOf(base(grid(10, 3)), base(down.slice(2)))[0].detail).toBe("semua modul disusun ulang; total 30 menjadi 28");
  });
  it("mencatat komponen, string, alat, penghalang dan atap", () => {
    const now = base(grid(2, 1), { inverter: "1 × C", strings: { S1: [17, 0, 1], S3: [18, 0, 2] }, equipment: { "INV-1": [3000, 4000] }, keepouts: { "o-1": { label: "Tangki", box: [0, 0, 1, 1] } } });
    const got = Object.fromEntries(changesOf(base(grid(2, 1)), now).map((c) => [c.key, c.detail]));
    expect(got).toEqual({ inverter: "2 × B menjadi 1 × C", string: "ditambah S3; dihapus S2; jumlah modul berubah: S1 dari 18 ke 17", "alat:INV-1": "dipindah 5,00 m", "area:o-1": "ditambah" });
    expect(changesOf(base(grid(2, 1)), base(grid(2, 1), { roofs: {} }))[0].detail).toBe("atap dihapus, 2 modul");
  });
  it("tidak memakai alasan untuk perubahan yang sudah lain", () => {
    const c = { key: "atap:a", subject: "", detail: "1 modul dihapus" }, r = { "atap:a": { detail: "1 modul dihapus", text: "Talang", by: "", at: "" } };
    expect(reasonFor(c, r)?.text).toBe("Talang"); expect(reasonFor({ ...c, detail: "2 modul dihapus" }, r)).toBeNull();
    expect(sameChanges([c], [c])).toBe(true); expect(sameChanges([c], [])).toBe(false);
  });
  it("membandingkan 20.000 modul yang digeser semua dengan cepat", () => { const t = performance.now(); expect(compareModules(grid(200, 100), grid(200, 100, 200)).moved).toHaveLength(20_000); expect(performance.now() - t).toBeLessThan(2000); });
});

describe("kunci as-built", () => {
  const stamp = { by: "Rani", at: "2026-12-01T00:00:00.000Z" };
  const doc = { asBuilt: { base: {}, rev: "0", ...stamp, done: { ...stamp, changes: [{ key: "modul", subject: "Tipe modul", detail: "a menjadi b" }] } }, asBuiltReasons: { modul: { detail: "a menjadi b", text: "stok", ...stamp } } };
  it("menyalin catatan dan menolak tulisan sesudahnya", () => {
    const locked = lockAsBuilt(doc, stamp);
    expect(locked.asBuilt.locked.reasons.modul.text).toBe("stok");
    expect(unlessLocked((d: any) => ({ ...d, asBuilt: null }))(locked)).toBe(locked);
    expect(lockAsBuilt(locked, { by: "lain", at: stamp.at })).toBe(locked);
  });
  it("hanya yang sudah diselesaikan yang bisa dikunci", () => {
    const open = { asBuilt: { base: {}, rev: "0", ...stamp } };
    expect(lockAsBuilt(open, stamp)).toBe(open);
  });
});
