// Geometry out to a racking maker's design tool, and their bill of material back in.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";

export function vendorGeometry(d: StudioDesign, layout: SavedLayout | null) {
  const segments = ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false).map((s) => ({
    name: s.name, tiltDeg: s.tilt, azimuthDeg: s.azimuth, outlineMm: s.polygon.map((p: any) => [Math.round(p.x), Math.round(p.y)]),
    modulesMm: (s.panels as any[]).map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h), Math.round((p.rot ?? 0) * 100) / 100]),
  }));
  const body = { module: { model: d.module ? `${d.module.manufacturer} ${d.module.model}` : null, watts: d.moduleWatts, widthMm: d.moduleWidthMm, heightMm: d.moduleHeightMm }, moduleCount: d.modules, segments };
  return { format: "sonus-geometry-1", geometryId: hash(JSON.stringify(body)), ...body };
}
/** Short fingerprint: it changes when any module or edge does. */
function hash(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

export interface VendorRow { code: string; description: string; unit: string; quantity: number }
export interface VendorBom { vendor: string; geometryId: string; rows: VendorRow[] }
export const vendorBomOf = (l: SavedLayout | null | undefined): VendorBom | null => {
  const b = (l?.settings as any)?.vendorBom;
  return b && typeof b.vendor === "string" && typeof b.geometryId === "string" && Array.isArray(b.rows) && b.rows.every((r: any) => r && typeof r.description === "string" && r.quantity >= 0) ? b : null;
};

/**
 * JSON: {geometryId, moduleCount, vendor, rows: [{code, description, unit, quantity}]}.
 * A bill made for another drawing is refused: its quantities would be for modules that are not there.
 */
export function readVendorBom(text: string, fileName: string, current: { geometryId: string; moduleCount: number }): { bom: VendorBom } | { error: string } {
  let v: any;
  try { v = JSON.parse(text); } catch { return { error: "Berkasnya bukan JSON. Minta vendor mengirim BOM dengan format yang sama." }; }
  if (v?.moduleCount !== current.moduleCount) return { error: `BOM untuk ${v?.moduleCount ?? "?"} modul, di layout ada ${current.moduleCount}. Unduh geometri lagi dan kirim ke vendor.` };
  if (v.geometryId !== current.geometryId) return { error: "BOM dibuat dari geometri yang berbeda. Unduh geometri lagi dan kirim ke vendor." };
  const rows = Array.isArray(v.rows) ? v.rows : [];
  if (!rows.length || !rows.every((r: any) => r && typeof r.description === "string" && r.description.trim() && Number.isFinite(r.quantity) && r.quantity >= 0)) return { error: "Setiap baris perlu description dan quantity berupa angka." };
  return { bom: { vendor: String(v.vendor ?? fileName), geometryId: v.geometryId, rows: rows.map((r: any) => ({ code: String(r.code ?? ""), description: r.description.trim(), unit: String(r.unit ?? "pcs"), quantity: r.quantity })) } };
}
