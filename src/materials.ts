// An EPC's own material data, read from its own datasheets. The forms, the reading and the unit conversion are the
// server's; this moves JSON and turns a saved material into the fields a design has.
import { engineFetch, engineJson } from "./engine/client";
import type { Sheet } from "./v2/mountingCatalog";

export interface MaterialField { key: string; label: string; unit: string; type: "number" | "integer" | "text" | "choice"; options?: string[] }
/** `component`: a module or inverter, saved in the component catalogue because the calculation reads it there. */
export interface MaterialKind { key: string; label: string; component: boolean; fields: MaterialField[] }
/** `check`: whether the page's own text has the number. `image`: that page has no text. `none`: words, not looked up. */
export interface ReadField { value: number | string; printed: string; page: number; check: "text" | "missing" | "image" | "none" }
export interface ReadItem { manufacturer: string; model: string; fields: Record<string, ReadField>; notes: string[] }
export interface Extraction {
  id: string; kind: string; filename: string; status: "queued" | "running" | "done" | "failed"; error: string | null;
  result: { items: ReadItem[]; first_page: number; last_page: number; page_limit_reached: boolean; failed_pages: Array<[number, number]> } | null;
}
export interface Material { id: string; kind: string; manufacturer: string; model: string; specs: Record<string, { value: number | string; source: string }> }
export interface NewMaterial { kind: string; manufacturer: string; model: string; specs: Record<string, number | string>; source: string; extraction_id?: string; item?: number }

/** The proxy in front of the engine takes no larger body. */
export const MAX_FILE_MB = 20;

export const fetchKinds = () => engineJson<{ kinds: MaterialKind[]; ai_available: boolean; max_pages: number }>("materials/kinds");
export const fetchMaterials = async (kind = "") => (await engineJson<{ materials: Material[] }>(`materials?kind=${encodeURIComponent(kind)}`)).materials;
export const saveMaterial = (m: NewMaterial) => engineJson<Material>("materials", { method: "POST", json: m });
export const deleteMaterial = async (id: string) => { await engineFetch(`materials/${id}`, { method: "DELETE" }); };
export const pageUrl = (id: string, page: number) => `/api/design/engine/materials/extractions/${id}/pages/${page}`;

/** Uploads a datasheet and waits until it was read. */
export async function readDatasheet(file: File, kind: string, firstPage: number, onStatus: (s: Extraction["status"]) => void, signal: AbortSignal): Promise<Extraction> {
  const q = new URLSearchParams({ kind, filename: file.name, first_page: String(firstPage) });
  const { id } = await engineJson<{ id: string }>(`materials/extractions?${q}`, { method: "POST", raw: file, headers: { "Content-Type": "application/octet-stream" }, signal });
  for (;;) {
    const x = await engineJson<Extraction>(`materials/extractions/${id}`, { signal });
    if (x.status === "done") return x;
    if (x.status === "failed") throw new Error(x.error ?? "Berkas tidak bisa dibaca.");
    onStatus(x.status);
    await new Promise((r) => setTimeout(r, 2500));
    signal.throwIfAborted();
  }
}

const OPTION: Record<string, string> = {
  allowable: "beban izin", design: "beban desain", characteristic: "karakteristik", ultimate: "beban patah (ultimate)", unknown: "tidak disebut",
  mid: "mid clamp", end: "end clamp", rail: "rel", rail_joint: "sambungan rel", roof_hook: "roof hook", l_foot: "L-foot", seam_clamp: "klem seam",
  copper: "tembaga", aluminum: "aluminium", earth: "pembumian", other: "lainnya", disconnector: "pemisah (isolator)", carport: "carport", ground: "ground mount",
};
export const optionText = (v: string) => OPTION[v] ?? (/^[a-z]{2,4}$/.test(v) ? v.toUpperCase() : v);
export const typed = (v: number | string | undefined) => (typeof v === "number" ? String(v).replace(".", ",") : v ?? "");
export const specText = (f: MaterialField, v: number | string) => (f.type === "choice" ? optionText(String(v)) : `${typed(v)}${f.unit ? ` ${f.unit}` : ""}`);

/** A number as typed in Indonesian. "1.500" could be either, so it is refused instead of guessed. */
export function readNumber(raw: string): number | null {
  const s = raw.trim();
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
  const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
  return s && Number.isFinite(n) && n >= 0 ? n : null;
}

const nameOf = (m: Material) => `${m.manufacturer} ${m.model}`;
const number = (m: Material, key: string) => (typeof m.specs[key]?.value === "number" ? (m.specs[key].value as number) : null);
const cited = (m: Material, keys: string[]) => [...new Set(keys.map((k) => m.specs[k]?.source).filter(Boolean))].join("; ");

/** A rail or tray of the organisation, as a datasheet the design can name. null when it has none of the numbers used. */
export function ownSheet(m: Material): Sheet | null {
  const base = { id: `own:${m.id}`, label: nameOf(m), title: nameOf(m), edition: "datasheet perusahaan Anda", notes: [] };
  const mm = number(m, "length_mm"), inRange = mm !== null && mm >= 1000 && mm <= 12000;
  if (m.kind === "mounting" && m.specs.mounting_type?.value === "rail") {
    const kg = number(m, "weight_kg_per_m");
    if (!inRange && kg === null) return null;
    return { ...base, kind: "rail", page: cited(m, [...(inRange ? ["length_mm"] : []), "weight_kg_per_m"]), mounting: { ...(inRange ? { railStockM: mm / 1000 } : {}), ...(kg !== null ? { railKgPerM: kg } : {}) } };
  }
  if (m.kind === "cable_tray" && inRange) return { ...base, kind: "tray", page: cited(m, ["length_mm"]), site: { trayLenM: mm / 1000 } };
  return null;
}

export interface ClampCapacity { clampUpliftN: number | null; clampShearN: number | null; clampBasis: "" | "izin" | "reduksi"; clampSource: string }
/** Capacity of a clamp with what kind of capacity it is. A breaking load is not one the check can use, so its kind stays open. */
export function clampCapacity(m: Material): { values: ClampCapacity; warning: string } | null {
  const up = number(m, "uplift_capacity_n"), shear = number(m, "shear_capacity_n");
  if (up === null && shear === null) return null;
  const basis = String(m.specs.capacity_basis?.value ?? "unknown"), clampBasis = basis === "allowable" ? "izin" as const : basis === "design" ? "reduksi" as const : "" as const;
  const warning = [
    clampBasis ? "" : `Kapasitas di datasheet ini ${optionText(basis)}, bukan beban izin. Minta ahli struktur menentukan nilai yang dipakai.`,
    up === null || shear === null ? `Datasheet tidak memuat kapasitas ${up === null ? "hisap" : "geser"}.` : "",
  ].filter(Boolean).join(" ");
  return { values: { clampUpliftN: up, clampShearN: shear, clampBasis, clampSource: `${nameOf(m)}, ${optionText(basis)}, ${cited(m, ["uplift_capacity_n", "shear_capacity_n"])}`.slice(0, 200) }, warning };
}
