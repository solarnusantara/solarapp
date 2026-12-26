// Energy as the screens show it, from either source: the linked engine run when a project has one,
// otherwise the 8,760-hour simulation. `source` travels with the numbers so the screen can say which.
import { sourceText } from "../source";
import type { HourlySimResponse } from "../api";
import type { EngineResultSummary } from "../engine/types/local";
import type { ConditionSetSettings } from "../gisSolarService";
import { lossTree, out, sourceLabel } from "../reports/model";
import { lossFactor, type LossOverrides, type ReportPr } from "../reports/reportYield";
import { weatherSourceName } from "../engine/weather";
import { isNum } from "./format";
import type { LossKey } from "./losses";

export interface LossLine { key: string; label: string; deltaPct: number; source: string; assumed: boolean }
export interface PValue { p: 50 | 75 | 90 | 99; kwh: number | null }
export interface Energy {
  source: "engine" | "hourly";
  engineLabel: string;
  weather: string;
  ranAt: string | null;
  p50Kwh: number;
  specificYield: number | null;
  prPct: number | null;
  poa: number | null;
  ghi: number | null;
  monthlyKwh: Array<number | null>;
  /** Average AC power in kW by month and hour of the weather data; null when the source has no hourly profile. */
  heatmap: number[][] | null;
  losses: LossLine[];
  totalLossPct: number | null;
  pValues: PValue[];
  sigmaPct: number | null;
  sigmaSource: string | null;
  /** Cut away because the site may not export; already gone from `p50Kwh` and `prPct`. Engine runs only. */
  exportCutKwh?: number | null;
  /** The production that was left after that cut, before a PR set by hand changed it. More than this was never shown to be used. */
  cutAtKwh?: number;
  /** Where the weather of an engine run came from. */
  weatherSource?: string | null;
  /** From before the engine worked out the direct light of NASA data itself; about a tenth too low. */
  weatherShort?: boolean;
  /** What the figures leave out or simplify, for the loss list and the documents. */
  notes?: string[];
}

const nn = (v: unknown): number | null => (isNum(v) ? v : null);
const Z = { 75: 0.6745, 90: 1.2816, 99: 2.3263 } as const;

/** Rows that are a starting value or a sum, not a loss. */
const NOT_A_LOSS = new Set(["ghi", "nameplate_power", "total_irradiance"]);

/** The source and its year. The full address of the data service belongs in the report. */
const weatherText = (r: EngineResultSummary): string => {
  const name = weatherSourceName(r.weather_used?.source), year = /\b(20\d\d)0101-\1\d{4}\b/.exec(r.weather_used?.label ?? "")?.[1];
  return name ? [name, year].filter(Boolean).join(" ") : sourceLabel(r);
};

/** `c`, `own`: the spread somebody set for the project, used when the run itself has none. */
export function energyFromEngine(r: EngineResultSummary | null | undefined, c: ConditionSetSettings | null = null, own: ReadonlySet<string> = new Set()): Energy | null {
  const o = out(r);
  if (!r || !o || !isNum(o.annual_p50_kwh)) return null;
  const u = o.uncertainty;
  const months: Array<number | null> = Array(12).fill(null);
  (Array.isArray(o.monthly_summary) ? o.monthly_summary : []).forEach((m: any, i: number) => {
    const k = (isNum(m.month) ? m.month : i + 1) - 1;
    if (k >= 0 && k < 12) months[k] = nn(m.solar_gen_kwh);
  });
  const pr = nn(o.performance_ratio_pct), sigma = nn(u?.horizon_1y?.sigma_pct), p90 = nn(u?.p90_kwh) ?? nn(o.annual_p90_kwh);
  const parts = sigma === null && p90 === null ? [c?.weatherVariabilityPct, c?.systemVariabilityPct].filter(isNum) : [];
  const spread = parts.length ? Math.hypot(...parts) : null, at = (z: number) => (spread === null ? null : o.annual_p50_kwh! * (1 - (z * spread) / 100));
  const nasa = !!r.weather_used?.source?.startsWith("nasa_power");
  return {
    source: "engine", engineLabel: `Engine ${r.engine_version}`, weather: weatherText(r), ranAt: r.ran_at ?? null,
    p50Kwh: o.annual_p50_kwh, specificYield: nn(o.specific_yield_kwh_kwp), prPct: pr, poa: nn(o.annual_poa_kwh_m2),
    ghi: nn(lossTree(r).find((x) => x.key === "ghi")?.annual), monthlyKwh: months, heatmap: null,
    losses: lossTree(r).filter((x) => !NOT_A_LOSS.has(x.key) && x.status !== "not_modeled" && isNum(x.delta_pct)).map((x) => ({
      key: x.key, label: x.label, deltaPct: x.delta_pct as number,
      source: x.status === "approximated" ? "Perkiraan" : "Simulasi per jam", assumed: x.status === "approximated",
    })),
    totalLossPct: pr === null ? null : 100 - pr,
    pValues: [
      { p: 50, kwh: o.annual_p50_kwh }, { p: 75, kwh: nn(u?.p75_kwh) ?? at(Z[75]) },
      { p: 90, kwh: p90 ?? at(Z[90]) }, { p: 99, kwh: nn(u?.p99_kwh) ?? at(Z[99]) },
    ],
    sigmaPct: sigma ?? spread, sigmaSource: sigma !== null ? "Dari engine" : spread === null ? null : own.has("weatherVariabilityPct") && own.has("systemVariabilityPct") ? "Diisi untuk proyek" : "Asumsi bawaan",
    exportCutKwh: nn((o as any).annual_curtailed_by_limiter_kwh), weatherSource: r.weather_used?.source ?? null,
    weatherShort: nasa && !(r.warnings ?? []).includes("WEATHER_DNI_FROM_CLOSURE"),
  };
}

