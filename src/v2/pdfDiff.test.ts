import { describe, expect, it } from "vitest";
import { diffInk } from "./pdfDiff";

const page = (w: number, h: number, dots: Array<[number, number]>) => {
  const d = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y] of dots) d.set([0, 0, 0, 255], (y * w + x) * 4);
  return d;
};
const at = (d: Uint8ClampedArray, w: number, x: number, y: number) => [...d.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)];

describe("comparing two pages", () => {
  it("marks what only one side has and forgives a pixel of offset", () => {
    const got = diffInk(page(20, 10, [[2, 2], [10, 5]]), page(20, 10, [[3, 2], [17, 7]]), 20, 10);
    expect([got.onlyA, got.onlyB]).toEqual([1, 1]);
    expect(at(got.out, 20, 10, 5)).toEqual([214, 40, 40]);
    expect(at(got.out, 20, 17, 7)).toEqual([23, 92, 211]);
    expect(at(got.out, 20, 2, 2)).toEqual([150, 150, 150]);
    expect(at(got.out, 20, 0, 9)).toEqual([255, 255, 255]);
  });

  it("finds nothing between a page and itself", () => {
    const p = page(8, 8, [[0, 0], [7, 7], [4, 3]]), got = diffInk(p, p, 8, 8);
    expect([got.onlyA, got.onlyB]).toEqual([0, 0]);
  });
});
