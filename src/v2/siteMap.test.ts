import { describe, expect, it } from "vitest";
import { deriveDesign } from "./design";
import { drawingSet } from "./cad/set";
import { rich } from "./cad/layout.fixtures";
import { overlaps } from "./cad/sheetCheck";
import { tightW } from "./cad/pen";
import { roofOnMap } from "./roofMap";
import { ATTRIBUTION, SITE_LAYERS, clipLine, mapFrame, osmObjects, osmQuery, withSite } from "./siteMap";

const at = { lat: -6.3, lng: 107.15 }, project = { site_latitude: at.lat, site_longitude: at.lng, latitude: at.lat, longitude: at.lng, lat: at.lat, lng: at.lng } as never;
const located = (): any => { const l = rich(); return { ...l, site: { ...(l as any).site, coordinates: at, rotationDeg: 20 } }; };
const way = (id: number, tags: object, pts: Array<[number, number]>) => ({ type: "way", id, tags, geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
const answer = { elements: [
  way(1, { highway: "service", name: "Jalan Contoh" }, [[-6.30055, 107.148], [-6.30055, 107.152]]),
  way(2, { building: "yes" }, [[-6.2996, 107.1502], [-6.2996, 107.1504], [-6.2998, 107.1504], [-6.2996, 107.1502]]),
  { type: "node", id: 3, lat: -6.3005, lon: 107.1501, tags: { barrier: "gate" } },
] };
const site = (layout: any) => drawingSet({ design: deriveDesign(layout, project), layout, project })!.sheets;
const text = (s: ReturnType<typeof site>[number]) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : [])).join("\n");

describe("what stands around the site", () => {
  it("asks with coordinates and nothing else", () => {
    expect(osmQuery(at)).toBe('[out:json][timeout:25];(way["highway"](around:100,-6.300000,107.150000);way["building"](around:100,-6.300000,107.150000);node["entrance"](around:100,-6.300000,107.150000);node["barrier"="gate"](around:100,-6.300000,107.150000););out geom;');
  });
  it("puts map positions where the roof map would read them back", () => {
    const layout = located(), frame = mapFrame(layout, at), p = frame.toCanvas(-6.3002, 107.1503);
    const back = roofOnMap({ ...layout, segments: [{ id: "a", polygon: [p, { x: p.x + 1000, y: p.y }, { x: p.x, y: p.y + 1000 }] }] }).shapes[0].path[0];
    expect(back.lat).toBeCloseTo(-6.3002, 6); expect(back.lng).toBeCloseTo(107.1503, 6);
  });
  it("cuts a line to the window", () => {
    expect(clipLine([{ x: -10, y: 5 }, { x: 20, y: 5 }], { x: 0, y: 0, w: 10, h: 10 })).toEqual([[{ x: 0, y: 5 }, { x: 10, y: 5 }]]);
    expect(clipLine([{ x: -10, y: 50 }, { x: 20, y: 50 }], { x: 0, y: 0, w: 10, h: 10 })).toEqual([]);
  });
  it("replaces what was fetched before and keeps what a person drew", () => {
    const mine = { id: "m", layer: "0", t: "line" as const, pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }] };
    const made = osmObjects(answer, mapFrame(located(), at)), once = withSite({ drawObjects: { m: mine } } as any, made), twice = withSite(once, made);
    expect(Object.keys(twice.drawObjects!).sort()).toEqual(["m", "osm-n3", "osm-w1", "osm-w2"]);
    expect(Object.keys(withSite(twice, []).drawObjects!)).toEqual(["m"]);
  });
  it("prints them with the attribution on the site sheet, and nowhere on the roof plans", () => {
    const layout = withSite(located(), osmObjects(answer, mapFrame(located(), at))), sheets = site(layout), gn = sheets.find((s) => s.no === "GN-003")!;
    for (const word of [ATTRIBUTION, "Jalan Contoh", "Gerbang", "Gedung sekitar"]) expect(text(gn)).toContain(word);
    expect(gn.missing.map((m) => m.text).join()).not.toMatch(/Jalan di sekitar|akses/);
    for (const s of sheets.filter((s) => s.no !== "GN-003")) expect(text(s)).not.toContain("Jalan Contoh");
    expect(sheets.find((s) => s.no === "PV-001")!.scale).toBe(site(located()).find((s) => s.no === "PV-001")!.scale);
    expect(overlaps(gn.ents, tightW)).toEqual([]);
  }, 60000);
  it("takes what was drawn by hand on a layer of that name, without attribution", () => {
    const layout: any = { ...located(), drawLayers: { s: { ...SITE_LAYERS.road, id: "s", name: "JALAN" } }, drawObjects: { r: { id: "r", layer: "s", t: "line", pts: [{ x: -5000, y: 40000 }, { x: 70000, y: 40000 }] } } };
    const gn = site(layout).find((s) => s.no === "GN-003")!;
    expect(gn.missing.map((m) => m.text).join()).not.toMatch(/Jalan di sekitar/);
    expect(text(gn)).not.toContain(ATTRIBUTION);
    expect(gn.ents.some((e) => e.k === "line" && e.l === "GAMBAR_SUMBU")).toBe(true);
  }, 60000);
});
