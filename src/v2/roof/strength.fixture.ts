// A plain flat roof with every structural value given, for the tests of the checks.
import { AUTHENTIC_PV_MODULES } from "../../pvDatabase";

export function roof(over: Record<string, unknown> = {}, cols = 8, rows = 5) {
  const panels = Array.from({ length: cols * rows }, (_, i) => ({ id: i + 1, x: 500 + (i % cols) * 1154, y: 500 + Math.floor(i / cols) * 2400, w: 1134, h: 2382 }));
  const poly = [{ x: 0, y: 0 }, { x: 6000 + cols * 1154, y: 0 }, { x: 6000 + cols * 1154, y: 6000 + rows * 2400 }, { x: 0, y: 6000 + rows * 2400 }];
  const c = { uplift: 1.5, down: 0.5, shear: 0.2 };
  return {
    site: { coordinates: { lat: -6.2, lng: 106.8 }, rotationDeg: 0 },
    segments: [{ id: "a", name: "Atap A", visible: true, polygon: poly, panels, azimuth: 0, tilt: 10, moduleId: AUTHENTIC_PV_MODULES.find((m) => m.weightKg)!.id, moduleWatts: 650, moduleWidth: 1134, moduleHeight: 2382 }],
    obstacles: [],
    settings: {
      system: "Rooftop", survey: { capacityKnM2: 1, roofType: "Metal, bentang lebar" },
      member: { purlinSpacingM: 1.2, purlinSpanM: 6, wCm3: 33, iCm4: 248, eMpa: 200000, limitMpa: 160, deflection: 240 },
      mounting: { railKgPerM: 1.2, supportSpacingM: 1.2, windMs: 40, heightM: 10, exposure: "C" },
      roofZones: { edgeM: 1.5, coef: { interior: c, edge: { ...c, uplift: 2.2 }, corner: { ...c, uplift: 3 } }, coefSource: "uji", windSource: "uji", capacitySource: "uji", clampUpliftN: 2500, clampShearN: 800, clampSource: "uji", clampBasis: "izin", capacityScope: "angin", kzt: 1, sds: 0.3, rp: 2.5, ip: 1, seismicSource: "uji" },
      ...over,
    },
  } as any;
}
