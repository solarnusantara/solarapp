import { afterEach, describe, expect, it, vi } from "vitest";
import { buildingShade, moduleLoss, parapetsOf, rackTables } from "./roof/shade";
import { moduleShade, planeShade, type Blocker } from "./shading";
import { heightAt, roofPlanes } from "../pv/roofPlanes";

/** Roofs beside and behind each other, with slopes, parapets, racks and obstacles. */
function roofs(seed: number) {
  let s = seed;
  const R = (a: number, b: number) => a + ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * (b - a);
  let id = 1;
  const segments = Array.from({ length: 2 + (seed % 5) }, (_, k) => {
    const x = R(0, 70000), y = R(0, 50000), w = R(8000, 30000), h = R(6000, 18000), panels: any[] = [];
    for (let i = 0; i < w / 1200 - 1; i++) for (let j = 0; j < h / 2400 - 1; j++) panels.push({ id: id++, x: x + i * 1160, y: y + j * 2300, w: 1134, h: 2278 });
    return { id: `s${k}`, tilt: k % 3 ? R(3, 30) : 0, azimuth: 90 * Math.floor(R(0, 4)), gap: 20, rowSpacing: k % 2 ? 600 : undefined, polygon: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], parapets: k % 2 ? [900, 0, 1500, 400] : undefined, panels };
  });
  const obstacles = [{ x: R(0, 60000), y: R(0, 40000), w: 2500, h: 2500, heightM: 2 }];
  return { layout: { segments, obstacles, site: { rotationDeg: R(-60, 60) }, settings: { system: "Rooftop" } } as any, obstacles, panels: segments.flatMap((q) => q.panels) };
}

describe("shade by neighbourhood", () => {
  it("is the same as looking at every wall and every roof from every point", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { layout, obstacles, panels } = roofs(seed), planes = roofPlanes(layout, false), all = buildingShade(parapetsOf(layout), rackTables(layout, false), planes)!;
      const everywhere: Blocker = (bearing, tan) => all(bearing, tan), surface = (x: number, y: number) => heightAt(planes, x, y), north = layout.site.rotationDeg;
      const near = moduleShade(panels, obstacles, -7, north, all, surface);
      expect(near).toEqual(moduleShade(panels, obstacles, -7, north, everywhere, surface));
      expect(near.some((v) => v > 0)).toBe(true);
      expect(planeShade(panels, obstacles, -7, north, all, surface)).toEqual(planeShade(panels, obstacles, -7, north, everywhere, surface));
    }
  });
});

// Each test loads the whole calculation anew, which takes seconds on a busy machine.
describe("work beside the page", { timeout: 60000 }, () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  class Fake { static made: Fake[] = []; asked: any[] = []; onmessage: any; onerror: any; constructor() { Fake.made.push(this); } postMessage(m: any) { this.asked.push(m); } terminate() {} answer(value: unknown) { this.onmessage({ data: { n: this.asked[this.asked.length - 1].n, value } }); } }
  const input = (k: number) => ({ args: [null, false, [{ x: k, y: 0, w: 1, h: 1 }], [], -7, 0] }) as any;
  const fresh = async () => { Fake.made = []; vi.resetModules(); vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout })); vi.stubGlobal("Worker", Fake); return import("./calc"); };

  it("lets only the newest request wait, and keeps the lanes apart", async () => {
    const { calc } = await fresh();
    const a = calc("map", "loss", input(1)), b = calc("map", "loss", input(2)), c = calc("map", "loss", input(3)), other = calc("segment", "loss", input(9));
    expect(await b).toBeNull();
    const [map, segment] = Fake.made;
    expect(map.asked).toHaveLength(1);
    map.answer("first"); expect(await a).toBe("first");
    expect(map.asked[1].input).toEqual(input(3));
    map.answer("third"); expect(await c).toBe("third");
    segment.answer("own"); expect(await other).toBe("own");
  });
  it("sends the catalog once, and again after it changed", async () => {
    const { calc } = await fresh(), { upsertHelioCatalog, AUTHENTIC_PV_MODULES } = await import("../pvDatabase");
    void calc("map", "loss", input(1)); const w = Fake.made[0]; w.answer(1);
    void calc("map", "loss", input(2)); w.answer(1);
    upsertHelioCatalog({ modules: [{ ...AUTHENTIC_PV_MODULES[0], id: "helio:x" }] });
    void calc("map", "loss", input(3));
    expect(w.asked.map((m) => !!m.catalog)).toEqual([true, false, true]);
    expect(w.asked[2].catalog.modules.some((m: any) => m.id === "helio:x")).toBe(true);
  });
  it("does the work on the page when the worker cannot start", async () => {
    const { calc } = await fresh(), { layout, obstacles, panels } = roofs(3);
    const got = calc("map", "loss", { args: [layout, false, panels, obstacles, -7, 0] });
    Fake.made[0].onerror();
    expect(await got).toEqual(moduleLoss(layout, false, panels, obstacles, -7, 0));
    await calc("map", "loss", input(1));
    expect(Fake.made).toHaveLength(1);
  });
  it("gives the same limits in the worker as on the page, through a copy of the document", async () => {
    const { layout, panels } = roofs(4), doc = { ...layout, panels } as any, project = { id: "p", name: "p", latitude: -7, longitude: 112 } as any;
    const { JOBS } = await import("./calcJobs"), page = JOBS.checks({ layout: doc, project });
    expect(page.length).toBeGreaterThan(0);
    const said: any[] = [];
    vi.resetModules(); vi.stubGlobal("self", { postMessage: (m: unknown) => said.push(structuredClone(m)) });
    await import("./calc.worker");
    (self as any).onmessage({ data: structuredClone({ n: 1, kind: "checks", input: { layout: doc, project } }) });
    expect(said[0]).toEqual({ n: 1, value: page });
  });
});
