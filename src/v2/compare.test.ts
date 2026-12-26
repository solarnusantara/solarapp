import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project } from "../api";
import { copyName, copyProject, filesIn, layoutFor } from "./copyProject";
import { deriveDesign } from "./design";
import { economics, DEFAULT_ASSUMPTIONS } from "./economics";

const priced = { ...DEFAULT_ASSUMPTIONS, tariffIdr: 1000 };
import { unfair, type Evaluation } from "./evaluate";
import { totalOf } from "./load";
import { sampleBills, sampleLayout, sampleLoad } from "./sample";
import { shadingOf } from "./shading";
import { change } from "./WeatherEffect";

const photo = "photo-0a1b2c3d4e5f", layout = { projectId: "old", settings: { approvals: { layout: {} }, load: { id: "load-00112233445566" }, tilt: 10 }, overlays: [{ dataUrl: `/api/design/projects/old/files/${photo}` }], segments: [] };
const project = { id: "old", name: "Gudang", type: "Rooftop", capacity: 10, status: "Completed", updated: "" } as Project;
afterEach(() => { vi.unstubAllGlobals(); });

describe("copying a project", () => {
  it("finds every stored file and points the copy at its own", () => {
    expect(filesIn(layout)).toEqual(["load-00112233445566", photo]);
    const c = layoutFor(layout, "old", "new");
    expect(c.overlays[0].dataUrl).toBe(`/api/design/projects/new/files/${photo}`);
    expect([c.projectId, c.settings.approvals, c.settings.tilt, layout.settings.approvals]).toEqual(["new", undefined, 10, { layout: {} }]);
  });
  it("names copies without piling up", () => {
    expect(copyName("A", ["A"])).toBe("A, salinan");
    expect(copyName("A, salinan", ["A", "A, salinan"])).toBe("A, salinan 2");
  });
  const server = (fail: string | null) => {
    const calls: string[] = [], json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => {} });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const m = init?.method ?? "GET";
      if (m !== "GET") calls.push(`${m} ${url}`);
      if (fail && `${m} ${url}`.startsWith(fail)) return json({ ok: false }, 500);
      if (url.endsWith("/projects")) return json(m === "POST" ? { ...project, id: "new", name: JSON.parse(String(init!.body)).name } : [project]);
      if (url.endsWith("/layout")) return json(m === "GET" ? layout : { ok: true });
      if (url.includes("/files/")) return m === "GET" ? new Response("{}") : json({ ok: true });
      if (url.endsWith("/boq")) return json(m === "GET" ? [{ id: "1" }] : { ok: true });
      if (url.includes("/economics/")) return json({ ok: true, economics: { capexIdr: 5 } });
      if (url.includes("/calculator/")) return json({ ok: true, calculator: null });
      if (url.includes("/conditions/")) return json({ ok: true, conditions: { soilingFlatPct: 3 } });
      return json({ ok: true });
    });
    return calls;
  };
  it("copies files, layout, BoQ, prices and losses, and never writes to the original", async () => {
    const calls = server(null), made = await copyProject(project, ["Gudang"]);
    expect(made).toMatchObject({ id: "new", name: "Gudang, salinan" });
    expect(calls.filter((c) => c.includes("/old"))).toEqual([]);
    expect(calls.slice(1).sort()).toEqual(["POST /api/design/conditions/new", "POST /api/design/economics/new", "POST /api/design/projects/new/boq", "POST /api/design/projects/new/layout", "PUT /api/design/projects/new/files/load-00112233445566", `PUT /api/design/projects/new/files/${photo}`]);
  });
  it("makes nothing when the original cannot be read", async () => {
    const calls = server("GET /api/design/projects/old/boq");
    await expect(copyProject(project, [])).rejects.toThrow("Belum ada yang disalin");
    expect(calls).toEqual([]);
  });
  it("takes a half copy away again", async () => {
    const calls = server("POST /api/design/projects/new/boq");
    await expect(copyProject(project, [])).rejects.toThrow("dibatalkan");
    expect(calls[calls.length - 1]).toBe("DELETE /api/design/projects/new?undo=true");
  });
});

describe("the example project", () => {
  const l = sampleLayout(), d = deriveDesign(l, null), load = sampleLoad();
  it("has the size in its name, an inverter that fits and shade from the tank", () => {
    expect(d.dcKwp).toBeGreaterThanOrEqual(400);
    expect(d.dcKwp).toBeLessThan(412);
    expect(d.solution?.overallStatus).not.toBe("fail");
    const s = shadingOf(l, d);
    expect(s.state === "ok" && Math.max(...s.planes[0].beam.flat())).toBeGreaterThan(0);
  });
  it("has bills that add up to its load", () => expect(sampleBills(load).months.reduce((a, m) => a + m.kwhTotal, 0)).toBe(totalOf(load.hourly)));
});

describe("comparing", () => {
  const e = (p: object) => ({ design: { coords: { lat: 1, lng: 2 } }, energy: { source: "hourly", weather: "N" }, selfUse: null, assumptions: DEFAULT_ASSUMPTIONS, ...p }) as unknown as Evaluation;
  it("says what else differs than the design", () => {
    expect(unfair([e({}), e({ assumptions: { ...DEFAULT_ASSUMPTIONS, capexIdr: 9 } })])).toEqual([]);
    expect(unfair([e({}), e({ energy: { source: "engine", weather: "P" } })])).toHaveLength(2);
    expect(unfair([e({}), e({ selfUse: {} })])).toHaveLength(1);
    expect(unfair([e({ money: {} }), e({ money: {} })]).join()).toContain("seolah semua energi dipakai sendiri");
    expect(unfair([e({ money: {}, load: {}, selfUse: {} }), e({ money: {}, load: {}, selfUse: {} })])).toEqual([]);
  });
  it("values only what is used on site, and leaves the energy itself alone", () => {
    const all = economics(1000, priced), half = economics(1000, priced, 0.5);
    expect(half.years[0].savings).toBeCloseTo(all.years[0].savings / 2, 9);
    expect(half.years[4].kwh).toBe(all.years[4].kwh);
  });
  it("gives a difference only when there is something to compare with", () => expect([change(110, 100)?.toFixed(6), change(1, undefined), change(undefined, 1)]).toEqual(["10.000000", null, null]));
});
