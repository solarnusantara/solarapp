import { readFileSync } from "node:fs";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { parseDxf } from "../dxf";
import { dxfFrom, paragraph, singleLine } from "../dxfText";
import { toDxf } from "./dxfOut";
import { packSet } from "./pack";
import { base64, sheetsPdf } from "./pdf";
import { Pen, dimension, type View } from "./pen";

const view: View = { scale: 100, px: 30, py: 30, mx: 0, my: 0, pane: { x0: 20, y0: 10, x1: 300, y1: 240 } };
const sheet = () => {
  const p = new Pen(view);
  for (let i = 0; i < 6; i++) p.mBox("PV_MODUL", { x: i * 1154, y: 0, w: 1134, h: 2278, rot: 0 });
  dimension(p, "x", p.X(0), p.X(6904), 60, 53, 6904); dimension(p, "y", p.Y(0), p.Y(2278), 110, 100, 2500);
  p.box("KOP", 230, 241, 180, 46); p.text(240, 250, "Modul 30° · µ", { h: 2.5 });
  return p;
};
/** Groups of one kind, as code to first value. */
const groups = (text: string, kind: string) => { const l = text.split("\r\n"), out: Array<Record<string, string>> = []; let g: Record<string, string> | null = null; for (let i = 0; i + 1 < l.length; i += 2) { if (l[i] === "0") { g = l[i + 1] === kind ? {} : null; if (g) out.push(g); } else if (g && !(l[i] in g)) g[l[i]] = l[i + 1]; } return out; };
const font = (n: string) => { const b = readFileSync(new URL(`./font/gambar-${n}.ttf`, import.meta.url)); return base64(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
const FONTS = { regular: font("regular"), bold: font("bold") };

describe("a sheet as a CAD file", () => {
  const p = sheet(), text = toDxf(p.ents, p.view);
  it("keeps the roof in the model at true size and the title block on the sheet", () => {
    const inserts = groups(text, "INSERT");
    expect(inserts).toHaveLength(6); expect(inserts.every((g) => g[2] === "MODUL_1134X2278" && !g[67])).toBe(true); expect(inserts[5][10]).toBe("5770");
    const word = groups(text, "TEXT").find((g) => g[1].startsWith("Modul"))!;
    expect(word).toMatchObject({ 67: "1", 10: "240", 20: "47", 1: "Modul 30\\U+00B0 \\U+00B7 \\U+00B5" });
    const port = groups(text, "VIEWPORT").find((g) => g[68] === "2")!;
    expect(Number(port[45]) / Number(port[41])).toBeCloseTo(100, 6);
  });
  it("writes dimensions CAD can measure, and the true size where the view shortens it", () => {
    const [x, y] = groups(text, "DIMENSION");
    expect(x).toMatchObject({ 1: "", 42: "6904", 13: "0", 14: "6904", 50: "0" });
    expect(y).toMatchObject({ 1: "2500", 50: "90" });
  });
  it("gives every object a number of its own", () => {
    const l = text.split("\r\n"), ids = l.filter((_, i) => i % 2 === 1 && (l[i - 1] === "5" || l[i - 1] === "105") && l[i - 3] !== "$HANDSEED" && l[i - 2] !== "$HANDSEED");
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("can be read back by the program's own reader", () => { const d = parseDxf(text); expect(d.skipped).toEqual({}); expect(d.mmPerUnit).toBe(1); expect(d.texts.map((t) => t.t)).toEqual(["6904", "2500"]); });
});

describe("text in a drawing from others", () => {
  it("reads codes and layout commands", () => {
    expect(singleLine("%%c20 %%uLT.2%%u 15%%d \\U+00B1")).toBe("Ø20 LT.2 15° ±");
    expect(paragraph("{\\fArial|b1;RUANG}\\P\\H2x;panel\\~A \\S1/2; \\{x\\}")).toEqual(["RUANG", "panel A 1/2 {x}"]);
  });
  const file = (...e: Array<string | number>) => ["0", "SECTION", "2", "ENTITIES", 0, "LINE", 8, "A", 10, 0, 20, 0, 11, 5000, 21, 4000, ...e, 0, "ENDSEC", 0, "EOF"].join("\n");
  it("places centred text on its second point and stacks lines downwards", () => {
    const d = parseDxf(file(0, "TEXT", 8, "A", 10, 1, 20, 1, 40, 200, 1, "AS 1", 72, 1, 11, 900, 21, 800, 0, "MTEXT", 8, "A", 10, 0, 20, 3000, 40, 100, 71, 1, 1, "satu\\Pdua"));
    expect(d.texts[0]).toMatchObject({ x: 900, y: 800, ax: 0.5, t: "AS 1" });
    expect(d.texts[1].y).toBeCloseTo(2900); expect(d.texts[2].y).toBeLessThan(d.texts[1].y - 100);
  });
  it("draws hatch edges, splines and ellipses, and names what did not come along", () => {
    const d = parseDxf(file(0, "HATCH", 8, "H", 91, 1, 92, 3, 72, 0, 73, 1, 93, 3, 10, 0, 20, 0, 10, 100, 20, 0, 10, 100, 20, 100, 97, 0, 75, 0, 98, 1, 10, 7, 20, 7, 0, "ELLIPSE", 8, "E", 10, 0, 20, 0, 11, 1000, 21, 0, 40, 0.5, 41, 0, 42, 6.283185307, 0, "INSERT", 8, "X", 2, "DENAH-STR", 10, 0, 20, 0));
    expect(d.paths.find((p) => p.layer === "H")!.pts).toHaveLength(4);
    const e = d.paths.find((p) => p.layer === "E")!.pts; expect(Math.max(...e.map((p) => p[0]))).toBeCloseTo(1000); expect(Math.max(...e.map((p) => p[1]))).toBeCloseTo(500, 0);
    expect(d.absent).toEqual(["DENAH-STR"]);
  });
  it("opens the binary form and old Windows letters", () => {
    const bytes: number[] = [...new TextEncoder().encode("AutoCAD Binary DXF\r\n"), 0x1a, 0], str = (c: number, s: string) => bytes.push(c & 255, c >> 8, ...new TextEncoder().encode(s), 0), real = (c: number, v: number) => { bytes.push(c & 255, c >> 8, ...new Uint8Array(new Float64Array([v]).buffer)); };
    str(0, "SECTION"); str(2, "ENTITIES"); str(0, "LINE"); str(8, "A"); real(10, 1.5); real(20, 0); real(11, 7); real(21, 3); str(0, "ENDSEC"); str(0, "EOF");
    expect(parseDxf(dxfFrom(new Uint8Array(bytes).buffer)).paths).toEqual([{ layer: "A", pts: [[1.5, 0], [7, 3]] }]);
    expect(dxfFrom(new Uint8Array([0x31, 0xb0]).buffer)).toBe("1°");
  });
});

describe("the files to send", () => {
  const list = () => ["PV-001", "EL/001"].map((no, i) => { const p = sheet(); return { id: String(i), no, title: "Tata letak", ents: p.ents, view: p.view, scale: 100, body: 0, missing: [] }; });
  it("makes one A3 page a sheet, with letters outside the usual set", async () => {
    const s = list(); s[0].ents.push({ k: "text", l: "TEKS", x: 20, y: 20, h: 2.5, t: "ρ Σ √ ≥ Ω" });
    const pdf = new TextDecoder("latin1").decode(await (await sheetsPdf(s, "Uji", { fonts: FONTS })).arrayBuffer());
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2); expect(pdf).toMatch(/MediaBox \[0 0 1190\.55\d* 841\.8/);
  });
  it("packs every sheet, and goes on when one DWG fails", async () => {
    let n = 0;
    const r = await packSet(list(), "Gudang A/B", () => {}, { dwg: async () => { if (!n++) throw new Error("x"); return new Blob(["dwg"]); }, pdf: async () => new Blob(["pdf"]) });
    const z = unzipSync(new Uint8Array(await r.zip.arrayBuffer()));
    expect(r.failed).toEqual(["PV-001"]); expect(Object.keys(z).sort()).toEqual(["DWG/EL 001 Tata letak.dwg", "DXF/EL 001 Tata letak.dxf", "DXF/PV-001 Tata letak.dxf", "Gambar Gudang A B.pdf"]);
    expect(strFromU8(z["DXF/PV-001 Tata letak.dxf"])).toContain("AC1015");
  });
});
