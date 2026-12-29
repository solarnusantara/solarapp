// What a project still needs, worked out from its data. Nothing here is a stored to-do list.
import { conversionOf } from "./mlpe";
import type { StudioDesign } from "./design";
import type { EngineNote } from "../engine/designKey";
import type { Energy } from "./energy";
import { acVoltage } from "./electrical";
import { localName, num } from "./format";
import { NO_SLOPE, type Shading } from "./shading";
import { LOSS_FIELDS, type ProjectLosses } from "./losses";
import type { ModuleId } from "./steps";

/**
 * How serious an entry is. "limit": something is outside what it may be. "note": something to know about a calculation.
 * "missing": an input not filled in or a choice not made. Required, so that a new warning cannot forget it.
 */
export type Level = "limit" | "note" | "missing";
/** In the order they are shown: the dangerous one first. */
export const LEVELS: ReadonlyArray<{ id: Level; one: string; head: string }> = [
  { id: "limit", one: "di luar batas", head: "Di luar batas" },
  { id: "note", one: "catatan hitungan", head: "Catatan hitungan" },
  { id: "missing", one: "isian kurang", head: "Isian kurang" },
];
/** What a list adds up to: an entry can stand for all the inputs one screen still lacks. */
export const tally = (list: Array<{ n?: number }>): number => list.reduce((a, w) => a + (w.n ?? 1), 0);
export const ofLevel = <T extends { level: Level }>(list: T[], level: Level): T[] => list.filter((w) => w.level === level);
/** "Drop tegangan di luar batas" when it is the only one and has a name, otherwise the count. */
export const countLabel = (list: Array<Pick<Warning, "level" | "name" | "n">>): string => {
  const { id, one } = LEVELS.find((l) => l.id === list[0].level)!;
  return id === "limit" && list.length === 1 && list[0].name ? `${list[0].name} ${one}` : `${tally(list)} ${one}`;
};

/**
 * The level of an electrical check that did not pass. "warn" means three different things there: over a limit, a figure
 * nobody typed, or a design choice worth knowing. A check this does not know counts as over the limit.
 */
export function verdictLevel(v: { id: string; status: string; label: string }): Level {
  if (v.status === "fail") return "limit";
  // Clipped energy, and a current the maker's inverter clips; neither is a limit that may not be passed.
  if (v.id === "dc-ac" || v.id === "isc-mppt") return "note";
  if (v.id === "manual-strings") return v.label.includes("tidak dipakai") ? "note" : "missing";
  if (v.id.startsWith("inverter-gap") || /belum bisa (diperiksa|dihitung)/.test(v.label)) return "missing";
  // The drop check also warns when the combiner cable has no length yet, with nothing over the limit.
  if (v.id === "vdrop" && !v.label.includes("di atas batas")) return "missing";
  return "limit";
}
/** What a single failed check is called in "... di luar batas". */
const CHECK_NAME: Record<string, string> = { "voc-cold": "Voc string", "vmp-mppt": "Tegangan MPPT", "mppt-inputs": "Jumlah string", vdrop: "Drop tegangan", "opt-drop": "Drop tegangan", "micro-drop": "Drop cabang AC", "ac-cable": "Kabel AC" };

export interface Warning { id: string; level: Level; /** How many inputs it stands for, when more than one. */ n?: number; /** Short subject, for a value out of limits. */ name?: string; title: string; body: string; action?: { label: string; to: ModuleId; /** The control that solves it, as in places.ts. */ at?: string; press?: string[] }; /** Project whose roof type is asked right in the message. */ roofTypeOf?: string }

