// A year of hourly production for the hour view, from whichever run supplied the energy on screen.
import { useEffect, useState } from "react";
import { getHourly } from "../engine/client";
import type { HourlyResponse } from "../engine/types/local";
import type { StudioData } from "./useStudioData";

export interface HourlyPv { /** 8.760 values of kWh. */ kwh: number[]; utcOffsetH: number }

/** The engine's AC power per time step, placed by its own month, day and hour; null when a column is missing. */
export function engineHours(r: HourlyResponse): HourlyPv | null {
  const h = r.hourly as Record<string, unknown>, ac = h.grid_power as number[] | null | undefined, { month, day, hour } = r.hourly;
  if (!ac?.length || month?.length !== ac.length || day?.length !== ac.length || hour?.length !== ac.length) return null;
  const sum = new Array<number>(8760).fill(0), n = new Array<number>(8760).fill(0), start = Array.from({ length: 12 }, (_, m) => (Date.UTC(2025, m, 1) - Date.UTC(2025, 0, 1)) / 86_400_000);
  for (let i = 0; i < ac.length; i++) {
    const at = (start[month[i] - 1] + day[i] - 1) * 24 + Math.floor(hour[i]);
    if (at >= 0 && at < 8760) { sum[at] += ac[i]; n[at]++; }
  }
  return { kwh: sum.map((v, i) => (n[i] ? v / n[i] : 0)), utcOffsetH: r.utc_offset_h };
}

/** `why` says what has to happen when there are no hours. */
export function useHourlyPv(data: StudioData): { pv: HourlyPv | null; why: string } {
  const sim = data.sim, simId = sim ? null : data.engineResult?.simulation_id ?? null;
  const [engine, setEngine] = useState<{ id: string; pv: HourlyPv | null } | null>(null);
  useEffect(() => {
    if (!simId) return;
    const stop = new AbortController();
    getHourly(simId, stop.signal).then((r) => setEngine({ id: simId, pv: engineHours(r) }), () => { if (!stop.signal.aborted) setEngine({ id: simId, pv: null }); });
    return () => stop.abort();
  }, [simId]);
  if (sim?.hourlyAcKwh && sim.utcOffsetH !== undefined) return { pv: { kwh: sim.hourlyAcKwh, utcOffsetH: sim.utcOffsetH }, why: "" };
  if (simId) {
    if (engine?.id !== simId) return { pv: null, why: "Mengambil produksi per jam dari engine" };
    return { pv: engine.pv, why: engine.pv ? "" : "Simulasi engine terakhir tidak menyimpan produksi per jam. Jalankan ulang engine di Layout" };
  }
  return { pv: null, why: "Belum ada produksi per jam. Dihitung oleh simulasi di Energi, atau jalankan engine di Layout" };
}
