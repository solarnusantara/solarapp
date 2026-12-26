// The four project steps and their tabs, plus the routes each interface understands.
export type ModuleId =
  | "dashboard" | "projects" | "calculator" | "layout" | "layout3d" | "electrical" | "cable" | "protection"
  | "structure" | "cad" | "boq" | "economics" | "survey" | "tray" | "breaker" | "mounting" | "report"
  | "components" | "settings" | "admin"
  // v2 only
  | "location" | "string" | "battery" | "sld" | "energy" | "tools" | "calc" | "proposal" | "stringtest" | "asbuilt" | "drone" | "site";

export type StepId = "lokasi" | "layout" | "listrik" | "hasil";
export interface Tab { id: ModuleId; label: string }
export interface Step { id: StepId; label: string; tabs: Tab[] }

export const STEPS: readonly Step[] = [
  { id: "lokasi", label: "Lokasi", tabs: [
    { id: "location", label: "Peta dan cuaca" },
    { id: "survey", label: "Survey" },
    { id: "site", label: "Data lapangan" },
    { id: "calculator", label: "Kalkulator daya" },
  ] },
  { id: "layout", label: "Layout", tabs: [
    { id: "layout", label: "Atap dan modul" },
    { id: "drone", label: "Drone" },
    { id: "layout3d", label: "3D dan bayangan" },
    { id: "mounting", label: "Struktur dan mounting" },
    { id: "structure", label: "Beban struktur" },
  ] },
  { id: "listrik", label: "Listrik", tabs: [
    { id: "string", label: "String" },
    { id: "cable", label: "Kabel" },
    { id: "protection", label: "Proteksi dan grounding" },
    { id: "battery", label: "Baterai" },
    { id: "sld", label: "SLD" },
    { id: "stringtest", label: "Uji string" },
  ] },
  { id: "hasil", label: "Hasil", tabs: [
    { id: "energy", label: "Energi" },
    { id: "economics", label: "Ekonomi" },
    { id: "boq", label: "BoQ" },
    { id: "cad", label: "Gambar" },
    { id: "asbuilt", label: "As-built" },
    { id: "report", label: "Laporan" },
    { id: "proposal", label: "Proposal" },
    { id: "calc", label: "Perhitungan" },
  ] },
];

export const TOP_NAV: readonly Tab[] = [
  { id: "dashboard", label: "Proyek" },
  { id: "components", label: "Katalog" },
  { id: "tools", label: "Alat cepat" },
  { id: "settings", label: "Pengaturan" },
  { id: "admin", label: "Admin" },
];

export const stepOf = (m: ModuleId): Step | null => STEPS.find((s) => s.tabs.some((t) => t.id === m)) ?? null;

export function nextStep(m: ModuleId): Step | null {
  const i = STEPS.findIndex((s) => s.tabs.some((t) => t.id === m));
  return i >= 0 ? STEPS[i + 1] ?? null : null;
}

const TO_V1: Partial<Record<ModuleId, ModuleId>> = {
  location: "calculator", site: "survey", string: "layout", battery: "layout", sld: "cad", stringtest: "cad", asbuilt: "cad", drone: "layout", energy: "report", calc: "report", proposal: "report", tools: "dashboard", electrical: "layout",
};
const TO_V2: Partial<Record<ModuleId, ModuleId>> = {
  projects: "dashboard", electrical: "string", tray: "tools", breaker: "tools",
};
/** A link made in one interface opens the closest screen in the other. */
export const moduleFor = (ui: "v1" | "v2", m: ModuleId): ModuleId => (ui === "v2" ? TO_V2 : TO_V1)[m] ?? m;