/** `own`: the loss assumptions somebody set for this project; the others are built-in. `shaded`: shade was worked out from drawn obstacles. */
export function energyFromHourly(sim: HourlySimResponse | null, c: ConditionSetSettings, own: ReadonlySet<string>, shaded = false): Energy | null {
  if (!sim || !isNum(sim.energyAcKwh)) return null;
  const l = sim.losses;
  const from = (...keys: LossKey[]) => (keys.every((k) => own.has(k)) ? "Diisi untuk proyek" : "Asumsi bawaan");
  const line = (key: string, label: string, pct: number, source: string, assumed = false): LossLine => ({ key, label, deltaPct: pct === 0 ? 0 : -pct, source, assumed });
  const fromCond = (key: string, label: string, pct: number, k: LossKey) => line(key, label, pct, from(k), !own.has(k));
  const months: Array<number | null> = Array(12).fill(null);
  sim.monthly.forEach((m) => { if (m.monthIndex >= 1 && m.monthIndex <= 12) months[m.monthIndex - 1] = m.energyAcKwh; });
  const parts = [c.weatherVariabilityPct, c.systemVariabilityPct].filter(isNum);
  const sigma = parts.length ? Math.hypot(...parts) : null;
  const p = (z: number) => (sigma === null ? null : sim.energyAcKwh * (1 - (z * sigma) / 100));
  const x = sim.mlpe, micro = x?.kind === "micro", off = (label: string, key: string, why: string) => line(key, label, 0, why);
  // The server applies one conversion figure; with optimisers it is two devices, told apart again here.
  const conversion = !x ? [line("inverter", "Inverter", l.inverterEffPct, "Datasheet inverter")]
    : micro ? [line("inverter", "Konversi mikroinverter", l.inverterEffPct, "Datasheet mikroinverter")]
    : [line("optimiser", "Optimiser", 100 - x.effPct, "Datasheet optimiser"), line("inverter", "Inverter", 100 - x.stringEffPct!, "Datasheet inverter")];
  const notes = !x ? undefined : [
    "Bayangan dihitung sebagai bagian cahaya yang hilang per bidang atap. Rugi tambahan karena modul teduh dirangkai seri tidak dimodelkan, jadi manfaat elektronik di modul saat teduh tidak tampak di angka ini.",
    ...(micro ? ["Clipping dihitung per bidang atap dengan jumlah daya semua unit. Unit yang tidak penuh tidak dihitung tersendiri.", "Daya siaga malam dan penurunan daya karena suhu unit tidak dihitung.", "Kabel modul ke mikroinverter dan drop per cabang tidak dihitung satu per satu; kabel AC memakai persentase proyek."]
      : ["Efisiensi optimiser dipakai tetap sepanjang tahun."]),
  ];
  return {
    notes, source: "hourly", engineLabel: `Simulasi ${sim.hoursSimulated.toLocaleString("id-ID")} jam`, weather: sim.weatherName ?? `NASA POWER ${sim.weatherYear}`, ranAt: null,
    p50Kwh: sim.energyAcKwh, specificYield: nn(sim.specificYield), prPct: isNum(sim.pr) ? sim.pr * 100 : null,
    poa: nn(sim.poaKwhM2), ghi: nn(sim.ghiKwhM2), monthlyKwh: months, heatmap: sim.heatmap12x24?.length === 12 ? sim.heatmap12x24 : null,
    losses: [
      ...(sim.ghiKwhM2 > 0 ? [{ key: "poa", label: "Kemiringan bidang modul", deltaPct: (sim.poaKwhM2 / sim.ghiKwhM2 - 1) * 100, source: "Simulasi per jam", assumed: false }] : []),
      line("iam", "Pantulan kaca (IAM)", l.iamPct, "Simulasi per jam"),
      fromCond("soiling", "Debu", l.soilingPct, "soilingFlatPct"),
      shaded ? line("shading", "Bayangan", l.shadingPct, "Dari penghalang, parapet dan baris di depan") : fromCond("shading", "Bayangan", l.shadingPct, "shadingLossPct"),
      line("temperature", "Suhu modul", l.temperaturePct, "Simulasi per jam"),
      micro || (x && l.mismatchPct === 0) ? off("Beda antar modul (mismatch)", "mismatch", "Tiap modul punya input sendiri") : fromCond("mismatch", "Beda antar modul (mismatch)", l.mismatchPct, "mismatchLossPct"),
      fromCond("lid", "Penurunan awal modul (LID)", l.lidPct, "lidLossPct"),
      micro ? off("Kabel DC", "dc", "Tidak ada kabel string") : fromCond("dc", "Kabel DC", l.dcWiringPct, "dcWiringLossPct"),
      ...conversion,
      line("clipping", micro ? "Terpotong di mikroinverter (clipping)" : "Terpotong di inverter (clipping)", l.clippingPct, "Simulasi per jam"),
      fromCond("ac", "Kabel AC", l.acWiringPct, "acWiringLossPct"),
      fromCond("availability", "Ketersediaan sistem", l.availabilityPct, "availabilityPct"),
    ],
    totalLossPct: nn(l.totalLossPct),
    pValues: [{ p: 50, kwh: sim.energyAcKwh }, { p: 75, kwh: p(Z[75]) }, { p: 90, kwh: p(Z[90]) }, { p: 99, kwh: p(Z[99]) }],
    sigmaPct: sigma, sigmaSource: sigma === null ? null : from("weatherVariabilityPct", "systemVariabilityPct"),
  };
}

