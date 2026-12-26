// The client's wind arithmetic against answers the engine gave (POST roof/structural, synthetic roof, two speeds).
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { roof } from "./strength.fixture";
import { roofWind } from "./wind";
import server from "./wind.server.json";

const l = roof({ roofZones: { ...roof().settings.roofZones, sds: 0.6, rp: 2.5, ip: 1, seismicSource: "uji" } }), d = deriveDesign(l, null);

describe("roof wind against the engine", () => {
  for (const s of server) it(`gives the engine's numbers at ${s.speed} m/s`, () => {
    const w = roofWind(l, d, s.speed);
    expect(w.q).toBeCloseTo(s.q, 6);
    expect(w.cs).toBeCloseTo(s.ballast.cs, 6);
    for (const z of s.zones) for (const k of ["uplift", "shear", "down"] as const) expect(w.zones![z.zone as "edge"][k]).toBeCloseTo(z[k], 6);
    // The engine sizes the ballast of a roof by its worst zone: A x SF / g on the corner uplift.
    expect((w.zones!.corner.uplift * s.ballast.area * 1.5) / 9.80665).toBeCloseTo(s.ballast.required, 6);
  });
  it("scales with the speed squared", () => expect(server[1].q / server[0].q).toBeCloseTo((55 / 40) ** 2, 9));
});