export function collectWarnings(x: {
  design: StudioDesign; energy: Energy | null; energyFailed: boolean; losses: ProjectLosses; shading: Shading;
  /** Why the stored engine result is not used. */
  engine?: EngineNote | null;
  projectId?: string | null;
}): Warning[] {
  const { design: d, energy: e, energyFailed, losses, shading, engine } = x;
  const w: Warning[] = [];
  if (!d.coords) w.push({ id: "coords", level: "missing", title: "Lokasi belum diisi", body: "Tanpa koordinat, cuaca dan energi tidak dihitung.", action: { label: "Isi lokasi", to: "location" } });
  if (!d.modules) w.push({ id: "layout", level: "missing", title: "Layout belum digambar", body: "Kapasitas, string dan energi dihitung dari modul di layout.", action: { label: "Buka Layout", to: "layout" } });
  if (d.modules && !d.moduleChosen) w.push({
    id: "module", level: "missing", title: "Tipe modul belum dipilih", body: d.module ? `Hitungan sementara memakai ${d.module.manufacturer} ${d.module.model}, karena daya dan ukurannya sama.` : `Tidak ada modul ${num(d.moduleWatts)} W dengan ukuran ini di katalog. Suhu dan tegangan memakai asumsi umum.`, action: { label: "Pilih modul", to: "layout", at: "Modul" },
  });
  if (d.solution && !d.inverterChosen) w.push({
    id: "inverter", level: "missing", title: "Inverter belum dipilih", body: d.suggestionFits ? `Hitungan memakai saran otomatis: ${d.solution.inverterSummaryLabel}.`
      : `Tidak ada inverter di katalog yang lolos semua pemeriksaan untuk ${num(d.modules)} modul ini. Yang paling dekat: ${d.solution.inverterSummaryLabel}.`, action: { label: "Pilih inverter", to: "string", at: "Pilihan inverter" },
  });
  for (const v of d.solution?.validations ?? d.micro?.checks ?? []) {
    if (v.status === "fail" || (v.status === "warn" && v.id !== "isc-mppt")) w.push({ id: `val-${v.id}`, level: verdictLevel(v), name: CHECK_NAME[v.id], title: v.label, body: v.detail, action: { label: "Periksa string", to: "string", at: "Pemeriksaan string" } });
  }
  if (d.slopeUnknown.length) w.push({ id: "roof-slope", level: "missing", title: NO_SLOPE, body: `Tinggi modul di ${d.slopeUnknown.slice(0, 4).map(localName).join(", ")}${d.slopeUnknown.length > 4 ? " dan lainnya" : ""} belum diketahui. Dak beton berarti atap datar, metal atau genteng berarti atap miring.`, roofTypeOf: x.projectId ?? undefined });
  const conv = conversionOf(d);
  if (conv.kind === "unknown") w.push({ id: "mlpe-data", level: "missing", title: d.micro ? "Energi mikroinverter butuh datasheet" : "Energi optimiser butuh datasheet", body: `Isi ${conv.missing.map((m) => m.text).join(", ")}. Sampai itu terisi, energi tidak dihitung.`, action: { label: "Isi datasheet", to: "string" } });
  const vac = d.solution ? acVoltage(d.solution.inverter.acVoltage) : null;
  if (vac && vac > 415) w.push({
    id: "vac", level: "limit", name: "Tegangan inverter", title: `Keluaran inverter ${num(vac)} V`, body: "Jaringan tegangan rendah PLN 400 V. Perlu trafo atau inverter lain.", action: { label: "Ganti inverter", to: "string", at: "Pilihan inverter" },
  });
  if (energyFailed) w.push({ id: "sim", level: "note", title: "Simulasi energi gagal", body: "Server simulasi atau data cuaca tidak menjawab. Angka energi dikosongkan." });
  if (e?.source === "hourly") {
    const shaded = shading.state === "ok" && !losses.own.has("shadingLossPct");
    if (shading.state === "need" && shading.missing.some((m) => m !== NO_SLOPE) && !losses.own.has("shadingLossPct")) w.push({
      id: "shading", level: "missing", title: "Bayangan belum dihitung", body: `Tinggi belum diisi: ${[...new Set(shading.missing.filter((m) => m !== NO_SLOPE))].slice(0, 4).map(localName).join(", ")}${new Set(shading.missing).size > 4 ? " dan lainnya" : ""}. Sementara ini memakai asumsi.`,
      action: shading.missing.length === 1 && shading.missing[0].startsWith("Tinggi atap") ? { label: "Isi di Survey", to: "survey" } : { label: "Isi tingginya", to: "layout", at: "Tinggi bangunan dan parapet" },
    });
    const VARIABILITY_KEYS = new Set(["weatherVariabilityPct", "systemVariabilityPct"]);
    const energyLossFields = LOSS_FIELDS.filter((f) => !VARIABILITY_KEYS.has(f.key));
    const ownEnergyCount = energyLossFields.filter((f) => losses.own.has(f.key)).length;
    const openEnergy = Math.max(0, energyLossFields.length - ownEnergyCount - (shaded ? 1 : 0));
    const varFields = LOSS_FIELDS.filter((f) => VARIABILITY_KEYS.has(f.key));
    const openVar = varFields.filter((f) => !losses.own.has(f.key)).length;
    if (losses.onlyHere) w.push({
      id: "conditions", level: "note", title: "Kondisi rugi hanya ada di browser ini", body: "Orang lain di proyek ini melihat angka energi yang berbeda. Simpan ke proyek.", action: { label: "Buka kondisi rugi", to: "energy" },
    });
    else if (openEnergy) w.push({
      id: "conditions", level: "note",
      title: `${openEnergy} dari ${energyLossFields.length} asumsi rugi masih bawaan`,
      body: `Lihat baris bertanda Asumsi bawaan di tabel Rugi-rugi.${openVar > 0 ? ` Selain itu, ${openVar} asumsi variabilitas P75/P90/P99 belum diisi khusus proyek.` : ""}`,
      action: { label: "Isi kondisi rugi", to: "energy" },
    });
    else if (openVar) w.push({
      id: "conditions", level: "note",
      title: `${openVar} asumsi variabilitas P75/P90/P99 masih bawaan`,
      body: "Digunakan untuk menghitung rentang ketidakpastian P75/P90/P99, bukan rugi energi.",
      action: { label: "Isi kondisi rugi", to: "energy" },
    });
  }
  if (e?.exportCutKwh && e.exportCutKwh > 0.01 * e.p50Kwh) {
    const before = e.p50Kwh + e.exportCutKwh;
    w.push({
      id: "export", level: "note", title: `Zero export memotong ${num(e.exportCutKwh / 1000, 1)} MWh (${num((e.exportCutKwh / before) * 100, 1)} %)`,
      body: `Tanpa potongan ${num(before / 1000, 1)} MWh. P50 dan PR di sini sudah dipotong menurut beban yang diisi di Perhitungan.`, action: { label: "Buka Perhitungan", to: "calc" },
    });
  }
  // NASA gives direct, diffuse and total light separately and they do not add up; runs from before the fix used the first two.
  if (e?.weatherShort) w.push({
    id: "weather-nasa", level: "note", title: "Energi terlalu rendah sekitar 10 %", body: "Dihitung sebelum pembacaan data cuaca NASA dibetulkan. Hitung ulang. Kalau cuaca NASA dipilih sendiri, ambil ulang dulu di Perhitungan.", action: { label: "Buka Perhitungan", to: "calc" },
  });
  if (engine) w.push({ ...engine, level: "note", action: { label: "Buka Perhitungan", to: "calc" } });
  return w;
}
