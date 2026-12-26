// One check at a time: the same numbers, and never a pass without a number.
import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { checksOf, onlyCheck, strength } from "./strength";
import { roof } from "./strength.fixture";

describe("peta per cek", () => {
  const l = roof(), s = strength(deriveDesign(l, null), l);
  it("shows each module by that check alone", () => {
    for (const k of checksOf(s)) for (const [i, m] of onlyCheck(s, k).modules.entries()) expect(m.ratio).toBe(s.modules[i].items.find((x) => x.check === k)?.ratio ?? null);
    expect(onlyCheck(s, null)).toBe(s);
  });
  it("is grey, not green, where the check has no number", () => {
    const bare = roof({ member: {} }), view = onlyCheck(strength(deriveDesign(bare, null), bare), "purlin");
    expect([view.missing, view.over]).toEqual([s.modules.length, 0]);
  });
});
