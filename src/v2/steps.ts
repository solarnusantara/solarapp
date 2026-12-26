// The four project steps and their tabs, plus where an old address leads.
export type ModuleId =
  | "dashboard" | "projects" | "calculator" | "layout" | "layout3d" | "electrical" | "cable" | "protection"
  | "structure" | "cad" | "boq" | "economics" | "survey" | "tray" | "breaker" | "mounting" | "report"
  | "components" | "settings" | "admin"
  | "location" | "string" | "battery" | "sld" | "energy" | "tools" | "calc" | "proposal" | "stringtest" | "asbuilt" | "drone" | "site" | "kajian";

export type StepId = "lokasi" | "layout" | "listrik" | "hasil";
export interface Tab { id: ModuleId; label: string; /** A divider before it: numbers, drawings, documents. */ sep?: true }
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
    { id: "kajian", label: "Kajian PLN" },
    { id: "stringtest", label: "Uji string" },
  ] },
  { id: "hasil", label: "Hasil", tabs: [
    { id: "energy", label: "Energi" },
    { id: "economics", label: "Ekonomi" },
    { id: "boq", label: "BoQ" },
    { id: "cad", label: "Gambar", sep: true },
    { id: "asbuilt", label: "As-built" },
    { id: "report", label: "Laporan", sep: true },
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

const MOVED: Partial<Record<ModuleId, ModuleId>> = {
  projects: "dashboard", electrical: "string", tray: "tools", breaker: "tools",
};
/** Links made before a screen moved open the screen that replaced it. */
export const moduleFor = (m: ModuleId): ModuleId => MOVED[m] ?? m;
