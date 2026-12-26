import { describe, expect, it } from "vitest";
import { displacement, findCommands, oneNumber, polar, polarFrom, splitCommand, type Command } from "./commands";
import { middles, snap } from "./draft";

const cmd = (label: string, ...names: string[]): Command => ({ label, names, run: () => undefined });
const list = [cmd("Gambar area", "pl", "l"), cmd("Geser", "m", "move"), cmd("Ukur jarak", "di"), cmd("Sejajarkan modul", "al"), cmd("Isi modul", "h")];

describe("perintah", () => {
  it("nama persis lebih dulu, lalu awalan, lalu kata di label", () => {
    expect(findCommands(list, "m")[0].label).toBe("Geser");
    expect(findCommands(list, "m 2 0")[0].label).toBe("Geser");
    expect(findCommands(list, "modul").map((c) => c.label)).toEqual(["Sejajarkan modul", "Isi modul"]);
    expect(findCommands(list, "")).toHaveLength(5);
    expect(findCommands(list, "xyz")).toEqual([]);
    expect(splitCommand("  M  2,5<90 ")).toEqual({ name: "m", rest: "2,5<90" });
  });
  it("membaca jarak dan sudut", () => {
    expect(polar("12,5<30")).toEqual({ length: 12500, deg: 30 });
    expect([polar("12<"), polar("0<30"), polar("-2<30"), polar("12")]).toEqual([null, null, null, null]);
    expect(polarFrom({ x: 0, y: 0 }, { length: 1000, deg: 90 })).toEqual({ x: 0, y: -1000 });
    expect(polarFrom({ x: 0, y: 0 }, { length: 1000, deg: -90 })).toEqual({ x: 0, y: 1000 });
  });
  it("membaca pergeseran, ke kanan dan ke atas", () => {
    expect(displacement("2,5 0")).toEqual({ x: 2500, y: 0 });
    expect(displacement("-1;0,5")).toEqual({ x: -1000, y: -500 });
    expect(displacement("2<180")).toEqual({ x: -2000, y: 0 });
    expect([displacement("2,5"), displacement("a b"), displacement("")]).toEqual([null, null, null]);
    expect([oneNumber("10,5"), oneNumber("-3"), oneNumber("x"), oneNumber("")]).toEqual([10.5, -3, null, null]);
  });
});

it("menempel ke tengah sisi, tapi sudut tetap didahulukan", () => {
  const box = [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 600 }, { x: 0, y: 600 }], mids = middles(box);
  expect(mids).toContainEqual({ x: 500, y: 0 });
  expect(snap({ x: 520, y: 15 }, { points: [], targets: box, mids, tol: 50 })).toMatchObject({ at: { x: 500, y: 0 }, kind: "mid" });
  expect(snap({ x: 520, y: 15 }, { points: [], targets: [{ x: 540, y: 20 }], mids, tol: 50 }).kind).toBe("corner");
});
