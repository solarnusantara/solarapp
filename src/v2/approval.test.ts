import { describe, expect, it } from "vitest";
import { openLabel } from "./approval";
import type { Warning } from "./warnings";

describe("what is open in a step", () => {
  it("counts per level, out of limits first", () => {
    const w = (level: Warning["level"]): Warning => ({ id: level, level, title: "", body: "" });
    expect(openLabel([w("missing"), w("note"), w("limit"), w("missing")])).toBe("1 di luar batas, 1 catatan hitungan, 2 isian kurang");
    expect(openLabel([w("missing")])).toBe("1 isian kurang");
    expect(openLabel([])).toBe("");
  });
});
