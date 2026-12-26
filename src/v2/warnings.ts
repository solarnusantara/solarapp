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

export interface Warning { id: string; title: string; body: string; action?: { label: string; to: ModuleId; /** The control that solves it, as in places.ts. */ at?: string; press?: string[] }; /** Project whose roof type is asked right in the message. */ roofTypeOf?: string }

export function collectWarnings(x: {
  design: StudioDesign; energy: Energy | null; energyFailed: boolean; losses: ProjectLosses; shading: Shading;
  /** Why the stored engine result is not used. */
  engine?: EngineNote | null;
  projectId?: string | null;
}): Warning[] {
  const { design: d, energy: e, energyFailed, losses, shading, engine } = x;
  const w: Warning[] = [];
  if (!d.coords) w.push({ id: "coords", title: "Lokasi belum diisi", body: "Tanpa koordinat, cuaca dan energi tidak dihitung.", action: { label: "Isi lokasi", to: "location" } });
  if (!d.modules) w.push({ id: "layout", title: "Layout belum digambar", body: "Kapasitas, string dan energi dihitung dari modul di layout.", action: { label: "Buka Layout", to: "layout" } });
  if (d.modules && !d.moduleChosen) w.push({
    id: "module", title: "Tipe modul belum dipilih", body: d.module ? `Hitungan sementara memakai ${d.module.manufacturer} ${d.module.model}, karena daya dan ukurannya sama.` : `Tidak ada modul ${num(d.moduleWatts)} W dengan ukuran ini di katalog. Suhu dan tegangan memakai asumsi umum.`, action: { label: "Pilih modul", to: "layout", at: "Modul" },
  });
  if (d.solution && !d.inverterChosen) w.push({
    id: "inverter", title: "Inverter belum dipilih", body: d.suggestionFits ? `Hitungan memakai saran otomatis: ${d.solution.inverterSummaryLabel}.`
      : `Tidak ada inverter di katalog yang lolos semua pemeriksaan untuk ${num(d.modules)} modul ini. Yang paling dekat: ${d.solution.inverterSummaryLabel}.`, action: { label: "Pilih inverter", to: "string", at: "Pilihan inverter" },
  });
  for (const v of d.solution?.validations ?? d.micro?.checks ?? []) {
    if (v.status === "fail" || (v.status === "warn" && v.id !== "isc-mppt")) w.push({ id: `val-${v.id}`, title: v.label, body: v.detail, action: { label: "Periksa string", to: "string", at: "Pemeriksaan string" } });
  }
  if (d.slopeUnknown.length) w.push({ id: "roof-slope", title: NO_SLOPE, body: `Tinggi modul di ${d.slopeUnknown.slice(0, 4).map(localName).join(", ")}${d.slopeUnknown.length > 4 ? " dan lainnya" : ""} belum diketahui. Dak beton berarti atap datar, metal atau genteng berarti modul mengikuti kemiringan.`, roofTypeOf: x.projectId ?? undefined });
  const conv = conversionOf(d);
  if (conv.kind === "unknown") w.push({ id: "mlpe-data", title: d.micro ? "Energi mikroinverter butuh datasheet" : "Energi optimiser butuh datasheet", body: `Isi ${conv.missing.map((m) => m.text).join(", ")}. Sampai itu terisi, energi tidak dihitung.`, action: { label: "Isi datasheet", to: "string" } });
  const vac = d.solution ? acVoltage(d.solution.inverter.acVoltage) : null;
  if (vac && vac > 415) w.push({
    id: "vac", title: `Keluaran inverter ${num(vac)} V`, body: "Jaringan tegangan rendah PLN 400 V. Perlu trafo atau inverter lain.", action: { label: "Ganti inverter", to: "string", at: "Pilihan inverter" },
  });
  if (energyFailed) w.push({ id: "sim", title: "Simulasi energi gagal", body: "Server simulasi atau data cuaca tidak menjawab. Angka energi dikosongkan." });
  if (e?.source === "hourly") {
    const shaded = shading.state === "ok" && !losses.own.has("shadingLossPct");
    if (shading.state === "need" && shading.missing.some((m) => m !== NO_SLOPE) && !losses.own.has("shadingLossPct")) w.push({
      id: "shading", title: "Bayangan belum dihitung", body: `Tinggi belum diisi: ${[...new Set(shading.missing.filter((m) => m !== NO_SLOPE))].slice(0, 4).map(localName).join(", ")}${new Set(shading.missing).size > 4 ? " dan lainnya" : ""}. Sementara ini memakai asumsi.`,
      action: shading.missing.length === 1 && shading.missing[0].startsWith("Tinggi atap") ? { label: "Isi di Survey", to: "survey" } : { label: "Isi tingginya", to: "layout", at: "Tinggi bangunan dan parapet" },
    });
    const open = LOSS_FIELDS.length - losses.own.size - (shaded ? 1 : 0);
    if (losses.onlyHere) w.push({
      id: "conditions", title: "Kondisi rugi hanya ada di browser ini", body: "Orang lain di proyek ini melihat angka energi yang berbeda. Simpan ke proyek.", action: { label: "Buka kondisi rugi", to: "energy" },
    });
    else if (open) w.push({
      id: "conditions", title: `${open} dari ${LOSS_FIELDS.length} asumsi rugi masih bawaan`, body: "Lihat baris bertanda asumsi bawaan di Rugi-rugi.", action: { label: "Isi kondisi rugi", to: "energy" },
    });
  }
  if (e?.exportCutKwh && e.exportCutKwh > 0.01 * e.p50Kwh) {
    const before = e.p50Kwh + e.exportCutKwh;
    w.push({
      id: "export", title: `Zero export memotong ${num(e.exportCutKwh / 1000, 1)} MWh (${num((e.exportCutKwh / before) * 100, 1)} %)`,
      body: `Tanpa potongan ${num(before / 1000, 1)} MWh. P50 dan PR di sini sudah dipotong menurut beban yang diisi di Perhitungan.`, action: { label: "Buka Perhitungan", to: "calc" },
    });
  }
  // NASA gives direct, diffuse and total light separately and they do not add up; runs from before the fix used the first two.
  if (e?.weatherShort) w.push({
    id: "weather-nasa", title: "Energi terlalu rendah sekitar 10 %", body: "Dihitung sebelum pembacaan data cuaca NASA dibetulkan. Hitung ulang. Kalau cuaca NASA dipilih sendiri, ambil ulang dulu di Perhitungan.", action: { label: "Buka Perhitungan", to: "calc" },
  });
  if (engine) w.push({ ...engine, action: { label: "Buka Perhitungan", to: "calc" } });
  return w;
}
