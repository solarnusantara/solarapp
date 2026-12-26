// A finished example to look around in: roof, tank that casts shade, bills, a measured-looking load and prices.
// Every number in it is made up, and the project says so in its name and in its survey notes.
import * as api from "../api";
import type { Project } from "../api";
import { AUTHENTIC_PV_MODULES } from "../pvDatabase";
import { DEFAULT_ASSUMPTIONS } from "./economics";
import { storeLoad, totalOf, type LoadFile } from "./load";
import { emptyMonths } from "./calculator";
import { starterLayout } from "./quickStart";

const KWP = 400, AT = { lat: -6.3275, lng: 107.1503 }, YEAR = 2025, CAPEX_PER_KWP = 10_000_000;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Two shifts from Monday to Saturday, and what is never switched off. */
export function sampleLoad(): LoadFile {
  const first = new Date(Date.UTC(YEAR, 0, 1)).getUTCDay();
  const hourly = Array.from({ length: 8760 }, (_, i) => {
    const h = i % 24, sunday = (Math.floor(i / 24) + first) % 7 === 0;
    return sunday ? 60 : h >= 7 && h < 16 ? (h === 12 ? 260 : 340) : h >= 16 && h < 23 ? 240 : 80;
  });
  return { name: "Contoh pabrik dua shift, data buatan", stepMin: 60, utcOffsetH: 7, hourly };
}
export function sampleBills(load: LoadFile): api.PowerCalculatorData {
  const months = emptyMonths();
  let day = 0;
  months.forEach((m, i) => { m.kwhTotal = Math.round(totalOf(load.hourly.slice(day * 24, (day + DAYS[i]) * 24))); m.opHoursPerDay = 16; day += DAYS[i]; });
  return { customerName: "Pabrik Contoh", address: "Cikarang", plnId: "", installedKva: 555, tariffGroup: "I-3/TM", dataYear: YEAR, months };
}
export function sampleLayout(): any {
  const module = AUTHENTIC_PV_MODULES.find((m) => m.id === "longi-lr8-66hgd-620") ?? AUTHENTIC_PV_MODULES.find((m) => m.powerWp >= 500)!;
  const l = starterLayout({ at: AT, address: "Cikarang, Jawa Barat", kwp: KWP, ground: false, module }) as any, poly = l.segments[0].polygon as Array<{ x: number; y: number }>;
  const { starter: _s, ...settings } = l.settings, x = Math.min(...poly.map((p) => p.x)), y = Math.min(...poly.map((p) => p.y));
  // North of the modules, where the sun of June comes from.
  // Both the drawings and the full calculation know this inverter.
  const electricalConfig = { ...l.electricalConfig, inverterId: "huawei-sun2000-150k-mg0", inverterCount: 2 };
  return { ...l, electricalConfig, segments: [{ ...l.segments[0], id: "seg-contoh", name: "Atap contoh" }], obstacles: [{ id: 1, x: x + 4000, y: y - 3000, w: 2500, h: 2500, label: "Tangki air", heightM: 3, visible: true }],
    settings: { ...settings, survey: { heightM: 9, roofType: "Metal, bentang lebar", notes: "Proyek contoh. Semua angka buatan, bukan data pelanggan." } } };
}

export async function createSample(taken: string[]): Promise<Project> {
  const name = (n: number) => `Contoh pabrik ${KWP} kWp${n > 1 ? ` ${n}` : ""}`;
  let n = 1;
  while (taken.includes(name(n))) n++;
  const p = await api.createProject({ name: name(n), client_name: "Pabrik Contoh", type: "Rooftop", connection_type: "On-Grid", capacity: KWP, status: "Planning", address: "Cikarang, Jawa Barat", city: "Cikarang", ...AT });
  try {
    const file = sampleLoad(), layout = sampleLayout();
    const load = await storeLoad(p.id, { file, peakKw: Math.max(...file.hourly), measured: 8760, unit: "kwh", notes: [] });
    const ok = await Promise.all([
      api.postWholeLayout(p.id, { ...layout, projectId: p.id, settings: { ...layout.settings, load } }),
      api.saveProjectCalculator(p.id, sampleBills(file)),
      api.saveProjectEconomics(p.id, { ...DEFAULT_ASSUMPTIONS, tariffIdr: 0, capexIdr: KWP * CAPEX_PER_KWP, capacityKwp: KWP, annualKwh: 0 }),
    ]);
    if (!ok.every(Boolean)) throw new Error("Isi proyek contoh tidak tersimpan.");
  } catch (e) {
    await api.deleteProject(p.id, true).catch(() => {});
    throw e;
  }
  return p;
}
