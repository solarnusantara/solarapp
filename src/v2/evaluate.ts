// The numbers of a project that is not open, worked out the same way the screens do it. Used to set versions side by side.
import type { Project } from "../api";
import { loadUsedComponents } from "../catalogSearch";
import { getEngineState } from "../engine/client";
import { engineNote } from "../engine/designKey";
import type { SavedLayout } from "../engine/layoutStore";
import { fetchStoredConditions, sharedOverrides } from "../reports/shared";
import { buildSimRequest, deriveDesign, type StudioDesign } from "./design";
import { assumptionsFrom, economics, type Assumptions, type Economics } from "./economics";
import { energyFromEngine, energyFromHourly, reportEnergy, withOverrides, type Energy } from "./energy";
import { loadOf, readLoad, type LoadChoice, type SelfUse } from "./load";
import { localLosses, lossesOf, type ProjectLosses } from "./losses";
import { reportMeta } from "./report";
import { shadingOf } from "./shading";
import { simulate } from "./simulate";
import { read, readCalculator, readEconomics } from "./stored";
import { tariffOf } from "./useTariff";
import { designedBattery } from "./battery";
import { pvSaving, usedOf } from "./pvSaving";
import { selfUseFor } from "./useStudioData";
import { weatherOf } from "./weather";

export interface Evaluation { project: Project; design: StudioDesign; energy: Energy | null; load: LoadChoice | null; selfUse: SelfUse | null; assumptions: Assumptions | null; money: Economics | null; /** Why something is missing or not comparable. */ notes: string[]; /** What the saving is computed from. */ basis?: string }

/** The hourly simulation of one layout, before the report's own PR. */
export async function hourlyEnergy(id: string, layout: SavedLayout | null, design: StudioDesign, losses: ProjectLosses, hours = false) {
  const shading = shadingOf(layout, design), shade = shading.state === "ok" && !losses.own.has("shadingLossPct") ? shading.planes : null;
  const req = buildSimRequest(design, losses.condition, shade), sim = req && await simulate(id, hours ? { ...req, includeHourly: true } : req, weatherOf(layout)?.id ?? null);
  const hourly = energyFromHourly(sim, losses.condition, losses.own, !!shade);
  return { asked: !!req, sim, energy: hourly && withOverrides(hourly, sharedOverrides(layout)) };
}

/** `given`: a layout already at hand, such as another variant of the same project. */
export async function evaluate(project: Project, given?: SavedLayout): Promise<Evaluation> {
  const id = project.id, notes: string[] = [];
  const [doc, stored, engine, saved, calc] = await Promise.all([
    given ? Promise.resolve(given as any) : read(`/api/design/projects/${encodeURIComponent(id)}/layout`).catch(() => { throw new Error(`${project.name} tidak terbaca dari server.`); }),
    fetchStoredConditions(id), getEngineState(id).then((s) => s.helio_last_result ?? null, () => null), readEconomics(id).catch(() => undefined),
    readCalculator(id).catch(() => undefined),
  ]);
  const layout: SavedLayout | null = doc && Object.keys(doc).length ? doc : null;
  await loadUsedComponents(layout);
  const design = deriveDesign(layout, project), losses = lossesOf(layout, localLosses(id) ?? stored), load = loadOf(layout), aside = engineNote(engine, layout);
  let raw = aside ? null : energyFromEngine(engine, losses.condition, losses.own), sim = null;
  const usedEngine = !!raw;
  if (aside) notes.push("Hasil Hitung sudah usang, memakai simulasi per jam.");
  if (!raw) {
    const run = await hourlyEnergy(id, layout, design, losses, !!load);
    sim = run.sim; raw = run.energy;
    if (!raw) notes.push(run.asked ? "Simulasi energi tidak menjawab." : design.modules ? "Lokasi belum diisi." : "Layout belum digambar.");
  }
  const energy = raw && reportEnergy(raw, reportMeta(layout).pr);
  const file = load && energy && !usedEngine ? await readLoad(id, load.id).catch(() => null) : null;
  const selfUse = energy && load ? selfUseFor(energy, usedEngine ? engine : null, sim, load, file) : null;
  if (saved === undefined) notes.push("Asumsi ekonomi tidak terbaca.");
  const stated = saved === undefined ? null : assumptionsFrom(saved), pln = calc === undefined ? null : tariffOf(layout, calc, engine).pln;
  // A battery project's saving comes from its own engine study, which is not run here; it is never compared as a flat tariff.
  const saving = stated && energy && pvSaving({ annualKwh: energy.p50Kwh, ...usedOf(selfUse, energy, load), typed: stated.tariffIdr, pln, battery: designedBattery(layout) ? { state: "blocked", on: "calc", title: "angkanya ada di Ekonomi proyek itu" } : { state: "none" } });
  const price = stated && saving?.state === "ok" ? { ...stated, tariffIdr: saving.rate } : null;
  if (saving && saving.state !== "ok") notes.push(`Hemat belum bisa dibandingkan: ${saving.why}.`);
  return { project, design, energy, load, selfUse, assumptions: price ?? stated, money: energy && price ? economics(energy.p50Kwh, price, saving?.state === "ok" ? saving.share : undefined) : null, notes, basis: saving?.state === "ok" ? saving.basis : undefined };
}

/** Differences that have nothing to do with the design itself. */
export function unfair(all: Evaluation[]): string[] {
  const differs = (f: (e: Evaluation) => unknown) => new Set(all.map(f)).size > 1, out: string[] = [], ran = all.filter((e) => e.energy);
  if (new Set(ran.map((e) => e.energy!.source)).size > 1) out.push("Sebagian energi dari Hitung, sebagian dari simulasi per jam. Jalankan Hitung di semuanya supaya selisihnya murni dari desain.");
  if (new Set(ran.map((e) => e.energy!.weather)).size > 1) out.push("Sumber cuacanya berbeda.");
  if (differs((e) => (e.design.coords ? `${e.design.coords.lat.toFixed(3)},${e.design.coords.lng.toFixed(3)}` : ""))) out.push("Lokasinya berbeda.");
  if (differs((e) => e.selfUse !== null)) out.push("Hanya sebagian yang punya data beban, jadi hematnya tidak dihitung dengan cara yang sama.");
  if (all.some((e) => e.money && !e.load && !e.energy?.exportCutKwh)) out.push("Tanpa data beban, hemat dihitung seolah semua energi dipakai sendiri. Kalau ada yang diekspor, hemat sebenarnya lebih kecil.");
  const terms = (a: Assumptions | null) => a && [a.tariffIdr, a.escalationPct, a.omPct, a.degradationPct, a.discountRatePct, a.lifetimeYears].join();
  if (differs((e) => terms(e.assumptions))) out.push("Tarif atau asumsi ekonominya berbeda.");
  return out;
}
