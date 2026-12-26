import { normalizeOverlay } from "../pv/overlayModel";
import { draftCorners } from "./draft";
import { lineCorners, trueSize } from "./draftImage";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dwgToDxf, dxfToDwg } from "./dwg";

const says = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());
describe("DWG lewat server", () => {
  it("mengirim berkas dan mengembalikan DXF", async () => {
    says(200, "0\nEOF\n");
    expect(await dwgToDxf(new Blob(["AC1015"]))).toBe("0\nEOF\n");
    expect((fetch as any).mock.calls[0][0]).toBe("/api/design/engine/cad/dwg-to-dxf");
  });
  it("menjelaskan berkas rusak, sesi habis dan server mati", async () => {
    says(422, { error: "dwg_conversion_failed", message: "x" }); await expect(dwgToDxf(new Blob(["a"]))).rejects.toThrow("tidak bisa dibaca utuh");
    says(401, {}); await expect(dwgToDxf(new Blob(["a"]))).rejects.toThrow("Sesi berakhir");
    says(502, "<html>"); await expect(dxfToDwg("0")).rejects.toThrow("Server tidak menjawab");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); })); await expect(dxfToDwg("0")).rejects.toThrow("Server tidak menjawab");
  });
  it("menolak berkas yang terlalu besar sebelum mengirim", async () => { says(200, ""); await expect(dwgToDxf({ size: 21 * 1024 * 1024 } as Blob)).rejects.toThrow("20 MB"); expect(fetch).not.toHaveBeenCalled(); });
  it("bisa dipilih di tombol pilih berkas", () => expect(readFileSync(new URL("./underlay/UnderlayPanel.tsx", import.meta.url), "utf8")).toContain(".pdf,.dxf,.dwg"));
});

it("gambar seukuran kertas tidak dianggap berskala", () => {
  expect(trueSize(420, 297, 1)).toEqual({ paper: true });
  expect(trueSize(60, 30, 1000)).toEqual({ mm: { w: 60000, h: 30000 }, paper: false });
  expect(trueSize(420, 297, null)).toEqual({ paper: false });
});

it("sudut garis draft jatuh tepat di kanvas, juga kalau drafnya diputar", () => {
  const box = { pts: [[0, 0], [60, 0], [60, 30], [0, 30], [0, 0]] as Array<[number, number]> }, arc = { pts: Array.from({ length: 25 }, (_, i) => [10 + Math.cos(i / 8), 10 + Math.sin(i / 8)] as [number, number]) };
  const corners = lineCorners([box, arc], (x, y) => [x / 60, 1 - y / 30]);
  expect(corners).toHaveLength(6); // four corners, two ends of the arc
  const o = { id: "draft-1", name: "a", mime: "image/jpeg" as const, dataUrl: "data:image/jpeg;base64,AA==", x: 1000, y: 2000, w: 60000, h: 30000, opacity: 1, visible: true, corners };
  expect(draftCorners(o)).toContainEqual({ x: 61000, y: 2000 });
  expect(draftCorners({ ...o, visible: false })).toEqual([]);
  expect(normalizeOverlay(JSON.parse(JSON.stringify(o)))?.corners).toEqual(corners); // kept when the project is opened again
  const turned = draftCorners({ ...o, rot: 90 }); // centre 31000, 17000
  expect(turned.some((p) => Math.abs(p.x - 46000) < 1 && Math.abs(p.y + 13000) < 1)).toBe(true);
});

it("versi yang dipilih ditulis di DXF yang dikirim", async () => {
  says(200, "AC1032");
  await dxfToDwg("9\r\n$ACADVER\r\n1\r\nAC1015\r\n0\r\nEOF", "AC1032");
  expect(await (fetch as any).mock.calls[0][1].body.text()).toContain("$ACADVER\r\n1\r\nAC1032");
});