/** Everything that follows from energy moves together, so PR = energy / (kWp × POA) still holds. */
function scaled(e: Energy, f: number): Energy {
  const x = (v: number | null) => (v === null ? null : v * f), prPct = x(e.prPct);
  return {
    ...e, p50Kwh: e.p50Kwh * f, specificYield: x(e.specificYield), prPct, monthlyKwh: e.monthlyKwh.map(x),
    heatmap: e.heatmap?.map((r) => r.map((v) => v * f)) ?? null, totalLossPct: prPct === null ? null : 100 - prPct,
    pValues: e.pValues.map((p) => ({ ...p, kwh: x(p.kwh) })),
    ...(e.exportCutKwh ? { exportCutKwh: e.exportCutKwh * f, cutAtKwh: e.cutAtKwh ?? e.p50Kwh } : {}),
  };
}

const EXTRA_LABEL: Record<string, string> = { lowLight: "Cahaya rendah", moduleQuality: "Kualitas modul", transformer: "Trafo" };

/** Losses an engineer entered with evidence that the simulation takes no input for. */
export function withOverrides(e: Energy, overrides: LossOverrides | null): Energy {
  if (!overrides || e.source === "engine") return e;
  const { factor, used } = lossFactor(overrides, (k) => { const l = e.losses.find((x) => x.key === k); return l && -l.deltaPct; });
  if (factor === 1 && !used.length) return e;
  const line = (key: string, label: string, pct: number): LossLine => ({ key, label, deltaPct: pct === 0 ? 0 : -pct, source: sourceText(overrides[key]?.evidence) || "Diisi untuk proyek", assumed: false });
  return {
    ...scaled(e, factor),
    losses: [
      ...e.losses.map((l) => { const u = used.find((x) => x.key === l.key); return u ? line(l.key, l.label, u.pct) : l; }),
      ...used.filter((u) => EXTRA_LABEL[u.key]).map((u) => line(u.key, EXTRA_LABEL[u.key], u.pct)),
    ],
  };
}

/** Energy as the report and the money pages use it. The Energy screen keeps showing the simulation. */
export function reportEnergy(e: Energy, pr: ReportPr): Energy {
  if (pr.mode !== "manual" || pr.pct === null || !isNum(e.prPct) || e.prPct <= 0) return e;
  const f = pr.pct / e.prPct;
  return {
    ...scaled(e, f), prPct: pr.pct, totalLossPct: 100 - pr.pct,
    losses: [...e.losses, { key: "unlisted", label: f <= 1 ? "Rugi lain, belum dirinci" : "Selisih ke PR manual", deltaPct: (f - 1) * 100, source: `PR manual: ${pr.basis}`, assumed: true }],
  };
}
