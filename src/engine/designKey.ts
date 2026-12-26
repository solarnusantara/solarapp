// Which design an engine result belongs to, and whether it may stand as the project's yearly energy.
import { haversineDistanceKm } from "../gisSolarService";
import { lossesOf } from "../v2/losses";
import { roofPlanes, slopeGap, unknownSlopes } from "../pv/roofPlanes";
import { changedLosses } from "./projectConditions";
import type { SavedLayout } from "./layoutStore";
import type { EngineResultSummary } from "./types/local";

const n = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 1000) / 1000);

/** Module and obstacle heights follow from the roof planes. Raise the version when that geometry changes. Flat roofs add nothing. */
function roofKey(layout: any): unknown[] {
  const ground = layout.settings?.system === "Ground-mounted", planes = roofPlanes(layout, ground), unknown = unknownSlopes(layout, ground);
  if (!planes.length && !unknown.length) return [];
  return [["roof-1", planes.map((p) => [p.id, n(p.tan), n(p.ux), n(p.uy), n(p.eave), p.polygon.map((q) => [n(q.x), n(q.y)])]), unknown.length]];
}

/** Changes when something changes that the yearly energy depends on. Names, colours, pictures and prices are left out. */
export function designKey(layout: any): string {
  if (!layout || typeof layout !== "object") return "";
  const e = layout.electricalConfig ?? {}, at = layout.site?.coordinates ?? layout.site ?? {};
  const parts = [
    layout.settings?.system === "Ground-mounted", n(at.lat), n(at.lng), n(layout.site?.rotationDeg) ?? 0,
    (layout.segments ?? []).filter((s: any) => s?.visible !== false && s?.panels?.length).map((s: any) => [
      String(s.id), n(s.tilt), n(s.azimuth), n(s.moduleWatts), s.moduleId || null, s.panels.map((p: any) => [n(p.x), n(p.y), n(p.w), n(p.h), n(p.rot) ?? 0]),
    ]),
    (layout.obstacles ?? []).map((o: any) => [n(o.x), n(o.y), n(o.w), n(o.h), n(o.heightM)]),
    // Without a chosen inverter the suggestion follows the modules, which are already in the key.
    e.inverterId ? [e.inverterId, n(e.inverterCount) || 1, e.secondaryInverterId || null, n(e.secondaryInverterCount) || 0] : null,
    n(e.manualModulesPerString) || null,
    // Only when used, so results stored before these existed stay valid.
    ...(e.otherInverters?.length ? [e.otherInverters.map((o: any) => [o.id, n(o.count)])] : []),
    ...(e.manualStrings?.length ? [e.manualStrings.map((s: any) => [s.inverter, s.mppt, s.modules])] : []),
    ...(layout.settings?.load?.id ? [`load:${layout.settings.load.id}`] : []),
    ...roofKey(layout),
    ...(layout.settings?.siteData?.mlpe ? [((s: any) => [s.mlpe, n(s.microPer), n(s.microW), n(s.microEff), n(s.microVac), n(s.optPer), n(s.optEff)])(layout.settings.siteData)] : []),
  ];
  return `1-${hashOf(JSON.stringify(parts))}`;
}
/** Two 32-bit hashes (cyrb53): short enough to store, and a change going unnoticed is out of the question. */
export function hashOf(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(16).padStart(8, "0")}${(a >>> 0).toString(16).padStart(8, "0")}`;
}

/** One square of the coarsest weather data (NASA POWER) is about 55 km; beyond twice that it is the weather of another place. */
const WEATHER_REACH_KM = 110;

/** Distance between the weather a run used and the project, or null when either place is unknown. */
export function weatherDistanceKm(r: EngineResultSummary): number | null {
  const w = (r.output as any)?.weather, lat = n(r.input?.latitude), lng = n(r.input?.longitude), wLat = n(w?.latitude), wLng = n(w?.longitude);
  return lat === null || lng === null || wLat === null || wLng === null ? null : haversineDistanceKm(lat, lng, wLat, wLng);
}

/** What a run was missing. With any of these its yearly energy is not this project's. */
export function missingFromRun(r: EngineResultSummary): string[] {
  const out: string[] = [];
  if (!r.components?.module) out.push("tipe modul belum dipilih");
  if (!r.components?.inverter && r.mlpe !== "micro") out.push("inverter belum dipilih");
  else if (!r.circuit_auto?.circuit) out.push("string belum disusun");
  if (!r.weather_used) out.push("cuacanya dari kota acuan, bukan dari titik proyek");
  else {
    const km = weatherDistanceKm(r);
    if (km !== null && km > WEATHER_REACH_KM) out.push(`cuacanya dari titik ${Math.round(km)} km dari proyek`);
  }
  return out;
}

export interface EngineNote { id: "stale" | "partial"; title: string; body: string; /** The run predates the roof type: it stays on screen under this note, never as current. */ beforeRoofType?: boolean }
/** Why a stored engine result is not used for the energy, or null when it can be. */
export function engineNote(r: EngineResultSummary | null | undefined, layout: unknown): EngineNote | null {
  if (!r) return null;
  const missing = missingFromRun(r);
  if (missing.length) return { id: "partial", title: "Hasil Hitung belum lengkap, jadi tidak dipakai", body: `Saat dijalankan, ${missing.join(", ")}. Energi memakai simulasi per jam. Lengkapi, lalu hitung ulang.` };
  if (r.design_key !== designKey(layout) && slopeGap(layout as SavedLayout, (layout as any)?.settings?.system === "Ground-mounted")) {
    const kwh = n((r.output as any)?.annual_p50_kwh);
    return { id: "stale", beforeRoofType: true, title: "Hasil Hitung sebelum jenis atap diketahui", body: `Hitung terakhir ${new Date(r.ran_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}${kwh === null ? "" : `: ${(kwh / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MWh per tahun`}. Ini bukan hasil layout sekarang.` };
  }
  if (r.design_key !== designKey(layout)) return { id: "stale", title: "Hasil Hitung dari layout lama", body: "Layout atau inverter berubah setelah dihitung. Energi memakai simulasi per jam untuk layout sekarang. Hitung ulang kalau perlu laporan produksi." };
  const losses = lossesOf(layout as SavedLayout | null, null), own = new Set(losses.own);
  if ((layout as any)?.settings?.conditions?.rackingType) own.add("rackingType");
  for (const k of r.set_by_mlpe ?? []) own.delete(k);
  const changed = changedLosses(r.conditions_applied, losses.condition, own, r.input?.racking ?? undefined);
  if (changed.length) return { id: "stale", title: "Rugi-rugi berubah setelah dihitung", body: `Berubah: ${changed.join(", ")}. Energi memakai simulasi per jam dengan angka sekarang. Hitung ulang untuk memperbaruinya.` };
  return null;
}
