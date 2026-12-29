import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { wingFor, wingOf, wingRise, wingTurn } from "./wing";

const seg = (azimuth: number, tilt = 20) => ({ id: "a", azimuth, tilt, polygon: [{ x: 0, y: 0 }, { x: 20_000, y: 0 }, { x: 20_000, y: 8_000 }, { x: 0, y: 8_000 }] });
const at = { x: 10_000, y: 4_000 };

describe("a segment as one slope in 3D", () => {
  it.each([[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]])("azimuth %d runs down towards that side", (az, x, z) => {
    const w = wingOf(seg(az), at, 0);
    expect(wingRise(w, 3 * x, 3 * z)).toBeLessThan(wingRise(w, -3 * x, -3 * z));
    expect(wingRise(w, 3 * z, 3 * x)).toBeCloseTo(wingRise(w, -3 * z, -3 * x), 9);
  });
  it("modules lie in the roof, whichever way it faces and however the map is turned", () => {
    for (const az of [0, 37, 90, 200, 315]) for (const north of [0, 25]) {
      const w = wingOf(seg(az), at, north), up = new THREE.Vector3(0, 1, 0).applyQuaternion(wingTurn(w, new THREE.Quaternion()));
      expect(up.y).toBeCloseTo(Math.cos((20 * Math.PI) / 180), 9);
      // Two points on the roof: the line between them is square to the module's normal.
      for (const [x, z] of [[1, 0], [0, 1], [1, -2]]) expect(up.dot(new THREE.Vector3(x, wingRise(w, x, z) - wingRise(w, 0, 0), z))).toBeCloseTo(0, 9);
      expect(up.x).toBeCloseTo(Math.sin(((az + north) * Math.PI) / 180) * Math.sin((20 * Math.PI) / 180), 9);
    }
  });
  it("a flat segment is flat, and a module stays on its own segment", () => {
    const a = wingOf(seg(90, 0), at, 0), b = { ...wingOf(seg(0), at, 0), id: "b" };
    expect(wingRise(a, 5, 1)).toBe(0);
    expect(wingFor([a, b], "b", 0, 0)).toBe(b);
    expect(wingFor([a, b], undefined, 0, 0)).toBe(a);
    expect(wingFor([], "b", 0, 0)).toBeNull();
  });
  it("preserves per-segment wallHeightM when provided", () => {
    const tall = wingOf({ ...seg(180, 2), wallHeightM: 8 }, at, 0);
    const low = wingOf({ ...seg(180, 2), wallHeightM: 4 }, at, 0);
    const def = wingOf(seg(180, 2), at, 0);
    expect(tall.wallHeight).toBe(8);
    expect(low.wallHeight).toBe(4);
    expect(def.wallHeight).toBeUndefined();
  });
});
