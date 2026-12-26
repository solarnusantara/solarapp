import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { deadLoad } from "./deadLoad";
import { CHECK_LABEL, percent, strength, strengthFails, verdict, type Checks } from "./strength";
import { roof } from "./strength.fixture";
import { roofWind } from "./wind";
import { signKey, zoneLines } from "./zoneCheck";

const G = 9.80665;
/** Worked by hand from ASCE 7-16 table 26.10-1 and the fixture's coefficients, independently of this code: Pa. */
const HAND = { q: 834.4578, up: { interior: 1251.6867, edge: 1835.8072, corner: 2503.3735 }, down: 417.2289, shear: 166.8916 };
/** The same at 36 m/s, 8 m, exposure B: total mass per module of 1,134 × 2,382 m, SF 1, µ 0,5, dead weight 126,0566 Pa added back. */
const HAND_FLAT = { area: 1.134 * 2.382, corner: 391.7376 + (126.0566 * 1.134 * 2.382) / G };

const of = (l: ReturnType<typeof roof>, speed?: number) => strength(deriveDesign(l, null), l, speed);
const base = roof().settings;
const zones = (p: object) => ({ roofZones: { ...base.roofZones, ...p } });
const arrayPa = (l: ReturnType<typeof roof>) => { const p = deadLoad(deriveDesign(l, null), l).parts[0]; return ((p.knownKg - (p.ballast?.kg ?? 0)) * G) / p.areaM2; };

