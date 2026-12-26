import { describe, expect, it } from "vitest";
import { applyOps, diff } from "../../collab/ops";
import { redoAt, undoAt } from "./variantHistory";
import { addVariant, chooseVariant, layoutOf, otherChosen, removeVariant, switchVariant, variantsOf } from "./variants";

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
  it("undoes across a switch and keeps everything that belongs to the whole project", () => {
    // Free objects, underlay, own sheets and an issued revision are facts of the project, not of one layout.
    const project = {
      drawObjects: { o1: { kind: "line" } }, drawLayers: { l1: { name: "Catatan" } }, overlays: [{ id: "draft-1" }], ownSheets: { s1: { title: "Lembar saya" } },
      ownItems: { i1: { t: "x" } }, sheetOrder: ["s1"], issues: { r1: { code: "A", files: ["a.pdf"] } }, revClouds: { c1: {} },
    };
    const two = addVariant({ ...old, ...project }, 1000) as any;
    let doc = two, history: any[] = [{ variant: "v1000", segments: two.segments }], at = 0;
    const step = (forth: (d: any) => any, back: (d: any) => any) => { doc = send(doc, forth(doc)); history = [...history.slice(0, at + 1), { variant: doc.variantId, segments: doc.segments, step: { forth, back } }]; at++; };
    step((d) => switchVariant(d, "v0"), (d) => switchVariant(d, "v1000"));
    history.push({ variant: "v0", segments: [] }); at++; doc = send(doc, { ...doc, segments: [] });
    for (const k of Object.keys(project) as Array<keyof typeof project>) expect(doc[k]).toEqual(project[k]);
    const back = () => { const to = undoAt(history, at)!; doc = send(doc, to.change ? to.change(doc) : { ...doc, segments: to.restore!.segments }); at = to.index; };
    back();
    expect(doc.segments).toEqual(old.segments);
    back();
    expect(doc.variantId).toBe("v1000");
    expect(doc.segments).toEqual(two.segments);
    expect(undoAt(history, at)).toBeNull();
    const again = redoAt(history, at)!;
    doc = send(doc, again.change!(doc));
    expect(doc.variantId).toBe("v0");
    expect(doc.segments).toEqual(old.segments);
    for (const k of Object.keys(project) as Array<keyof typeof project>) expect(doc[k]).toEqual(project[k]);
  });
});
