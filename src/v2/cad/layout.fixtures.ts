// Made-up projects that together put every kind of sheet in the set. Used by the tests only.
import { generatePanelsForSegment, type FieldSegment } from "../../PVLayout";
import { starterLayout } from "../quickStart";

const seg = (name: string, x: number, y: number, w: number, h: number, more: Partial<FieldSegment> = {}): FieldSegment => {
  const s = { id: `seg-${name}`, name, color: "#fff", polygon: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], orientation: "portrait", tilt: 10, azimuth: 0, gap: 20, setback: 300, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true, slopeNorth: 0, ...more } as FieldSegment;
  return { ...s, panels: generatePanelsForSegment(s) };
};
const numbered = (segments: FieldSegment[]) => { let id = 0; return segments.map((s) => ({ ...s, panels: s.panels.map((p) => ({ ...p, id: ++id })) })); };

/** Two roofs, one of them turned to the east. */
export const standard = (): any => ({ settings: { system: "Rooftop", areaWidth: 90000, areaHeight: 60000 }, segments: numbered([seg("A", 5000, 5000, 56000, 15000, { azimuth: 90, tilt: 30 }), seg("B", 42000, 22000, 17000, 9000)]) });

const SITE = { iscKa: 25, trafoKva: 1000, trafoUkPct: 5, lvmdpMainA: 1600, lvmdpBusA: 1600, lvmdpM: 45, earthing: "TN-S", dcIsolator: "Bawaan inverter", dcSpd: "Bawaan inverter, tipe II", dropRoute: "Dinding selatan", trayWmm: 300, trayHmm: 50, trayFillPct: 40, outsideTray: "Dalam konduit PVC", conduit: "32 mm", electrode: "Sisi selatan", peRoute: "Satu tray dengan kabel DC", earthRods: 3, earthMm2: 50, purlinDir: "Melintang lereng", purlinPitchMm: 1500, purlinFirstMm: 300, endOverhangMm: 50, cantileverPct: 33, maxRailM: 15, breakGapMm: 30, spliceClearMm: 100, railSource: "Manual uji", clampMinMm: 300, clampMaxMm: 400, midTorqueNm: 16, endTorqueNm: 16, standOffMm: 120, parapetMm: 900, frameSource: "Manual uji", lps: "Tidak ada" };
const coef = (uplift: number) => ({ down: 0.5, shear: 0.2, uplift });
/** A long industrial roof with everything the mounting, safety and hand-over sheets can show. */
export const rich = (): any => ({
  paper: "A3",
  settings: {
    system: "Rooftop", areaWidth: 61200, areaHeight: 31200,
    survey: { roofType: "Metal, bentang lebar", heightM: 8, capacityKnM2: 0.25, lvmdp: "Ruang panel", supplyKva: 1100, supply: "400 V, 3 fase" },
    mounting: { supportSpacingM: 1.4, railKgPerM: 0.9, windMs: 35, heightM: 8, exposure: "C" },
    siteData: SITE, building: { ridgeM: 10.65, gutterM: 7.8 },
    rules: { edgeM: 0.5, pathM: 0.6, maxArrayM: 30, fallM: 2, parapetSafeMm: 1100, padEdgeM: 1 },
    ballast: { per: { interior: 4, corner: 2, edge: 3 }, pad: "Karet EPDM 10 mm" },
    roofZones: { ballastKg: 20, edgeSpacingM: 1, cornerSpacingM: 0.7, spacingSource: "Ahli uji", coef: { interior: coef(1.3), edge: coef(1.8), corner: coef(2.6) }, edgeM: 1.5, coefSource: "Ahli uji", windSource: "Peta uji", clampUpliftN: 1500, clampShearN: 800, clampSource: "Datasheet uji", capacitySource: "Ahli uji", friction: 0.5, safety: 1.5 },
    ladder: { widthMm: 400, rungMm: 300, topMm: 1100, type: "rail" },
    members: { column: "SHS 40x40x2", footingL: 400 },
  },
  segments: numbered([
    seg("A", 600, 600, 60000, 15000, { moduleWidth: 2278, parapets: [900, 900, 900, 900] } as never),
    seg("B", 600, 15800, 60000, 15000, { tilt: 12, parapets: [900, 900, 900, 900] } as never),
  ]),
  electricalConfig: { mdpPin: { x: 46000, y: 32500, userDragged: true } },
  obstacles: [{ id: 1, x: 34949, y: 7979, w: 1204, h: 1205, heightM: 1.04, label: "Ventilasi", visible: true }],
  sitePins: [{ id: "p1", kind: "access", x: 2000, y: 31000, note: "Gerbang" }, { id: "p2", kind: "road", x: 30000, y: 36000, note: "Jalan lingkungan" }],
});

const small = (site: object) => { const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp: 100, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any; return { ...l, settings: { ...l.settings, siteData: site } }; };
export const optimiser = () => small({ mlpe: "Optimiser", optPer: 2, optInVmax: 125, optInImax: 20, optInPmax: 1300, optOutImax: 18, optStringV: 750, optMin: 4, optMax: 30, optStringPmax: 20000, optModel: "Uji O2" });
export const micro = () => small({ mlpe: "Mikroinverter", microPer: 2, microInVmax: 65, microInImax: 25, microInPmax: 700, microW: 1000, microA: 4.35, microVac: 230, microBranchMax: 5, microTrunkMm2: 4, microGrid: "3 fasa" });