describe("strength", () => {
  const layout = roof(), s = of(layout);

  it("passes a roof with every value given", () => {
    expect(s.gaps).toEqual([]);
    expect(s.over).toBe(0);
    expect(s.modules).toHaveLength(40);
    expect(s.modules.every((m) => m.state === "ok")).toBe(true);
    // Two rails share the depth of a row, so the shares add up to the modules and the joints between them.
    expect(s.feet.reduce((n, f) => n + f.area, 0)).toBeCloseTo(5 * (8 * 1.134 + 7 * 0.02) * 2.382, 6);
  });

  it("nets the dead load out of the uplift with the combination the clamp capacity was given for", () => {
    const own = arrayPa(layout), w = roofWind(layout, deriveDesign(layout, null));
    expect(w.q).toBeCloseTo(HAND.q, 3);
    for (const [basis, fw, fd] of [["izin", 0.6, 0.6], ["reduksi", 1, 0.9]] as const) for (const f of of(roof(zones({ clampBasis: basis }))).feet) {
      expect(f.uplift! / f.area + fd * own).toBeCloseTo(fw * HAND.up[f.zone], 3);
      expect(f.shear! / f.area).toBeCloseTo(fw * HAND.shear, 3);
    }
  });

  it("adds the downward wind to the dead load against the roof capacity", () => {
    const m = s.modules[0].checks.down as { item: { demand: number } };
    expect(m.item.demand).toBeCloseTo((arrayPa(layout) + 0.6 * HAND.down) / 1000, 6);
    // A figure given for dead load alone proves a pass only while both together stay under it, and is never called over.
    const small = roof({ ...zones({ capacityScope: "mati" }), survey: { capacityKnM2: 0.3, roofType: "Metal, bentang lebar" } });
    expect(of(small).over).toBe(0);
    expect(of(small).gaps.map((g) => g.key)).toContain("windDown");
    expect(of(roof({ ...zones({ capacityScope: "mati" }) })).modules[0].state).toBe("ok");
  });

  it("adds the needs of uplift and sliding: SF × A × (U + S/µ) / g, the array's own weight credited", () => {
    const l = roof({ mounting: { ...base.mounting, windMs: 36, heightM: 8, exposure: "B" }, survey: { capacityKnM2: 30, roofType: "Dak beton" }, ...zones({ ballastKg: 500, friction: 0.5, safety: 1, ballastSource: "uji", blocks: { a: 40 }, sds: 0.001, rp: 12, ip: 1, seismicSource: "uji" }) });
    l.segments[0].tilt = 0;
    const got = of(l), it = got.modules[0].items.find((x) => x.check === "ballast")!, own = (arrayPa(l) * HAND_FLAT.area) / G;
    const cs = roofWind(l, deriveDesign(l, null)).cs!;
    // The hand figure is without an earthquake; the smallest one that can be entered only takes a little friction away.
    expect(it.demand + own).toBeGreaterThanOrEqual(HAND_FLAT.corner - 0.01);
    expect(it.demand + own).toBeCloseTo(HAND_FLAT.corner * (1 + (0.4 / 3.4) * (cs / (0.5 - cs))), 1);
  });

  it("judges the dead load under the heaviest support, not only the average", () => {
    const l = roof({ survey: { capacityKnM2: 1.2, roofType: "Dak beton" }, ballast: { per: { interior: 0, edge: 0, corner: 12 } }, ...zones({ ballastKg: 20, friction: 0.5, safety: 1, ballastSource: "uji", sds: 0.3, rp: 2.5, ip: 1, seismicSource: "uji", clampUpliftN: 1e6, clampShearN: 1e6 }) });
    l.segments[0].panels = l.segments[0].panels.map((p: any) => ({ ...p, x: p.x - 400, y: p.y - 400 }));
    const got = of(l), local = Math.max(...got.feet.map((f) => (arrayPa(l) + ((f.blocks ?? 0) * 20 * G) / f.area) / 1000));
    expect(deadLoad(deriveDesign(l, null), l).parts[0].knownKnM2).toBeLessThan(1.2);
    expect(got.worst.dead!.demand).toBeCloseTo(local * Math.cos(0), 6);
    expect(got.over).toBeGreaterThan(0);
    expect(zoneLines(deriveDesign(l, null), l).join(" ")).toContain("di bawah satu dudukan");
  });

  it("puts twice the load on a purlin when the supports skip every second one", () => {
    const at = (pitch: number) => of(roof({ member: { ...base.member, purlinSpacingM: pitch } })).purlin!;
    // 1,2 m between supports: purlins at 0,6 m carry the same as purlins at 1,2 m.
    expect(at(0.6).line).toBeCloseTo(at(1.2).line, 9);
    expect(at(2.4).line).toBeCloseTo(2 * at(1.2).line, 9);
    expect(of(roof({ member: { purlinSpacingM: 1.2, purlinSpanM: 6 } })).modules.every((m) => m.state === "missing")).toBe(true);
  });

  it("takes the worst check of a module, and follows the square of a tried wind speed", () => {
    const fast = of(layout, 60);
    for (const [i, m] of fast.modules.entries()) {
      const dead = (x: typeof m) => x.items.find((y) => y.check === "dead")!.demand;
      expect(dead(m)).toBe(dead(s.modules[i]));
    }
    expect(fast.design).toBe(40);
    expect(fast.critical[0]).toBeCloseTo(s.critical[0], 6);
    // Just under the first speed no support is over, just above it one is.
    const clamp = (v: number) => of(layout, v).feet.some((f) => f.uplift! > 2500 || f.shear! > 800);
    expect(clamp(s.critical[0] - 0.01)).toBe(false);
    expect(clamp(s.critical[0] + 0.01)).toBe(true);
  });

  it("refuses coefficients that cannot be right and a tiny edge zone", () => {
    const c = base.roofZones.coef;
    for (const [key, take] of [["coefOrder", { coef: { ...c, corner: c.interior } }], ["coefOrder", { coef: { ...c, interior: { ...c.interior, uplift: 0 } } }], ["edgeSmall", { edgeM: 0.1 }]] as const) {
      const got = of(roof(zones(take)));
      expect(got.gaps.map((g) => g.key)).toContain(key);
      expect(got.modules.some((m) => m.state === "ok")).toBe(false);
    }
  });

  it("never prints just over the limit as 100%", () => {
    expect(percent(1.0004)).toBe("100,1%");
    expect(percent(1)).toBe("100%");
    expect(percent(1.2)).toBe("120%");
  });

  it("builds a verdict only from answered checks", () => {
    const na = Object.fromEntries(Object.keys(CHECK_LABEL).map((k) => [k, "na"])) as Checks;
    const item = { check: "uplift" as const, ratio: 0.5, demand: 1, limit: 2, unit: "N", formula: "" };
    expect(verdict({ ...na, uplift: { item, need: [] } }).state).toBe("ok");
    expect(verdict({ ...na, uplift: { item, need: [] }, dead: { item: null, need: [] } }).state).toBe("missing");
    expect(verdict({ ...na, uplift: { item, need: ["clamp"] } }).state).toBe("missing");
    expect(verdict({ ...na, uplift: { item: { ...item, ratio: 1.2 }, need: ["clamp"] } }).state).toBe("over");
    expect(verdict(na).state).toBe("missing");
  });

  it("prints on the sheets what the screens say", () => {
    const l = roof(zones({ clampUpliftN: 1000 })), dd = deriveDesign(l, null), found = strength(dd, l);
    expect(found.over).toBeGreaterThan(0);
    expect(zoneLines(dd, l)).toEqual(strengthFails(found));
    expect(zoneLines(dd, l)[0]).toContain(Math.round(found.worst.uplift!.demand).toLocaleString("id-ID"));
  });
});

