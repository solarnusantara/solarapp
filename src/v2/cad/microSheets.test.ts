import { describe, expect, it } from "vitest";
import { deriveDesign } from "../design";
import { micro } from "./layout.fixtures";
import { drawingSet } from "./set";

const project = { name: "Gudang contoh", client_name: "Klien Contoh" } as never;

describe("microinverter sheets", () => {
  const layout = micro();
  const sheets = drawingSet({ design: deriveDesign(layout, null), layout, project })!.sheets;

  it("keeps the busbar name clear of the branch lines", () => {
    const sld = sheets.find((s) => s.ents.some((e) => e.k === "text" && e.t.startsWith("ACDB,") && e.t.endsWith("per cabang")))!;
    const label = sld.ents.find((e) => e.k === "text" && e.t.startsWith("ACDB,"))!;
    const busY = sld.ents.flatMap((e) => (e.k === "line" && e.l === "BUSBAR" ? [e.pts[0].y] : []))[0];
    expect(label.k === "text" && label.y).toBeGreaterThan(busY + 2);
  });

  it("asks no string cables to be marked", () => {
    const said = sheets.flatMap((s) => s.ents.flatMap((e) => (e.k === "text" ? [e.t] : []))).join(" ");
    expect(said).toContain("Kabel cabang AC diberi tanda");
    expect(said).not.toContain("Kabel string diberi tanda");
  });
});
