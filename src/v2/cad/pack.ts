// The whole set in one file to send: the PDF with every sheet, and every sheet as DWG and DXF.
import { strToU8, zip, type Zippable } from "fflate";
import { dxfToDwg } from "../dwg";
import { toDxf } from "./dxfOut";
import { sheetsPdf } from "./pdf";
import type { PaperName } from "./paper";
import type { Ent, View } from "./pen";

/** The server makes the DWG files; more at once would only wait there. */
const AT_ONCE = 4;
const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const safe = (t: string) => t.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();

export const sheetFile = (no: string, title: string) => safe(`${no} ${title}`);

export async function packSet(sheets: Array<{ no: string; title: string; ents: Ent[]; view: View; paper?: PaperName }>, name: string, step: (text: string) => void, make: { dwg?: (dxf: string) => Promise<Blob>; pdf?: typeof sheetsPdf; /** Other files that travel with it. */ extra?: Record<string, Uint8Array>; colour?: boolean } = {}): Promise<{ zip: Blob; failed: string[] }> {
  const files: Zippable = { ...make.extra }, failed: string[] = [], root = safe(`Gambar ${name}`), dwg = make.dwg ?? dxfToDwg;
  step("Membuat PDF");
  files[`${root}.pdf`] = [await bytes(await (make.pdf ?? sheetsPdf)(sheets, `Gambar ${name}`, { colour: make.colour })), { level: 0 }];
  const queue = [...sheets];
  let done = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const file = sheetFile(s.no, s.title), dxf = toDxf(s.ents, s.view, undefined, s.paper);
      files[`DXF/${file}.dxf`] = strToU8(dxf);
      // One sheet that cannot be translated must not cost the other files; its DXF is there.
      try { files[`DWG/${file}.dwg`] = await bytes(await dwg(dxf)); } catch { failed.push(s.no); }
      step(`Membuat DWG ${++done} dari ${sheets.length}`);
    }
  }));
  step("Menyatukan berkas");
  return { failed, zip: await new Promise<Blob>((ok, no) => zip(files, { level: 6 }, (e, data) => (e ? no(e) : ok(new Blob([data as BlobPart], { type: "application/zip" }))))) };
}