/** A document with everything a check can read, in both shapes: clamped to purlins, and ballasted on concrete. */
const FULL = {
  clamped: () => roof(),
  ballasted: () => roof({ survey: { capacityKnM2: 30, roofType: "Dak beton" }, ...zones({ ballastKg: 1500, friction: 0.6, safety: 1.5, ballastSource: "uji", blocks: { a: 40 }, sds: 0.3, rp: 2.5, ip: 1, seismicSource: "uji" }) }),
};
const at = (doc: any, path: string) => { const keys = path.split("."), last = keys.pop()!; return [keys.reduce((o, k) => o[k], doc), last] as const; };
const COMMON = [
  "mounting.windMs", "mounting.heightM", "mounting.exposure", "mounting.supportSpacingM", "mounting.railKgPerM", "survey.capacityKnM2",
  "roofZones.windSource", "roofZones.kzt", "roofZones.edgeM", "roofZones.coefSource", "roofZones.capacitySource", "roofZones.clampUpliftN", "roofZones.clampShearN",
  "roofZones.clampSource", "roofZones.clampBasis", "roofZones.capacityScope",
  ...["interior", "edge", "corner"].flatMap((z) => ["uplift", "down", "shear"].map((f) => `roofZones.coef.${z}.${f}`)),
];
const ONLY = {
  clamped: ["member.purlinSpacingM", "member.purlinSpanM", "member.wCm3", "member.iCm4", "member.limitMpa"],
  ballasted: ["roofZones.friction", "roofZones.safety", "roofZones.ballastSource", "roofZones.ballastKg", "roofZones.blocks.a", "roofZones.sds", "roofZones.rp", "roofZones.ip", "roofZones.seismicSource"],
};

describe("no input can be left out of a pass", () => {
  for (const kind of ["clamped", "ballasted"] as const) {
    it(`${kind}: green with everything given`, () => expect(of(FULL[kind]()).modules.every((m) => m.state === "ok")).toBe(true));
    it(`${kind}: not one module green without any one of them`, () => {
      for (const path of [...COMMON, ...ONLY[kind]]) {
        const l = FULL[kind]();
        l.settings = structuredClone(l.settings);
        const [o, k] = at(l.settings, path);
        expect(o[k], `${path} is in the fixture`).not.toBeUndefined();
        delete o[k];
        const got = of(l);
        expect(got.modules.filter((m) => m.state === "ok").length, path).toBe(0);
      }
      const unweighed = FULL[kind]();
      unweighed.segments[0].moduleId = "none";
      expect(of(unweighed).modules.some((m) => m.state === "ok"), "module weight").toBe(false);
    });
    it(`${kind}: a change to any of them lapses the signature`, () => {
      const whole = FULL[kind](), key = (l: any) => signKey(deriveDesign(l, null), l), had = key(whole);
      for (const path of [...COMMON, ...ONLY[kind]]) {
        const l = FULL[kind]();
        l.settings = structuredClone(l.settings);
        const [o, k] = at(l.settings, path);
        o[k] = typeof o[k] === "number" ? o[k] + 1 : `${o[k]}x`;
        expect(key(l), path).not.toBe(had);
      }
      const also: Array<[string, (l: any) => void]> = [
        ["site data", (l) => { l.settings.siteData = { supportKg: 9 }; }], ["slope", (l) => { l.segments[0].slopeNorth = 0; }], ["tilt", (l) => { l.segments[0].tilt = 25; }],
        ["azimuth", (l) => { l.segments[0].azimuth = 90; }], ["turned module", (l) => { l.segments[0].panels = l.segments[0].panels.map((p: any, i: number) => (i ? p : { ...p, rot: 30 })); }],
        ["eave height", (l) => { l.settings.building = { eaveM: 40 }; }], ["roof type", (l) => { l.settings.survey = { ...l.settings.survey, roofType: "Genteng" }; }],
        ["purlins", (l) => { l.settings.purlins = { a: { pitchMm: 2500 } }; }],
      ];
      for (const [name, change] of also) { const l = FULL[kind](); change(l); expect(key(l), name).not.toBe(had); }
      // The signature itself is not part of what it signs.
      const signed = FULL[kind]();
      signed.settings.roofZones = { ...signed.settings.roofZones, signed: { key: had } };
      expect(key(signed)).toBe(had);
    });
  }
});
