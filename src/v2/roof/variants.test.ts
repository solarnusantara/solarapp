import { describe, expect, it } from "vitest";
import { applyOps, diff } from "../../collab/ops";
import { addVariant, chooseVariant, doVariant, layoutOf, otherChosen, removeVariant, switchVariant, undoVariant, variantsOf } from "./variants";

const seg = (id: string, n: number) => ({ id, name: id, tilt: 10, panels: Array.from({ length: n }, (_, i) => ({ id: i + 1, x: i * 2300, y: 0, w: 2278, h: 1134 })) });
const old = { settings: { roofZones: { blocks: { "seg-a": 12 } } }, segments: [seg("seg-a", 4)], walkways: [{ id: "w-1", x: 0, y: 0, w: 1000, h: 500 }], obstacles: [{ id: 1 }], electricalConfig: { inverterId: "x" } };

/** The same road a change takes to the server: only the difference is sent. */
const send = <T extends object>(base: T, next: T) => applyOps(base as any, diff(base as any, next as any)) as any;

describe("variants", () => {
  it("leaves an old project alone", () => expect(variantsOf(old)).toEqual([]));
  it("adds a copy with its own ids and switches back and forth without loss", () => {
    const two = send(old, addVariant(old, 1000));
    expect(variantsOf(two).map((v) => [v.name, v.active])).toEqual([["Varian A", false], ["Varian B", true]]);
    expect(two.segments[0].id).not.toBe("seg-a");
    expect(two.settings.roofZones.blocks[two.segments[0].id]).toBe(12);
    const edited = send(two, { ...two, segments: [{ ...two.segments[0], panels: two.segments[0].panels.slice(0, 2) }] });
    const a = send(edited, switchVariant(edited, "v0"));
    expect(a.segments).toEqual(old.segments);
    expect(a.walkways).toEqual(old.walkways);
    expect(a.electricalConfig).toEqual(old.electricalConfig);
    expect(a.obstacles).toEqual(old.obstacles);
    expect(layoutOf(a, "v1000").segments[0].panels).toHaveLength(2);
    const b = send(a, switchVariant(a, "v1000"));
    expect(b.segments[0].panels).toHaveLength(2);
    expect(layoutOf(b, "v0").segments).toEqual(old.segments);
  });
  it("clears what the other variant does not have", () => {
    const two = addVariant({ ...old, roofLines: {} }, 1000) as any;
    const b = send(two, { ...two, roofLines: { l1: { kind: "tray", points: [] } }, electricalConfig: { inverterId: "y", tMinC: 20 } });
    const a = send(b, switchVariant(b, "v0"));
    expect(a.roofLines).toEqual({});
    expect(a.electricalConfig).toEqual({ inverterId: "x" });
  });
  it("drops a late edit of the old variant instead of putting it on the new one", () => {
    const two = send(old, addVariant(old, 1000));
    expect(applyOps(two, [{ p: ["segments", "seg-a", "tilt"], v: 45 }]).segments).toEqual(two.segments);
  });
  it("chooses one for the drawings and never removes the one on screen", () => {
    const two = chooseVariant(addVariant(old, 1000), "v0") as any;
    expect(otherChosen(two)?.chosen.name).toBe("Varian A");
    expect(removeVariant(two, "v1000")).toBe(two);
    expect(variantsOf(removeVariant(two, "v0"))).toHaveLength(1);
  });
  it("takes a switch back", async () => {
    let doc: any = addVariant(old, 1000);
    const session = { patch: async (fn: (d: any) => any) => { doc = fn(doc); return true; } };
    await doVariant(session, (d) => switchVariant(d, "v0"), (d) => switchVariant(d, "v1000"));
    expect(doc.variantId).toBe("v0");
    expect(undoVariant(session)).toBe(true);
    expect(doc.variantId).toBe("v1000");
    expect(undoVariant(session)).toBe(false);
  });
});
