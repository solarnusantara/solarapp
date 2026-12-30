import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { addMountingParts } from "./building3d";
import { generatePanelsForSegment } from "../../PVLayout";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { eavesOf } from "./eaves";
import { ladderNear, ladderSpots, laddersOf, putLadder } from "./ladder";

const polygon = [{ x: 0, y: 0 }, { x: 30000, y: 0 }, { x: 30000, y: 18000 }, { x: 0, y: 18000 }];
const seg: any = { id: "a", name: "A", polygon, orientation: "landscape", tilt: 10, azimuth: 0, gap: 20, setback: 500, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, panels: [], visible: true };
seg.panels = generatePanelsForSegment(seg).map((p, i) => ({ ...p, id: i + 1 }));
const doc = (settings: object = {}): any => ({ segments: [seg], site: { coordinates: { lat: -6, lng: 107 } }, settings: { mounting: { supportSpacingM: 1.5 }, ...settings } });
const set = (l: any) => drawingSet({ design: deriveDesign(l, null), layout: l, project: null })!.sheets;
const words = (l: any, no: string) => set(l).find((s) => s.no === no)?.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ") ?? "";
const high = doc({ building: { eaveM: 8, ridgeM: 10, gutterM: 7.8 } });

describe("ridge, gutter and elevations", () => {
  it("draws ridge and gutter only once their heights are entered", () => {
    expect(eavesOf(doc())).toEqual([]);
    expect(eavesOf(high).map((e) => e.label).sort()).toEqual(["Nok", "Talang"]);
    expect(words(high, "PV-001")).toContain("Talang");
  });
  it("adds two elevations when the eave height is known", () => {
    expect(set(doc()).some((s) => s.no === "PV-011")).toBe(false);
    expect(words(high, "PV-011")).toContain("TAMPAK SAMPING");
    expect(words(high, "PV-011")).toContain("tinggi lisplang 8000");
  });
});

describe("every rail has its distance in a table", () => {
  it("lists them instead of a paragraph", () => {
    expect(words(doc(), "PV-003-A")).not.toContain("Jarak tiap rel: ");
    const table = words(doc(), "PV-003-A-2");
    expect(table).toContain("Dari tepi");
    expect(table).toContain("R10");
  });
});

describe("ladders", () => {
  it("cannot stand on top of each other", () => {
    const one = putLadder(doc(), { x: 15000, y: 18000 }, "l1");
    expect(ladderNear(one, { x: 15100, y: 18000 })).toBe(true);
    expect(putLadder(one, { x: 15100, y: 18000 }, "l2")).toBe(one);
    expect(laddersOf(putLadder(one, { x: 2000, y: 18000 }, "l2"))).toHaveLength(2);
  });
  it("can be placed from the panel, at the middle of a named side, and is drawn from the side", () => {
    const spots = ladderSpots(doc());
    expect(spots.map((s) => s.label).join()).toContain("sisi bawah");
    expect(words(putLadder(doc({ ladder: { type: "cage" } }), spots[0], "l1"), "PV-009")).toContain("POTONGAN SAMPING");
  });
});

describe("inverter elevation and 3D parts", () => {
  it("prints the clearances that were entered", () => {
    const text = words(doc({ siteData: { invSideMm: 150, invTopMm: 400, invBottomMm: 350, invMountMm: 900, invTiltDeg: 10, invWall: "Rangka hollow" } }), "CV-001");
    expect(text).toContain("samping 150, atas 400, bawah 350");
  });
  it("adds rails and ladders to the 3D scene", () => {
    const l = putLadder(doc(), { x: 15000, y: 18000 }, "l1"), scene = new THREE.Scene();
    addMountingParts(scene, l, (p) => ({ x: p.x / 1000, z: p.y / 1000 }), () => 8, 0x888888);
    const parts = scene.children as THREE.InstancedMesh[];
    expect(parts.reduce((n, m) => n + m.count, 0)).toBeGreaterThan(20);
    // However many bars there are, the graphics card is asked once.
    expect(parts).toHaveLength(1);
  });
});
