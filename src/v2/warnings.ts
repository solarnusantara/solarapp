// What a project still needs, worked out from its data. Nothing here is a stored to-do list.
import type { StudioDesign } from "./design";
import type { Energy } from "./energy";
import { acVoltage } from "./electrical";
import { num } from "./format";
import { LOSS_FIELDS, type ProjectLosses } from "./losses";
import type { ModuleId } from "./steps";

export interface Warning { id: string; title: string; body: string; action?: { label: string; to: ModuleId } }

export function collectWarnings(x: {
  design: StudioDesign; energy: Energy | null; energyFailed: boolean; losses: ProjectLosses;
}): Warning[] {
  const { design: d, energy: e, energyFailed, losses } = x;
  const w: Warning[] = [];
  if (!d.coords) w.push({ id: "coords", title: "Lokasi belum diisi", body: "Tanpa koordinat, cuaca dan energi tidak dihitung.", action: { label: "Isi lokasi", to: "location" } });
  if (!d.modules) w.push({ id: "layout", title: "Layout belum digambar", body: "Kapasitas, string dan energi dihitung dari modul di layout.", action: { label: "Buka Layout", to: "layout" } });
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
    if (d.planes.length > 1) w.push({
      id: "planes", title: `${d.planes.length} arah atap dihitung sebagai satu`,
      body: `Simulasi memakai kemiringan ${num(d.tilt)}° dan azimut ${num(d.azimuth, 1)}° untuk semua modul.`,
    });
    const open = LOSS_FIELDS.length - losses.own.size;
    if (losses.onlyHere) w.push({
      id: "conditions", title: "Kondisi rugi hanya ada di browser ini", body: "Orang lain di proyek ini melihat angka energi yang berbeda. Simpan ke proyek.", action: { label: "Buka kondisi rugi", to: "energy" },
    });
    else if (open) w.push({
      id: "conditions", title: `${open} dari ${LOSS_FIELDS.length} asumsi rugi masih bawaan`, body: "Debu, bayangan, kabel dan variasi cuaca memakai asumsi umum.", action: { label: "Isi kondisi rugi", to: "energy" },
    });
  }
  if (e?.source === "engine" && d.dcKwp) {
    const ran = e.specificYield ? e.p50Kwh / e.specificYield : null;
    if (ran && Math.abs(ran / d.dcKwp - 1) > 0.005) w.push({
      id: "stale", title: "Hasil dari layout lama", body: `Dihitung untuk ${num(ran, 1)} kWp, layout sekarang ${num(d.dcKwp, 1)} kWp. Hitung ulang.`, action: { label: "Buka Layout", to: "layout" },
    });
  }
  return w;
}
