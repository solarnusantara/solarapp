import { afterEach, describe, expect, it, vi } from "vitest";
import { completeInverter, fileKind, loadUsedComponents, matchesQuery, missing, rank, searchComponents } from "./catalogSearch";
import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES } from "./pvDatabase";

const item = (id: string, model: string, source: string, w: number | null = 1.134) => ({
  sku: { id, kind: "module", manufacturer: "Longi Solar", model, nameplate_w: 620, width_m: w, height_m: 2.382 }, characterization_id: "c", characterization_source: source, not_modeled_reason: null,
  card: { model_type: "pvsyst", p_nom_w: 620, voc_v: 48.78, isc_a: 16.05, vmp_v: 40.91, imp_a: 15.16, n_cells_series: 72, temp_coeff_pmax_pct_per_c: -0.28, temp_coeff_voc_pct_per_c: -0.254 },
});
const serve = (items: unknown[]) => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => { calls.push(String(u)); return new Response(JSON.stringify(String(u).includes("/skus/") ? (items[0] as any).sku : { items, offset: 0, limit: 40, next_offset: null }), { headers: { "Content-Type": "application/json" } }); }));
  return calls;
};
afterEach(() => { vi.unstubAllGlobals(); for (let i = AUTHENTIC_PV_MODULES.length - 1; i >= 0; i--) if (AUTHENTIC_PV_MODULES[i].id.startsWith("helio:")) AUTHENTIC_PV_MODULES.splice(i, 1); });

describe("catalog search", () => {
  it("matches words in any order, with or without separators", () => {
    const m = AUTHENTIC_PV_MODULES.find((x) => x.id === "longi-lr8-66hgd-620")!;
    for (const q of ["longi 620", "620 longi", "lr866hgd", "LR8-66HGD", "620w"]) expect(matchesQuery(m, q), q).toBe(true);
    expect(matchesQuery(m, "longi 700")).toBe(false);
  });
  it("puts manufacturer files first and items that cannot be placed last", async () => {
    serve([item("a", "LR8-66HGD-620 A", "cec_pvsyst"), item("b", "LR8-66HGD-620 B", "pan"), item("c", "LR8-66HGD-620 C", "pan", null)]);
    const { hits } = await searchComponents("module", "lr8-66hgd 620");
    const rows = rank("module", "lr8-66hgd 620", hits);
    expect(rows[0].id).toBe("helio:b");
    expect(rows.map(fileKind).filter((k) => k !== "CEC").length).toBeGreaterThan(1);
    expect(rows[rows.length - 1].id).toBe("helio:c");
    expect(missing("module", rows[rows.length - 1])).toBeTruthy();
  });
  it("completes an OND inverter from the datasheet of the same model and says so", () => {
    const twin = AUTHENTIC_INVERTERS.find((x) => x.id === "huawei-sun2000-150k-mg0")!;
    const ond = { ...twin, id: "helio:o", totalDcInputs: undefined, ratedPowerKw: 151, sourceRef: "helio — karakterisasi ond" };
    const done = completeInverter(ond);
    expect(missing("inverter", ond)).toBeTruthy();
    expect(missing("inverter", done)).toBeNull();
    expect(done).toMatchObject({ id: "helio:o", ratedPowerKw: 151, totalDcInputs: twin.totalDcInputs });
    expect(done.sourceRef).toContain("dilengkapi dari");
    expect(fileKind(done)).toBe("OND");
  });
  it("loads a component the project uses but this browser has never seen, once", async () => {
    const calls = serve([item("z", "LR8-66HGD-620 Z", "pan")]);
    const doc = { segments: [{ moduleId: "helio:z" }, { moduleId: "helio:z" }, { moduleId: "longi-lr8-66hgd-620" }] };
    loadUsedComponents(doc); loadUsedComponents(doc);
    await vi.waitFor(() => expect(AUTHENTIC_PV_MODULES.some((m) => m.id === "helio:z")).toBe(true));
    expect(calls).toHaveLength(2);
  });
});
