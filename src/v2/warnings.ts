// What a project still needs, worked out from its data. Nothing here is a stored to-do list.
import type { StudioDesign } from "./design";
import type { EngineNote } from "../engine/designKey";
import type { Energy } from "./energy";
import { acVoltage } from "./electrical";
import { localName, num } from "./format";
import type { Shading } from "./shading";
import { LOSS_FIELDS, type ProjectLosses } from "./losses";
import type { ModuleId } from "./steps";

export interface Warning { id: string; title: string; body: string; action?: { label: string; to: ModuleId } }

export function collectWarnings(x: {
  design: StudioDesign; energy: Energy | null; energyFailed: boolean; losses: ProjectLosses; shading: Shading;
  /** Why the stored engine result is not used. */
  engine?: EngineNote | null;
}): Warning[] {
  const { design: d, energy: e, energyFailed, losses, shading, engine } = x;
  const w: Warning[] = [];
  if (!d.coords) w.push({ id: "coords", title: "Lokasi belum diisi", body: "Tanpa koordinat, cuaca dan energi tidak dihitung.", action: { label: "Isi lokasi", to: "location" } });
  if (!d.modules) w.push({ id: "layout", title: "Layout belum digambar", body: "Kapasitas, string dan energi dihitung dari modul di layout.", action: { label: "Buka Layout", to: "layout" } });
  if (d.modules && !d.moduleChosen) w.push({
    id: "module", title: "Tipe modul belum dipilih", body: d.module ? `Hitungan sementara memakai ${d.module.manufacturer} ${d.module.model}, karena daya dan ukurannya sama.` : `Tidak ada modul ${num(d.moduleWatts)} W dengan ukuran ini di katalog. Suhu dan tegangan memakai asumsi umum.`, action: { label: "Pilih modul", to: "layout" },
  });
  if (d.solution && !d.inverterChosen) w.push({
    id: "inverter", title: "Inverter belum dipilih", body: d.suggestionFits ? `Hitungan memakai saran otomatis: ${d.solution.inverterSummaryLabel}.`
      : `Tidak ada inverter di katalog yang lolos semua pemeriksaan untuk ${num(d.modules)} modul ini. Yang paling dekat: ${d.solution.inverterSummaryLabel}.`, action: { label: "Pilih inverter", to: "string" },
  });
  for (const v of d.solution?.validations ?? []) {
    if (v.status === "fail" || (v.status === "warn" && v.id !== "isc-mppt")) w.push({ id: `val-${v.id}`, title: v.label, body: v.detail, action: { label: "Periksa string", to: "string" } });
  }
  const vac = d.solution ? acVoltage(d.solution.inverter.acVoltage) : null;
  if (vac && vac > 415) w.push({
    id: "vac", title: `Keluaran inverter ${num(vac)} V`, body: "Jaringan tegangan rendah PLN 400 V. Perlu trafo atau inverter lain.", action: { label: "Ganti inverter", to: "string" },
  });
  if (energyFailed) w.push({ id: "sim", title: "Simulasi energi gagal", body: "Server simulasi atau data cuaca tidak menjawab. Angka energi dikosongkan." });
  if (e?.source === "hourly") {
    const shaded = shading.state === "ok" && !losses.own.has("shadingLossPct");
    if (shading.state === "need" && !losses.own.has("shadingLossPct")) w.push({
      id: "shading", title: "Bayangan belum dihitung", body: `Tinggi belum diisi: ${[...new Set(shading.missing)].slice(0, 4).map(localName).join(", ")}${new Set(shading.missing).size > 4 ? " dan lainnya" : ""}. Sementara ini memakai asumsi.`,
      action: shading.missing.length === 1 && shading.missing[0].startsWith("Tinggi atap") ? { label: "Isi di Survey", to: "survey" } : { label: "Buka Layout", to: "layout" },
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
  // NASA gives direct, diffuse and total light separately and they do not add up; the engine works from the first two.
  if (e?.weatherSource?.startsWith("nasa_power")) w.push({
    id: "weather-nasa", title: "Energi dari cuaca NASA cenderung terlalu rendah", body: "Cahaya langsung dan sebar di data NASA lebih kecil dari totalnya, dan engine memakai keduanya. Pakai PVGIS atau berkas cuaca lain untuk angka akhir.", action: { label: "Ganti cuaca", to: "calc" },
  });
  if (engine) w.push({ ...engine, action: { label: "Buka Perhitungan", to: "calc" } });
  return w;
}
