// The sign-off key carries a method number, so that a signature given for other sums lapses. This test ties the number
// to what the checks answer on two fixed roofs: change a formula, and it fails until the number is raised.
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { strength } from "./strength";
import { roof } from "./strength.fixture";
import { fingerprint, METHOD } from "./zoneCheck";

const base = roof().settings;
const ROOFS = [
  () => roof({ siteData: { purlinDir: "Searah lereng", purlinPitchMm: 1200, purlinFirstMm: 500 }, member: { ...base.member, purlinSpacingM: undefined } }),
  () => roof({ survey: { capacityKnM2: 30, roofType: "Dak beton" }, ballast: { per: { interior: 8, edge: 12, corner: 16 } }, roofZones: { ...base.roofZones, ballastKg: 20, friction: 0.6, safety: 1.5, ballastSource: "uji" } }),
  () => roof({ survey: { capacityKnM2: 1, roofType: "Genteng" }, roofZones: { ...base.roofZones, sds: 1.2, rp: 1.5, ip: 1.5, clampBasis: "reduksi" } }, 2, 2),
];
const answers = () => ROOFS.map((make) => {
  const l = make(), s = strength(deriveDesign(l, null), l);
  return s.modules.map((m) => `${m.state} ${m.items.map((x) => `${x.check} ${x.ratio.toPrecision(6)}`).sort().join()}`).join(";");
}).join("|");

/** One line per method number; a new one is added with every change of the arithmetic, the old ones stay. */
const PINNED: Record<number, string> = { 3: "n8b9vk" };

describe("method number of the sign-off", () => {
  it("is raised with every change of what the checks answer", () => expect(fingerprint(answers())).toBe(PINNED[METHOD]));
});
