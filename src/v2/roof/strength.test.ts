import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { deadLoad } from "./deadLoad";
import { siteOf } from "../siteData";
import { setPitch } from "./facts";
import { CHECK_LABEL, EVENLY, percent, strength, strengthFails, verdict, type Checks } from "./strength";
import { roof } from "./strength.fixture";
import { roofWind } from "./wind";
import { signKey, zoneLines } from "./zoneCheck";

const G = 9.80665, COS = Math.cos(Math.PI / 18), SIN = Math.sin(Math.PI / 18);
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
      expect(f.uplift! / f.share + fd * own * COS).toBeCloseTo(fw * HAND.up[f.zone], 3);
      expect(f.shear! / f.share).toBeCloseTo(fw * HAND.shear + (basis === "izin" ? 1 : 1.2) * own * SIN, 3);
    }
  });

  it("adds the downward wind to the dead load against the roof capacity", () => {
    const m = s.modules[0].checks.down as { item: { demand: number } };
    expect(m.item.demand).toBeCloseTo((arrayPa(layout) * COS + 0.6 * HAND.down) / 1000, 6);
    // A figure given for dead load alone proves a pass only while both together stay under it, and is never called over.
    const small = roof({ ...zones({ capacityScope: "mati" }), survey: { capacityKnM2: 0.3, roofType: "Metal, bentang lebar" } });
    expect(of(small).over).toBe(0);
    expect(of(small).gaps.map((g) => g.key)).toContain("windDown");
    expect(of(roof({ ...zones({ capacityScope: "mati" }) })).modules[0].state).toBe("ok");
  });

  it("adds the needs of uplift and sliding as the engine does: SF × A × (S + µU) / (g (µ − Cs))", () => {
    // The corner base of a concrete roof, µ 0,4, SDS 0,6, Rp 2,5, SF 1,5, coefficients 0,5 and 0,1, 14 blocks of 20 kg.
    const c = { uplift: 0.5, down: 0.3, shear: 0.1 };
    const l = roof({ survey: { capacityKnM2: 30, roofType: "Dak beton" }, ballast: { per: { interior: 14, edge: 14, corner: 14 } }, ...zones({ coef: { interior: c, edge: c, corner: c }, ballastKg: 20, friction: 0.4, safety: 1.5, ballastSource: "uji", sds: 0.6, rp: 2.5 }) });
    const got = of(l), foot = got.feet.find((f) => Math.abs(f.share - f.area) < 1e-9 && Math.abs(f.area - 1.4292) < 1e-3)!;
    const own = (arrayPa(l) * 1.4292) / G;
    expect(foot.need! + own).toBeCloseTo(488.6, 0);
    expect(foot.need!).toBeCloseTo(469.4, 0);
    expect(got.over).toBeGreaterThan(0);
  });

  it("needs as many kilograms as the engine for the same typed blocks, less the array's own weight", () => {
    // The engine answered 221.0 kg per block on 1.0804752 m2: it does not credit the array's weight.
    const c = (uplift: number) => ({ uplift, down: 0.3, shear: 0.2 });
    const l = roof({ survey: { capacityKnM2: 3, roofType: "Dak beton" }, ...zones({ coef: { interior: c(0.35), edge: c(0.4), corner: c(0.5) }, ballastKg: 100, blocks: { a: 100 }, friction: 0.6, safety: 1.5, ballastSource: "uji", sds: 0.6, rp: 2.5 }) });
    const it = of(l).worst.ballast!;
    expect(it.demand + (arrayPa(l) * 1.0804752) / G).toBeCloseTo(221.0066, 2);
  });

  it("works rails along the purlins with the one purlin spacing", () => {
    for (const [pitch, share] of [[2400, "125%"], [2500, "130%"], [5000, "260%"]] as const) {
      // Next to no suction, so the pressing down is what governs.
      const c = { uplift: 0.05, down: 0.5, shear: 0.2 };
      const l = roof({ ...zones({ coef: { interior: c, edge: c, corner: c } }), member: { ...base.member, purlinSpacingM: undefined, wCm3: 33, iCm4: 248 }, siteData: { purlinDir: "Melintang lereng", purlinPitchMm: pitch, purlinFirstMm: 575 } });
      l.segments[0].tilt = 0;
      expect(percent(of(l).worst.purlin!.ratio)).toBe(share);
    }
  });

  it("holds the module as data kurang while the two stored purlin spacings differ, and takes the old one alone", () => {
    const l = roof({ siteData: { purlinDir: "Melintang lereng", purlinPitchMm: 2400, purlinFirstMm: 575 } }), got = of(l);
    expect(got.gaps.map((g) => g.key)).toContain("purlinPitch");
    expect(got.modules.filter((m) => m.state === "ok")).toHaveLength(0);
    expect(siteOf(l).purlinPitchMm).toBeUndefined();
    const picked = setPitch(l, 2400);
    expect(picked.settings.member.purlinSpacingM).toBeUndefined();
    expect(of(picked).worst.purlin!.ratio).toBeGreaterThan(1);
    expect(siteOf(roof()).purlinPitchMm).toBe(1200);
  });

  it("takes the slope from the roof, not from the tilt of racks on a slab", () => {
    const tile = roof({ survey: { capacityKnM2: 1, roofType: "Genteng" }, ...zones({ clampUpliftN: 4000, clampShearN: 200 }) });
    Object.assign(tile.segments[0], { tilt: 35, slopeNorth: 0 });
    // 141 % on a support with its plain share; the second support of a rail takes more.
    const plainShare = () => Math.max(...of(tile).feet.map((f) => (f.shear! * f.area) / f.share / 200));
    expect(percent(plainShare())).toBe("141%");
    // An older drawing without the foreshortening has smaller modules on the roof, and still fails.
    delete tile.segments[0].slopeNorth;
    expect(of(tile).worst.shear!.ratio).toBeGreaterThan(1);
    const slab = (slopeNorth?: number) => { const l = roof({ survey: { capacityKnM2: 1, roofType: "Dak beton" } }); Object.assign(l.segments[0], { slopeNorth }); return l; };
    const lean = of(slab(0));
    for (const f of lean.feet) expect(f.shear! / f.share).toBeCloseTo(0.6 * HAND.shear, 3);
    const unknown = roof({ survey: { capacityKnM2: 1 } });
    expect(of(unknown).gaps.map((g) => g.key)).toContain("slope");
    expect(of(unknown).modules.some((m) => m.state === "ok")).toBe(false);
    expect(of(roof({ survey: { capacityKnM2: 1 }, roofZones: { ...base.roofZones, slopeDeg: { a: 10 } } })).modules.every((m) => m.state === "ok")).toBe(true);
  });

  it("gives the second support of a continuous rail its larger share", () => {
    const l = roof(zones({ clampUpliftN: 1450 }));
    l.segments[0].panels = l.segments[0].panels.filter((p: any) => (p.id - 1) % 8 < 2);
    const w = of(l).worst.uplift!;
    // 1,25 by the handbook; 1,252 for these two slightly unequal spans.
    expect(Math.abs(w.demand - 1741)).toBeLessThan(10);
    expect(percent(w.ratio)).toBe("120%");
  });

  it("checks the clamps under earthquake with 0,7E, and never passes them without its data", () => {
    const l = roof({ survey: { capacityKnM2: 1, roofType: "Dak beton" }, ...zones({ sds: 1.2, rp: 1.5, ip: 1.5, clampShearN: 160 }) });
    const w = of(l).worst.shear!;
    expect(Math.max(...of(l).feet.map((f) => (f.shear! * f.area) / f.share))).toBeCloseTo(189.7, 0);
    expect(w.ratio).toBeGreaterThan(1);
    const none = of(roof(zones({ sds: null })));
    expect(none.modules.some((m) => m.state === "ok")).toBe(false);
    expect(none.gaps.map((g) => g.key)).toContain("seismic");
  });

  it("keeps two roofs apart when their module ids are the same", () => {
    const two = (ids: number) => {
      const l = roof({ survey: { capacityKnM2: 3, roofType: "Metal, bentang lebar" }, ...zones({ clampUpliftN: 1900 }) }), b = structuredClone(l.segments[0]);
      b.id = "b";
      b.polygon = b.polygon.map((p: any) => ({ x: p.x + 40000, y: p.y }));
      b.panels = b.panels.map((p: any) => ({ ...p, id: p.id + ids, x: p.x + 43000, y: p.y + 3000 }));
      l.segments[0].panels = l.segments[0].panels.map((p: any) => ({ ...p, x: p.x - 400, y: p.y - 400 }));
      l.segments.push(b);
      return l;
    };
    const same = of(two(0)), apart = of(two(100));
    expect(same.modules).toHaveLength(80);
    expect(same.modules.map((m) => [m.seg, m.state, m.ratio])).toEqual(apart.modules.map((m) => [m.seg, m.state, m.ratio]));
    expect(same.feet).toEqual(apart.feet);
    expect(deadLoad(deriveDesign(two(0), null), two(0)).parts).toEqual(deadLoad(deriveDesign(two(100), null), two(100)).parts);
  });

  it("refuses a shear or downward coefficient of zero", () => {
    const c = base.roofZones.coef;
    for (const key of ["shear", "down"]) {
      const got = of(roof(zones({ coef: { ...c, edge: { ...c.edge, [key]: 0 } } })));
      expect(got.gaps.map((g) => g.key)).toContain("coefOrder");
      expect(got.modules.some((m) => m.state === "ok")).toBe(false);
    }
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
    // About 1,5 m of rail hangs on the worst support: purlins closer than that carry the same, further apart more.
    expect(at(0.6).line).toBeCloseTo(at(0.3).line, 9);
    expect(at(4.8).line).toBeCloseTo(2 * at(2.4).line, 9);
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

  it("works the purlins in suction, net of the weight that stays", () => {
    // Rails along the purlins: one spacing of roof each. 40 m/s, 10 m, C, 1,5 / 2,2 / 3,0, 1,2 m apart, 6 m span.
    const l = roof({ member: { ...base.member, purlinSpacingM: undefined, wCm3: 33, iCm4: 248 }, siteData: { purlinDir: "Melintang lereng", purlinPitchMm: 1200, purlinFirstMm: 575 } });
    l.segments[0].tilt = 0;
    const got = of(l), p = got.purlin!;
    expect(p.suction).toBe(true);
    expect(p.line).toBeCloseTo(1.71, 2);
    expect(p.sag).toBeCloseTo(58.3, 0);
    expect(p.sagLimit).toBe(25);
    expect(p.stress).toBeCloseTo(233, -0.3);
    expect(percent(got.worst.purlin!.ratio)).toBe("232%");
    expect(got.worst.purlin!.formula).toContain("hisap angin");
  });

  it("gives a purlin the rail's share where the rails cross it", () => {
    // The same suction everywhere, so the second support of a rail, with its larger share, decides.
    const c = base.roofZones.coef.corner;
    const l = roof({ ...zones({ coef: { interior: c, edge: c, corner: c } }), member: { ...base.member, purlinSpacingM: undefined }, siteData: { purlinDir: "Searah lereng", purlinPitchMm: 1200, purlinFirstMm: 500 } });
    l.segments[0].tilt = 0;
    // Each support hands down its share of rail (share of roof over half a module's length, 1,191 m), at least one spacing.
    const got = of(l), net = () => 0.6 * HAND.up.corner - 0.6 * arrayPa(l);
    const want = Math.max(...got.feet.map((f) => (net() * Math.max(1.2, f.share / 1.191)) / 1000));
    expect(want).toBeGreaterThan((net() * 1.2) / 1000);
    expect(got.purlin!.line).toBeCloseTo(want, 6);
  });

  it("gives the sideways force on a continuous rail the rail factor too", () => {
    for (const [cols, newtons, shown] of [[2, 299, "111%"], [8, 285, "105%"]] as const) {
      const l = roof({ survey: { capacityKnM2: 1, roofType: "Genteng" }, ...zones({ clampUpliftN: 9000, clampShearN: 270, sds: 0.05 }) }, cols);
      l.segments[0].tilt = 35;
      const w = of(l).worst.shear!;
      expect(w.demand).toBeCloseTo(newtons, -0.3);
      expect(percent(w.ratio)).toBe(shown);
    }
  });

  it("says that a total of ballast is taken as spread evenly", () => {
    const l = FULL.ballasted();
    expect(of(l).notes).toContain(EVENLY);
    l.settings.ballast = { per: { interior: 40, edge: 40, corner: 40 } };
    expect(of(l).notes).not.toContain(EVENLY);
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
  "roofZones.sds", "roofZones.rp", "roofZones.ip", "roofZones.seismicSource",
  ...["interior", "edge", "corner"].flatMap((z) => ["uplift", "down", "shear"].map((f) => `roofZones.coef.${z}.${f}`)),
];
const ONLY = {
  clamped: ["member.purlinSpacingM", "member.purlinSpanM", "member.wCm3", "member.iCm4", "member.limitMpa"],
  ballasted: ["roofZones.friction", "roofZones.safety", "roofZones.ballastSource", "roofZones.ballastKg", "roofZones.blocks.a"],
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
