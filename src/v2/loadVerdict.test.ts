import { expect, it } from "vitest";
import { deriveDesign } from "./design";
import { loadVerdict, splitGaps } from "./loadVerdict";
import { roof } from "./roof/strength.fixture";

const judge = (layout: any) => loadVerdict(deriveDesign(layout, null), layout);

it("says strong enough only when nothing is missing and nothing is over", () => {
  expect(judge(roof())).toMatchObject({ tone: "ok", gaps: [] });
});
it("never reads a missing input as a pass, and counts the list it shows", () => {
  for (const over of [{ member: {} }, { roofZones: {} }, { mounting: {} }, { survey: {} }]) {
    const v = judge(roof(over));
    expect(v.tone).toBe("warn");
    expect(v.text).toContain(`${v.gaps.length} data kurang`);
    const listed = splitGaps(v.gaps).flatMap((g) => g.items.map((x) => x.key));
    expect(listed.sort()).toEqual(v.gaps.map((g) => g.key).sort());
    expect(new Set(listed).size).toBe(listed.length);
  }
});
it("says over the limit even while other inputs are missing", () => {
  const v = judge(roof({ survey: { capacityKnM2: 0.01 }, member: {} }));
  expect(v.tone).toBe("error");
  expect(v.text).toMatch(/^Di luar batas: .*data kurang/);
});
it("never passes a ground array, whose frame is not checked here", () => {
  expect(judge(roof({ system: "Ground-mounted" })).tone).toBe("warn");
});
