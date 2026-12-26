import { describe, expect, it } from "vitest";
import { deriveDesign } from "./design";
import { starterLayout } from "./quickStart";
import { heldFrom } from "./useHeldPins";

const layout = starterLayout({ at: { lat: -6, lng: 107 }, address: "", kwp: 200, ground: false, module: { id: "longi-lr8-66hgd-620", powerWp: 620, widthMm: 1134, heightMm: 2382 } }) as any;
const fewer = { ...layout, segments: layout.segments.map((g: any) => ({ ...g, panels: g.panels.slice(0, -1) })) };
const hold = (l: any, heldPins: object) => deriveDesign({ ...l, electricalConfig: { ...l.electricalConfig, heldPins } }, null).solution!;

describe("equipment after a setback change", () => {
  const before = deriveDesign(layout, null).solution!, held = heldFrom(before);
  it("stays where it stood while the place is free", () => {
    const after = hold(fewer, held);
    expect(after.inverterPins.map((p) => [p.x, p.y])).toEqual(before.inverterPins.map((p) => [p.x, p.y]));
    expect([after.mdpPin.x, after.mdpPin.y]).toEqual([before.mdpPin.x, before.mdpPin.y]);
    expect(after.movedPins).toBeUndefined();
  });
  it("moves and says so when a module now covers the place", () => {
    const m = layout.segments[0].panels[0], covered = hold(layout, { ...held, inverters: held.inverters.map((p, i) => (i ? p : { x: m.x + m.w / 2, y: m.y + m.h / 2 })) });
    expect(covered.movedPins).toEqual(["INV-1"]);
  });
});
