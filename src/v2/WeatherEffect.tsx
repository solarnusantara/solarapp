import { useEffect, useRef, useState } from "react";
import type { HourlySimResponse } from "../api";
import { num } from "./format";
import { simKey, simulate, simulateWith } from "./simulate";
import { Section, Table } from "./ui";
import type { StudioData } from "./useStudioData";
import { fetchPvgis, weatherOf } from "./weather";

export const YEARS = [2021, 2022, 2023, 2024];
interface Line { id: string; name: string; note: string; sim: HourlySimResponse | null; error?: string }
/** Difference in percent, or null without a number to compare with. */
export const change = (kwh: number | undefined, base: number | undefined): number | null => (kwh && base ? (kwh / base - 1) * 100 : null);

/** The same design under every weather source we can reach: how much of the yearly energy is the choice of weather. */
export default function WeatherEffect({ data }: { data: StudioData }) {
  const { project, layout, simRequest: req } = data, chosen = weatherOf(layout), key = req && project ? `${project.id}${simKey(req, chosen?.id ?? null)}` : null;
  const [lines, setLines] = useState<{ key: string; rows: Line[]; busy: boolean } | null>(null);
  const live = useRef<string | null>(null);
  useEffect(() => { live.current = key; return () => { live.current = null; }; }, [key]);
  if (!req || !project || !key) return null;
  const now = lines?.key === key ? lines : null;
  const run = async () => {
    const rows: Line[] = [], show = (busy: boolean) => { if (live.current === key) setLines({ key, rows: [...rows].sort((a, b) => a.id.localeCompare(b.id)), busy }); };
    show(true);
    const jobs: Array<() => Promise<Line>> = [
      ...(chosen?.kind === "upload" ? [async () => { const sim = await simulate(project.id, req, chosen.id); return { id: "0", name: chosen.name, note: "Berkas proyek", sim }; }] : []),
      async () => {
        const at = { id: "1", name: "PVGIS", note: "Tahun tipikal" };
        if (chosen?.kind === "pvgis") return { ...at, sim: await simulate(project.id, req, chosen.id) };
        try { const w = await fetchPvgis(req.lat, req.lng); return { ...at, name: w.name, sim: await simulateWith(req, w, simKey(req, `pvgis:${req.lat},${req.lng}`)) }; }
        catch (e) { return { ...at, sim: null, error: (e as Error).message.split(".")[0] }; }
      },
      ...YEARS.map((weatherYear) => async () => ({ id: `2-${weatherYear}`, name: `NASA POWER ${weatherYear}`, note: "Satu tahun nyata", sim: await simulateWith({ ...req, weatherYear }, undefined, simKey({ ...req, weatherYear }, null)) })),
    ];
    // Two at a time: every NASA year is a separate download on the server.
    const next = async () => { for (let job = jobs.shift(); job; job = jobs.shift()) { rows.push(await job()); show(true); } };
    await Promise.all([next(), next()]);
    show(false);
  };
  const base = now?.rows.find((r) => (chosen ? (chosen.kind === "upload" ? r.id === "0" : r.id === "1") : r.id === `2-${req.weatherYear}`))?.sim?.energyAcKwh;
  const nasa = (now?.rows ?? []).filter((r) => r.id.startsWith("2-") && r.sim).map((r) => r.sim!.energyAcKwh), mean = nasa.reduce((a, b) => a + b, 0) / nasa.length;
  return (
    <Section title="Pengaruh cuaca" end={<button type="button" className="s2-link" disabled={now?.busy} onClick={() => void run()}>{now?.busy ? "Menghitung" : now ? "Hitung lagi" : "Bandingkan sumber"}</button>}>
      {now && <Table label="Energi per sumber cuaca" rows={now.rows} rowKey={(r) => r.id} empty="Mengambil data cuaca."
        cols={[
          { head: "Cuaca", cell: (r) => <>{r.name}<br /><small className="s2-dim">{r.note}</small></> },
          { head: "GHI, kWh/m²", right: true, cell: (r) => num(r.sim?.ghiKwhM2 ?? null) },
          { head: "Energi, MWh", right: true, cell: (r) => (r.sim ? num(r.sim.energyAcKwh / 1000, 1) : r.error ?? "Tidak menjawab") },
          { head: "Selisih", right: true, cell: (r) => { const v = change(r.sim?.energyAcKwh, base); return v === null ? "-" : r.sim!.energyAcKwh === base ? "dipakai" : `${v > 0 ? "+" : ""}${num(v, 1)} %`; } },
        ]} />}
      <p className="s2-note">{now && !now.busy && nasa.length === YEARS.length ? `Rata-rata NASA POWER ${YEARS[0]} sampai ${YEARS[YEARS.length - 1]}: ${num(mean / 1000, 1)} MWh, tahun terendah ${num(change(Math.min(...nasa), mean), 1)} %, tertinggi +${num(change(Math.max(...nasa), mean), 1)} %. ` : ""}Desain dan rugi-rugi sama, hanya cuacanya yang diganti.{data.energy?.source === "engine" ? " Dihitung dengan simulasi per jam, jadi angkanya sedikit berbeda dari hasil Hitung di atas." : ""}</p>
    </Section>
  );
}
