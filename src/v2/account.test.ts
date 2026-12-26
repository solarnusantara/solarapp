import { describe, expect, it } from "vitest";
import { brandOf, projectRole, type Account } from "./account";
import { deckSlides, type DeckContext } from "./DeckPages";
import { elementsOf } from "./DeckElements";
import { deckMeta } from "./deck";

const person = (over: Partial<Account["user"]> = {}, org: Account["org"] = null): Account => ({
  user: { id: "u", name: "Ani", email: "ani@contoh.id", phone: "0811", jobTitle: "", company: null, external: true, emailVerified: true, avatar: null, ...over }, org, role: org && "owner", canWrite: true, canManage: !!org });
const acme = { id: "o", name: "PT Atap Jaya", phone: "021 555", email: "halo@atapjaya.id", website: "atapjaya.id", address: "Jl. Mawar 1\nBandung", about: "Kontraktor PLTS atap.", logo: "/api/design/org/logo?v=1" };
const slides = (brand: DeckContext["brand"]) => deckSlides({ brand, facts: { title: "PLTS Gudang", place: "Bandung", system: "ON GRID", subtitle: "Gudang", electrical: [["Grid", "20 kV"]], specs: [["Module", "10"]], analysis: ["a"], scheme: "EPC", tariff: "" } as any,
  deck: deckMeta(null), docNo: "1", layout: { site: {} } as any, ground: false, modules: 10, dcKwp: 6.2, satellite: null, site: null, view: null, plan: { view: { x: 0, y: 0, w: 1, h: 1 }, modules: [], roofs: [], blocks: [], inverters: [], panels: [], cables: [], rails: [], bonds: [], keepouts: [] } as any, section: null, valueIdr: 1e9 });

describe("the sender of a client document", () => {
  it("is Solar Nusantara for staff only, also before the account is read", () => {
    expect(brandOf(person({ external: false }), true)).toBeNull();
    expect(brandOf(null, false)).toBeNull();
    expect(brandOf(null, true)).toMatchObject({ name: "", logo: null });
    expect(brandOf(person(), true)).toMatchObject({ name: "Ani", phone: "0811" });
    expect(brandOf(person({}, acme), true)).toMatchObject({ name: "PT Atap Jaya", website: "atapjaya.id" });
  });

  it("leaves nothing of Solar Nusantara in the proposal of another company", () => {
    for (const brand of [brandOf(person({}, acme), true), brandOf(person(), true), brandOf(null, true)]) {
      const all = JSON.stringify([...elementsOf(slides(brand)).values()]) + JSON.stringify(slides(brand), (k, v) => (k === "_owner" ? undefined : v));
      expect(all).not.toMatch(/nusantara|sonus|tripower|0821 [78]000|KSO|sembcorp|sharp|pdin|deck\/logo|ISO 9001/i);
    }
    const own = [...elementsOf(slides(brandOf(person({}, acme), true))).values()].map((e) => e.text).join("\n");
    for (const x of ["PT ATAP JAYA", "021 555", "halo@atapjaya.id", "atapjaya.id", "Kontraktor PLTS atap."]) expect(own).toContain(x);
  });

  it("keeps the full house deck for staff", () => {
    const keys = slides(null).map((s) => s.key);
    expect(keys).toEqual(expect.arrayContaining(["profile", "sonushub", "partners", "portfolio-1", "standard", "warranty"]));
    expect(keys).toHaveLength(21);
  });
});

describe("who may close comments and issue", () => {
  it("is decided by the own company for people from outside, and by the staff role for staff", () => {
    expect(projectRole(person(), "viewer", true)).toBe("owner");
    expect(projectRole({ ...person({}, acme), role: "member" }, "viewer", true)).toBe("member");
    expect(projectRole({ ...person({}, acme), role: "viewer", canWrite: false }, "viewer", true)).toBe("viewer");
    expect(projectRole(null, "viewer", true)).toBe("viewer");
    expect(projectRole(person({ external: false }), "engineer", false)).toBe("engineer");
    expect(projectRole(null, "viewer", false)).toBe("viewer");
  });
});
