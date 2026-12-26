// DWG is a closed binary format, so the server translates it; everything here keeps working on DXF.
import { ENGINE_BASE } from "../engine/client";

const MAX_BYTES = 20 * 1024 * 1024;
const WHY: Record<string, string> = {
  dwg_conversion_failed: "File DWG ini tidak bisa dibaca utuh. Di CAD, simpan ulang sebagai DWG 2018 atau DXF, lalu coba lagi.",
  dxf_invalid: "Lembar ini tidak bisa diubah menjadi DWG. Unduh DXF-nya.",
};
async function convert(direction: "dwg-to-dxf" | "dxf-to-dwg", body: Blob): Promise<Response> {
  if (body.size > MAX_BYTES) throw new Error("Filenya lebih dari 20 MB. Buang layer yang tidak perlu di CAD, lalu simpan ulang.");
  const r = await fetch(`${ENGINE_BASE}cad/${direction}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body }).catch(() => null);
  if (r?.ok && !r.redirected) return r;
  const b = await r?.json().catch(() => null);
  throw new Error(WHY[b?.error] ?? (r?.redirected || r?.status === 401 ? "Sesi berakhir. Masuk lagi, lalu coba lagi." : "Server tidak menjawab. Coba lagi beberapa saat, atau pakai DXF."));
}
export const dwgToDxf = async (file: Blob): Promise<string> => (await convert("dwg-to-dxf", file)).text();
/** The server keeps the version the DXF names. Each of these was written from one drawing and read back whole. */
export const DWG_VERSIONS = [["AC1015", "AutoCAD 2000"], ["AC1018", "AutoCAD 2004"], ["AC1021", "AutoCAD 2007"], ["AC1024", "AutoCAD 2010"], ["AC1027", "AutoCAD 2013"], ["AC1032", "AutoCAD 2018"]] as const;
const KEY = "dwg-versi";
/** A choice of the person downloading, kept on this computer. */
export const dwgVersion = (): string => { const v = globalThis.localStorage?.getItem(KEY); return DWG_VERSIONS.some(([k]) => k === v) ? v! : "AC1015"; };
export const setDwgVersion = (v: string) => globalThis.localStorage?.setItem(KEY, v);
export const dxfToDwg = async (dxf: string, version = dwgVersion()): Promise<Blob> => (await convert("dxf-to-dwg", new Blob([dxf.replace("$ACADVER\r\n1\r\nAC1015", `$ACADVER\r\n1\r\n${version}`)]))).blob();
