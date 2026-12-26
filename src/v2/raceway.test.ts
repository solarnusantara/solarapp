import { describe, expect, it } from "vitest";
import { designLines } from "./boq";
import { cableList } from "./cad/cables";
import { deriveDesign } from "./design";
import { conduits, racewayLines, sizeList, trayProposal } from "./raceway";
import { starterLayout } from "./quickStart";

const layout = (siteData: object) => {
  const l = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp: 100, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any;
  return { ...l, roofLines: [{ id: "t", kind: "tray", points: [{ x: 4000, y: 4000 }, { x: 46000, y: 4000 }, { x: 46000, y: 30000 }] }], settings: { ...l.settings, siteData } };
};
const derive = (site: object) => { const l = layout(site); return { l, d: deriveDesign(l, null) }; };

describe("tray and conduit sizes", () => {
  it("reads a list of sizes as typed", () => expect(sizeList("200, 100; 300  50,8")).toEqual([50.8, 100, 200, 300]));
  it("changes nothing until a limit or a size list is given", () => {
    const { l, d } = derive({ trayHmm: 50, trayFillPct: 40 }), lines = designLines(d, l);
    expect(racewayLines(lines, d, l)).toBe(lines);
  });
  it("picks the smallest tray and conduit that stay within the limit, and counts them in the bill", () => {
    const { l, d } = derive({ trayHmm: 50, trayFillPct: 40, traySizes: "50 100 200 300 600", conduitFillPct: 40, conduitSizes: "16 21 27 35 41 53 63 78 100 150" });
    const list = cableList(d), tray = trayProposal(d, l, list)!, pipes = conduits(d.site, list), dc = pipes.find((c) => c.side === "DC")!;
    expect(tray.pickMm).toBeGreaterThanOrEqual(tray.needMm);
    expect(dc.pickMm).toBeGreaterThanOrEqual(dc.needMm!);
    const lines = designLines(d, l);
    expect(lines.find((x) => x.id === "sync-conduit-dc")!.quantity).toBe(Math.ceil(dc.lengthM));
    expect(lines.some((x) => x.id === "sync-conduit")).toBe(false);
  });
  it("says nothing about sizes on an empty layout", () => { const d = deriveDesign(null, null); expect(conduits(d.site, cableList(d))).toEqual([]); });
});
