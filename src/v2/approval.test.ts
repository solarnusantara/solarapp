import { describe, expect, it } from "vitest";
import { missingLabel } from "./approval";

describe("missing data count", () => {
  it("says when a place shows only part of the one list", () => {
    expect(missingLabel(7)).toBe("7 perlu data");
    expect(missingLabel(7, 4)).toBe("4 dari 7 perlu data di langkah ini");
    expect(missingLabel(7, 7)).toBe("7 perlu data");
    expect(missingLabel(7, 0)).toBe("");
  });
});
