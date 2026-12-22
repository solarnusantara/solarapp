import { useEffect, useMemo, useState } from "react";
import * as api from "../api";
import type { Project } from "../api";
import ProjectLocationPicker from "../ProjectLocationPicker";
import { MONTHS, isNum, num } from "./format";
import { slotLabel, type Photo } from "./photos";
import { roofOnMap } from "./roofMap";
import { surveyOf } from "./survey";
import { Bars, Row, Section } from "./ui";
import WeatherPicker from "./WeatherPicker";
import { weatherOf } from "./weather";
import type { StudioData } from "./useStudioData";

type Place = { address: string; city: string; lat: number | null; lng: number | null };

export default function LocationScreen({ data, onProject, edit }: { data: StudioData; onProject: (p: Project) => void; edit: (p: Project) => void }) {
  const { project, design: d, sim, energy, energyStatus, session } = data;
  const saved: Place = { address: d.address ?? "", city: project?.city ?? "", lat: d.coords?.lat ?? null, lng: d.coords?.lng ?? null };
  const [draft, setDraft] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => { setDraft(null); setNote(null); }, [project?.id]);
  const roof = useMemo(() => roofOnMap(data.layout), [data.layout?.segments, data.layout?.site, data.layout?.settings, data.layout?.backgroundImage]);
  const photos = surveyOf(data.layout).photos;
  const pins = useMemo(() => (photos ?? []).filter((p): p is Photo & { lat: number; lng: number } => isNum(p.lat) && isNum(p.lng)).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, title: `Foto: ${slotLabel(p.slot)}` })), [photos]);
  if (!project) return null;
  const value = draft ?? saved;
  // Nothing is stored until it is confirmed: one stray click on the map must not move the project.
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const updated = await api.updateProject(project.id, { address: draft.address, city: draft.city, lat: draft.lat, lng: draft.lng } as Partial<Project>);
    let ok = !!updated;
    // A drawn layout carries its own site point, which wins over the project's.
    if (updated && draft.lat !== null && draft.lng !== null && (session?.doc as any)?.site) {
      const at = { lat: draft.lat, lng: draft.lng };
      ok = await session!.patch((doc: any) => ({ ...doc, site: { ...doc.site, address: draft.address, coordinates: at, ...("lat" in doc.site ? at : {}) } }));
    }
    if (updated) onProject(updated);
    setBusy(false);
    if (ok) setDraft(null);
    setNote(ok ? { text: "Lokasi tersimpan. Energi dihitung ulang." } : { text: "Lokasi belum tersimpan. Periksa koneksi atau izin, lalu coba lagi.", bad: true });
  };
  const chosen = weatherOf(data.layout);
  const monthly = chosen ? chosen.monthly : sim ? MONTHS.map((_, i) => sim.monthly.find((m) => m.monthIndex === i + 1)?.ghiKwhM2 ?? null) : null;
  return (
    <div className="s2-place">
      <aside className="s2-side is-left" aria-label="Lokasi">
        <Section title="Lokasi">
          <label className="s2-field"><span>Alamat</span><textarea rows={3} value={value.address} onChange={(e) => setDraft({ ...value, address: e.target.value })} /></label>
          <div><Row label="Lintang" value={num(value.lat, 5)} /><Row label="Bujur" value={num(value.lng, 5)} />
            {d.modules > 0 && <Row label="Luas modul" value={`${num((d.modules * d.moduleWidthMm * d.moduleHeightMm) / 1e6)} m²`} />}
            {roof.areaM2 > 0 && <Row label="Luas segmen" value={`${num(roof.areaM2)} m²`} />}
            {isNum(data.layout?.site?.rotationDeg) && <Row label="Rotasi bangunan" value={`${num(data.layout!.site!.rotationDeg)}°`} />}</div>
        </Section>
        {draft && (
          <div className="s2-confirm s2-swap-in">
            <p>{d.modules > 0 ? "Titik ini dipakai untuk cuaca dan matahari. Modul di layout tidak ikut pindah." : "Titik ini dipakai untuk cuaca, matahari dan citra satelit."}</p>
            <button type="button" className="s2-btn is-primary is-wide" disabled={busy || value.lat === null} onClick={() => void save()}>{busy ? "Menyimpan..." : "Simpan lokasi"}</button>
            <button type="button" className="s2-btn is-wide" disabled={busy} onClick={() => { setDraft(null); setNote(null); }}>Batal</button>
          </div>
        )}
        {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
        <Section title="Proyek">
          <div><Row label="Jenis sistem" value={d.ground ? "Tanah" : "Atap"} /><Row label="Sambungan" value={project.connection_type || "-"} /></div>
          <button type="button" className="s2-btn is-wide" onClick={() => edit(project)}>Ubah data proyek</button>
        </Section>
      </aside>
      <section className="s2-map" aria-label="Peta"><ProjectLocationPicker key={project.id} frame value={value} onChange={(v) => { setNote(null); setDraft(v); }} lang="id" shapes={roof.shapes} pins={pins} note={roof.shapes.length ? `${num(roof.shapes.length)} segmen, ${num(roof.areaM2)} m²${pins.length ? `, ${num(pins.length)} foto` : ""}` : undefined} /></section>
      <aside className="s2-side" aria-label="Cuaca">
        <WeatherPicker key={project.id} data={data} />
        {monthly && <Section title="GHI per bulan" end={<span className="s2-note">kWh/m²</span>}><Bars label="GHI per bulan dalam kWh per meter persegi" height={150} labels={MONTHS} values={monthly} format={(v) => num(v)} tickEvery={3} /></Section>}
        <div>
          {(chosen || energy) && <Row label="GHI tahunan" value={`${num(chosen?.ghi ?? energy?.ghi)} kWh/m²`} />}
          {chosen ? <Row label="Suhu udara" value={`${num(chosen.tMin, 1)} sampai ${num(chosen.tMax, 1)} °C`} /> : sim && <Row label="Suhu udara siang, rata-rata" value={`${num(sim.avgDaytimeTempC, 1)} °C`} />}
          {chosen && <Row label="Sidik data" value={chosen.id.slice(8, 16)} />}
        </div>
        {!chosen && !energy && <p className="s2-note">{energyStatus === "loading" ? "Mengambil data cuaca satu tahun." : energyStatus === "error" ? "Data cuaca tidak menjawab. Coba lagi beberapa saat." : !d.coords ? "Pilih titik di peta lebih dulu." : "Cuaca NASA POWER diambil setelah modul digambar di layout."}</p>}
      </aside>
    </div>
  );
}
