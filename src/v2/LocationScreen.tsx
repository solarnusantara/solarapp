import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../api";
import type { Project } from "../api";
import { whileSaving } from "../collab/busy";
import ProjectLocationPicker from "../ProjectLocationPicker";
import { MONTHS, isNum, num } from "./format";
import { slotLabel, type Photo } from "./photos";
import { roofOnMap } from "./roofMap";
import { surveyOf } from "./survey";
import { Bars, Row, Section } from "./ui";
import WeatherPicker from "./WeatherPicker";
import { weatherOf } from "./weather";
import type { StudioData } from "./useStudioData";

const AUTOSAVE_MS = 800;
type Place = { address: string; city: string; lat: number | null; lng: number | null };

export default function LocationScreen({ data, onProject, edit }: { data: StudioData; onProject: (p: Project) => void; edit: (p: Project) => void }) {
  const { project, design: d, sim, energy, energyStatus, session } = data;
  const saved: Place = { address: d.address ?? "", city: project?.city ?? "", lat: d.coords?.lat ?? null, lng: d.coords?.lng ?? null };
  const [draft, setDraft] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [before, setBefore] = useState<Place | null>(null);
  /** A change that is about to be stored. Leaving the screen stores it right away. */
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => { setDraft(null); setNote(null); setBefore(null); return () => waiting.current?.(); }, [project?.id]);
  const roof = useMemo(() => roofOnMap(data.layout), [data.layout?.segments, data.layout?.site, data.layout?.settings, data.layout?.backgroundImage]);
  const photos = surveyOf(data.layout).photos;
  const pins = useMemo(() => (photos ?? []).filter((p): p is Photo & { lat: number; lng: number } => isNum(p.lat) && isNum(p.lng)).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, title: `Foto: ${slotLabel(p.slot)}` })), [photos]);
  const moved = !!draft && (draft.lat !== saved.lat || draft.lng !== saved.lng);
  // A drawn roof stays where it is, so moving the point away from it is asked first. Everything else is stored by itself.
  const ask = moved && (d.modules > 0 || roof.shapes.length > 0);
  const store = async (draft: Place) => {
    if (!project) return;
    setBusy(true);
    const updated = await api.updateProject(project.id, { address: draft.address, city: draft.city, ...(draft.lat !== null && draft.lng !== null ? { lat: draft.lat, lng: draft.lng } : {}) } as Partial<Project>).catch(() => null);
    let ok = !!updated;
    // A drawn layout carries its own site point, which wins over the project's.
    if (updated && draft.lat !== null && draft.lng !== null && (session?.doc as any)?.site) {
      const at = { lat: draft.lat, lng: draft.lng };
      ok = await session!.patch((doc: any) => ({ ...doc, site: { ...doc.site, address: draft.address, coordinates: at, ...("lat" in doc.site ? at : {}) } }));
    }
    if (updated) onProject(updated);
    setBusy(false);
    // Typing may have gone on while this was being stored.
    if (ok) { setDraft((now) => (now === draft ? null : now)); if (moved && saved.lat !== null) setBefore(saved); }
    setNote(ok ? { text: moved ? "Lokasi tersimpan. Energi dihitung ulang." : "Alamat tersimpan." } : { text: "Lokasi belum tersimpan. Periksa koneksi atau izin, lalu coba lagi.", bad: true });
    return ok;
  };
  const save = (p: Place) => whileSaving(() => store(p));
  useEffect(() => {
    waiting.current = null;
    if (!draft || ask || busy || note?.bad) return;
    const run = () => { waiting.current = null; void save(draft); };
    waiting.current = run;
    const t = window.setTimeout(run, AUTOSAVE_MS);
    return () => window.clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, ask, busy, note?.bad]);
  if (!project) return null;
  const value = draft ?? saved;
  const chosen = weatherOf(data.layout);
  const monthly = chosen ? chosen.monthly : sim ? MONTHS.map((_, i) => sim.monthly.find((m) => m.monthIndex === i + 1)?.ghiKwhM2 ?? null) : null;
  return (
    <div className="s2-place">
      <aside className="s2-side is-left" aria-label="Lokasi">
        <Section title="Lokasi">
          <label className="s2-field"><span>Alamat</span><textarea rows={3} value={value.address} onChange={(e) => { setNote(null); setDraft({ ...value, address: e.target.value }); }} /></label>
          <div><Row label="Lintang" value={num(value.lat, 5)} /><Row label="Bujur" value={num(value.lng, 5)} />
            {d.modules > 0 && <Row label="Luas modul" value={`${num((d.modules * d.moduleWidthMm * d.moduleHeightMm) / 1e6)} m²`} />}
            {roof.areaM2 > 0 && <Row label="Luas segmen" value={`${num(roof.areaM2)} m²`} />}
            {isNum(data.layout?.site?.rotationDeg) && <Row label="Rotasi bangunan" value={`${num(data.layout!.site!.rotationDeg)}°`} />}</div>
        </Section>
        {draft && (ask || note?.bad) && (
          <div className="s2-confirm s2-swap-in">
            {ask && <p>Titik ini dipakai untuk cuaca dan matahari. Atap dan modul di layout tidak ikut pindah.</p>}
            <button type="button" className="s2-btn is-primary is-wide" disabled={busy || value.lat === null} onClick={() => void save(draft)}>{busy ? "Menyimpan..." : note?.bad ? "Coba lagi" : "Pindahkan titik"}</button>
            <button type="button" className="s2-btn is-wide" disabled={busy} onClick={() => { setDraft(null); setNote(null); }}>Batal</button>
          </div>
        )}
        {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}{before && !note.bad && !draft && <> <button type="button" className="s2-link" onClick={() => { setDraft(before); setBefore(null); setNote(null); }}>Urungkan</button></>}</p>}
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
