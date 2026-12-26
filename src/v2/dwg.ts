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
export const dxfToDwg = async (dxf: string): Promise<Blob> => (await convert("dxf-to-dwg", new Blob([dxf]))).blob();
