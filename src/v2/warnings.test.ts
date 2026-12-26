import { describe, expect, it } from "vitest";
import type { SavedLayout } from "../engine/layoutStore";
import { deriveDesign } from "./design";
import { lossesOf } from "./losses";
import { collectWarnings, countLabel, verdictLevel } from "./warnings";

const panels = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, x: (i % 12) * 1150, y: Math.floor(i / 12) * 2300, w: 1134, h: 2278 }));
const layout = (electricalConfig: Record<string, unknown> = {}) => ({ segments: [{ id: "a", name: "Atap", visible: true, moduleWatts: 580, moduleWidth: 2278, moduleHeight: 1134, tilt: 10, azimuth: 0, polygon: [], panels }], settings: {}, electricalConfig } as unknown as SavedLayout);
const of = (l: SavedLayout) => collectWarnings({ design: deriveDesign(l, null), energy: null, energyFailed: true, losses: lossesOf(l, null), shading: { state: "none" } as never });

describe("warning levels", () => {
  it("shows a voltage drop over the limit as out of limits, by name", () => {
    const far = of(layout({ inverterPins: [{ id: "inv-1", label: "INV-1", x: 600000, y: 0, userDragged: true }] }));
    const drop = far.find((w) => w.id === "val-vdrop")!;
    expect(drop).toMatchObject({ level: "limit", title: "Drop tegangan di atas batas" });
    expect(countLabel([drop])).toBe("Drop tegangan di luar batas");
  });
  it("keeps what is only unfilled or about the calculation apart", () => {
    const list = of(layout());
    const level = (id: string) => list.find((w) => w.id === id)?.level;
    expect(level("coords")).toBe("missing");
    expect(level("module")).toBe("missing");
    expect(level("inverter")).toBe("missing");
    expect(level("sim")).toBe("note");
  });
  it("reads a check by what it means, not by its colour", () => {
    const v = (id: string, status: string, label = "x") => verdictLevel({ id, status, label });
    expect(v("voc-cold", "fail")).toBe("limit");
    expect(v("ac-cable", "warn", "Kabel AC lebih lemah dari MCCB")).toBe("limit");
    expect(v("opt-drop", "warn", "Drop tegangan kabel dengan optimiser")).toBe("limit");
    expect(v("opt-drop", "warn", "Drop tegangan DC belum bisa dihitung")).toBe("missing");
    expect(v("micro-input", "warn", "Modul cocok dengan mikroinverter belum bisa diperiksa")).toBe("missing");
    expect(v("vdrop", "warn", "Drop tegangan kabel")).toBe("missing");
    expect(v("dc-ac", "warn", "Rasio DC/AC tinggi")).toBe("note");
    expect(v("something-new", "warn")).toBe("limit");
  });
});
