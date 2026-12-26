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
export interface VendorBom { vendor: string; geometryId: string; rows: VendorRow[]; /** Estimate lines of the bill of quantities that stay beside the vendor's. */ keep?: string[] }
export const vendorBomOf = (l: SavedLayout | null | undefined): VendorBom | null => {
  const b = (l?.settings as any)?.vendorBom;
  return b && typeof b.vendor === "string" && typeof b.geometryId === "string" && Array.isArray(b.rows) && b.rows.every((r: any) => r && typeof r.description === "string" && r.quantity >= 0) ? b : null;
};

const HEAD = ["Kode", "Uraian", "Satuan", "Jumlah"] as const;
/** The sheet to send with the geometry: the maker fills the rows, and leaves the two lines on top as they are. */
export const bomExample = (g: { geometryId: string; moduleCount: number }) =>
  `\uFEFFKode geometri;${g.geometryId}\r\nJumlah modul;${g.moduleCount}\r\nNama vendor;\r\n\r\n${HEAD.join(";")}\r\n`;

/** The same content from the example table. */
function fromTable(text: string): any {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/), sep = lines.some((l) => l.includes(";")) ? ";" : ",";
  const rows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
  const top = (name: string) => rows.find((r) => r[0]?.toLowerCase() === name)?.[1] ?? "";
  const head = rows.findIndex((r) => r.some((c) => c.toLowerCase() === "uraian") && r.some((c) => c.toLowerCase() === "jumlah"));
  if (head < 0) return null;
  const at = (name: string) => rows[head].findIndex((c) => c.toLowerCase() === name.toLowerCase()), [code, desc, unit, qty] = HEAD.map(at);
  return {
    geometryId: top("kode geometri"), moduleCount: Number(top("jumlah modul")), vendor: top("nama vendor") || undefined,
    rows: rows.slice(head + 1).filter((r) => r.some(Boolean)).map((r) => ({ code: r[code] ?? "", description: r[desc], unit: r[unit] || "pcs", quantity: r[qty] ? Number(sep === ";" ? r[qty].replace(",", ".") : r[qty]) : NaN })),
  };
}

/**
 * The example table as CSV, or the same fields as JSON.
 * A bill made for another drawing is refused: its quantities would be for modules that are not there.
 */
export function readVendorBom(text: string, fileName: string, current: { geometryId: string; moduleCount: number }): { bom: VendorBom } | { error: string } {
  let v: any;
  try { v = JSON.parse(text); } catch { v = fromTable(text); }
  if (!v) return { error: "Berkasnya tidak dikenali. Kirim contoh tabel BOM ke vendor, lalu unggah yang sudah diisi." };
  if (!v.geometryId || !v.moduleCount) return { error: "Kode geometri atau jumlah modul tidak ada. Kirim contoh tabel BOM yang baru diunduh ke vendor." };
  if (v.moduleCount !== current.moduleCount) return { error: `BOM ini untuk ${v.moduleCount} modul, di layout ada ${current.moduleCount}. Unduh geometri lagi dan kirim ke vendor.` };
  if (v.geometryId !== current.geometryId) return { error: "BOM dibuat dari gambar yang berbeda. Unduh geometri lagi dan kirim ke vendor." };
  const rows = Array.isArray(v.rows) ? v.rows : [];
  if (!rows.length || !rows.every((r: any) => r && typeof r.description === "string" && r.description.trim() && Number.isFinite(r.quantity) && r.quantity >= 0)) return { error: "Setiap baris perlu uraian dan jumlah berupa angka." };
  return { bom: { vendor: String(v.vendor ?? fileName.replace(/\.[a-z]+$/i, "")), geometryId: v.geometryId, rows: rows.map((r: any) => ({ code: String(r.code ?? ""), description: r.description.trim(), unit: String(r.unit ?? "pcs"), quantity: r.quantity })) } };
}
