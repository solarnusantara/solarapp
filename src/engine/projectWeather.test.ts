import { afterEach, describe, expect, it, vi } from "vitest";
import { EngineError } from "./client";
import { projectWeather } from "./useEngine";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const down = () => json(502, { error: "pvgis_unavailable", message: "PVGIS tidak tersedia" });
const dataset = (id: string, source: string) => json(201, { dataset: { id, name: id, source } });
const point = { lat: -6.39, lon: 108.35, utc_offset_h: 7, name: "P" };
const run = (...answers: Response[]) => {
  const f = vi.fn();
  for (const a of answers) f.mockResolvedValueOnce(a);
  vi.stubGlobal("fetch", f);
  const onNasa = vi.fn();
  return { f, onNasa, result: projectWeather(point, "semarang", new AbortController().signal, onNasa) };
};
afterEach(() => vi.unstubAllGlobals());

describe("weather when none is chosen", () => {
  it("uses PVGIS alone when it answers", async () => {
    const { f, onNasa, result } = run(dataset("a", "pvgis_tmy"));
    expect(await result).toEqual({ choice: { kind: "dataset", id: "a", label: "a", source: "pvgis_tmy" }, warnings: [] });
    expect(f).toHaveBeenCalledTimes(1);
    expect(onNasa).not.toHaveBeenCalled();
  });
  it("takes NASA POWER at the same point when PVGIS is down, and says so", async () => {
    const { f, onNasa, result } = run(down(), dataset("b", "nasa_power_hourly"));
    const { choice, warnings } = await result;
    expect(choice?.source).toBe("nasa_power_hourly");
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual(point);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("NASA POWER di titik proyek");
    expect(onNasa).toHaveBeenCalledOnce();
  });
  it("names the reference site when both are down", async () => {
    const { choice, warnings } = await run(down(), down()).result;
    expect(choice).toBeNull();
    expect(warnings[0]).toContain("semarang, bukan titik proyek");
  });
  it("stops when cancelled instead of trying the next source", async () => {
    const f = vi.fn().mockRejectedValue(new DOMException("x", "AbortError"));
    vi.stubGlobal("fetch", f);
    await expect(projectWeather(point, "semarang", new AbortController().signal, () => {})).rejects.toBeInstanceOf(EngineError);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
