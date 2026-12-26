import { describe, expect, it } from "vitest";
import { namedSources, sourceText } from "./source";

describe("a source needs words", () => {
  it("does not take a mark or a number for one", () => {
    for (const v of ["", " ", "-", "--", "?", "n/a", "12/10", "x", null, undefined]) expect(sourceText(v)).toBe("");
    expect(sourceText(" SNI 1727 ")).toBe("SNI 1727");
    expect(namedSources({ clampSource: "-", harmSource: "surat PLN", source: ".", engineer: "-", clampUpliftN: 1 })).toEqual({ clampSource: "", harmSource: "surat PLN", source: "", engineer: "-", clampUpliftN: 1 });
  });
});
