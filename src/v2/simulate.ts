// One way to run the hourly simulation, for the screens, the weather comparison and the project comparison.
import * as api from "../api";
import type { HourlySimRequest, HourlySimResponse } from "../api";
import { loadWeather, type WeatherColumns } from "./weather";

/** Same request, same answer: moving between tabs must not run the simulation again. */
const cache = new Map<string, HourlySimResponse>();
export const simKey = (req: HourlySimRequest, weatherId: string | null) => JSON.stringify([req, weatherId]);
export const knownSim = (key: string) => cache.get(key);

/** Null when the server did not answer with exactly what was asked: numbers from other weather are worse than none. */
export async function simulateWith(req: HourlySimRequest, weather: WeatherColumns | undefined, key: string): Promise<HourlySimResponse | null> {
  const hit = cache.get(key);
  if (hit) return hit;
  const { mlpe, ...send } = req, planes = send.planes!;
  const ask = async (r: HourlySimRequest) => {
    const res = await api.runHourlySimulation({ ...r, weather });
    return !res || (weather && res.weatherName !== weather.name) || (!weather && res.weatherYear !== req.weatherYear) || res.planes !== r.planes!.length ? null : res;
  };
  // The server has one inverter power for the whole roof. Microinverters clip where they are, so each direction goes alone.
  const bare = planes.map(({ acKw, ...p }) => p);
  const all = mlpe?.kind === "micro" && planes.length > 1
    ? await Promise.all(planes.map((p, i) => ask({ ...send, capacityKwp: p.kwp, inverterAcKw: p.acKw, tiltDeg: p.tiltDeg, azimuthDeg: p.azimuthDeg, planes: [bare[i]] })))
    : [await ask({ ...send, planes: bare })];
  if (all.some((r) => !r)) return null;
  const res = all.length > 1 ? addSims(all as HourlySimResponse[]) : all[0]!;
  // NASA POWER hours are on the clock of the whole-hour zone nearest to the point.
  res.utcOffsetH = weather ? weather.utcOffsetH : Math.round(req.lng / 15);
  res.mlpe = mlpe;
  cache.set(key, res);
  return res;
}

/** Separate runs of parts of one plant, as one: energies add up, shares are weighted by the energy behind them. */
export function addSims(list: HourlySimResponse[]): HourlySimResponse {
  const sum = (f: (r: HourlySimResponse) => number) => list.reduce((a, r) => a + f(r), 0);
  const kwp = sum((r) => r.capacityKwp), energy = sum((r) => r.energyAcKwh), first = list[0];
  const byKwp = (f: (r: HourlySimResponse) => number) => sum((r) => f(r) * r.capacityKwp) / kwp;
  const byEnergy = (f: (r: HourlySimResponse) => number) => (energy > 0 ? sum((r) => f(r) * r.energyAcKwh) / energy : 0);
  const poa = byKwp((r) => r.poaKwhM2);
  return {
    ...first, planes: list.length, capacityKwp: kwp, inverterAcKw: sum((r) => r.inverterAcKw), energyAcKwh: energy, energyAcMwh: energy / 1000,
    poaKwhM2: poa, specificYield: energy / kwp, pr: poa > 0 ? energy / (kwp * poa) : 0, avgWeightedCellTempC: byKwp((r) => r.avgWeightedCellTempC),
    losses: Object.fromEntries(Object.keys(first.losses).map((k) => [k, byEnergy((r) => (r.losses as any)[k])])) as HourlySimResponse["losses"],
    monthly: first.monthly.map((m, i) => {
      const made = sum((r) => r.monthly[i].energyAcKwh), sun = byKwp((r) => r.monthly[i].poaKwhM2);
      return { ...m, energyAcKwh: made, clippingKwh: sum((r) => r.monthly[i].clippingKwh), poaKwhM2: sun, pr: sun > 0 ? made / (kwp * sun) : 0, avgWeightedCellTempC: byKwp((r) => r.monthly[i].avgWeightedCellTempC) };
    }),
    heatmap12x24: first.heatmap12x24?.map((row, m) => row.map((_, h) => sum((r) => r.heatmap12x24![m][h]))),
    hourlyAcKwh: first.hourlyAcKwh?.map((_, i) => sum((r) => r.hourlyAcKwh![i])),
  };
}
/** With the weather the project chose; NASA POWER without one. */
export async function simulate(projectId: string, req: HourlySimRequest, weatherId: string | null): Promise<HourlySimResponse | null> {
  const weather = weatherId ? await loadWeather(projectId, weatherId).catch(() => null) : undefined;
  return weather === null ? null : simulateWith(req, weather, simKey(req, weatherId));
}
