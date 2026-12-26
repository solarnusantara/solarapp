import { describe, expect, it } from "vitest";
import { boqUnpriced, cableCounts, checkCounts, countsText } from "./badges";

describe("tab badges", () => {
  it("counts out of limits and unfilled checks apart, and leaves notes out", () => {
    const checks = [["voc-cold", "fail", "x"], ["isc-mppt", "warn", "x"], ["opt-module", "warn", "Modul belum bisa diperiksa"], ["vmp-mppt", "pass", "x"]].map(([id, status, label]) => ({ id, status, label, detail: "" }));
    const c = checkCounts({ solution: { validations: checks } } as never);
    expect(c).toEqual({ limit: 1, missing: 1 });
    expect(countsText(c)).toBe("1 di luar batas, 1 perlu data");
  });
  it("counts the marks of both cable tables", () => {
    expect(cableCounts([{ dcCheck: "warn", acCheck: "need" }, { dcCheck: "error", acCheck: "ok" }] as never)).toEqual({ limit: 2, missing: 1 });
  });
  it("counts priced lines as BoQ does, leaving replaced ones out", () => {
    const row = (unitPrice: number, replaced?: boolean) => ({ quantity: 1, unitPrice, replaced }) as never;
    expect(boqUnpriced([row(0), row(5), row(0, true)])).toBe(1);
  });
});
