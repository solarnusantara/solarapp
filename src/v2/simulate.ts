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
  const res = await api.runHourlySimulation({ ...req, weather });
  if (!res || (weather && res.weatherName !== weather.name) || (!weather && res.weatherYear !== req.weatherYear) || res.planes !== req.planes!.length) return null;
  // NASA POWER hours are on the clock of the whole-hour zone nearest to the point.
  res.utcOffsetH = weather ? weather.utcOffsetH : Math.round(req.lng / 15);
  cache.set(key, res);
  return res;
}
/** With the weather the project chose; NASA POWER without one. */
export async function simulate(projectId: string, req: HourlySimRequest, weatherId: string | null): Promise<HourlySimResponse | null> {
  const weather = weatherId ? await loadWeather(projectId, weatherId).catch(() => null) : undefined;
  return weather === null ? null : simulateWith(req, weather, simKey(req, weatherId));
}
