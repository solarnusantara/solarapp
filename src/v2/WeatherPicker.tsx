import { useRef, useState } from "react";
import { num } from "./format";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";
import { distanceKm, fetchPvgis, parseWeather, storeWeather, weatherOf, type WeatherChoice } from "./weather";

const ZONES = [["", "Zona waktu CSV"], ["7", "WIB, UTC+7"], ["8", "WITA, UTC+8"], ["9", "WIT, UTC+9"], ["0", "UTC"]];

export default function WeatherPicker({ data }: { data: StudioData }) {
  const { project, layout, session, design: d } = data;
  const now = weatherOf(layout);
  const [busy, setBusy] = useState<"pvgis" | "upload" | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [zone, setZone] = useState("");
  const file = useRef<HTMLInputElement>(null);
  if (!project) return null;
  // Until the project is read, any choice shown as selected would be a guess.
  const ready = !!session?.doc;
  // The linked engine keeps its own weather files; choosing here would change nothing.
  if (data.energy?.source === "engine") return <Section title="Cuaca"><p className="s2-note">{data.energy.weather}. Proyek ini dihitung oleh engine, dan sumber cuacanya dipilih di panel engine pada langkah Layout.</p></Section>;

  const keep = async (choice: WeatherChoice | null, text: string) => {
    if (!session?.doc) throw new Error("Proyek belum terbaca dari server. Coba lagi sebentar.");
    const ok = await session.patch((doc: any) => {
      const { weather: _old, ...settings } = doc.settings ?? {};
      return { ...doc, settings: choice ? { ...settings, weather: choice } : settings };
    });
    setNote(ok ? { text } : { text: session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.", bad: true });
  };
  const run = async (kind: "pvgis" | "upload", job: () => Promise<void>) => {
    setBusy(kind); setNote(null);
    try { await job(); } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(null);
  };
  const pvgis = () => run("pvgis", async () => {
    const at = d.coords!;
    await keep(await storeWeather(project.id, "pvgis", await fetchPvgis(at.lat, at.lng), at), "Cuaca PVGIS dipakai. Energi dihitung ulang.");
  });
  const upload = (f: File | undefined) => f && run("upload", async () => {
    if (f.size > 12e6) throw new Error("Berkas lebih dari 12 MB. Berkas cuaca satu tahun biasanya di bawah 2 MB.");
    const p = parseWeather(await f.text(), f.name, zone === "" ? null : Number(zone));
    await keep(await storeWeather(project.id, "upload", p.data, p), ["Cuaca dari berkas dipakai. Energi dihitung ulang.", ...p.notes].join(" "));
  });
  const away = now && d.coords && now.lat !== null && now.lng !== null ? distanceKm({ lat: now.lat, lng: now.lng }, d.coords) : null;
  const where = away === null ? "" : away < 0.05 ? "Titik site." : `${num(away, away < 10 ? 1 : 0)} km dari site.`;
  const moved = now?.kind === "pvgis" && away !== null && away >= 1;
  const option = (on: boolean, title: string, body: string, act: () => void, disabled = false) => (
    <button type="button" role="radio" aria-checked={on} className={`s2-choice ${on ? "is-on" : ""}`} disabled={!ready || !!busy || disabled} onClick={act}><i aria-hidden="true" /><span><b>{title}</b><small>{body}</small></span></button>
  );
  return (
    <Section title="Cuaca" end={<span className="s2-note">8.760 jam untuk simulasi</span>}>
      <div className="s2-choices" role="radiogroup" aria-label="Sumber cuaca">
        {option(ready && !now, "NASA POWER 2024", "Satu tahun nyata, data satelit di titik site.", () => { if (now) void run("pvgis", () => keep(null, "Cuaca NASA POWER dipakai. Energi dihitung ulang.")); })}
        {option(now?.kind === "pvgis", busy === "pvgis" ? "Mengambil dari PVGIS..." : "PVGIS untuk titik ini", now?.kind === "pvgis" ? `${now.name}. ${where}` : d.coords ? "Tahun tipikal dari data bertahun-tahun." : "Pilih titik di peta lebih dulu.", () => { if (now?.kind !== "pvgis" || moved) void pvgis(); }, !d.coords)}
        {option(now?.kind === "upload", busy === "upload" ? "Membaca berkas..." : "Unggah EPW, TMY3 atau CSV", now?.kind === "upload" ? `${now.name}. ${where}` : "Dari stasiun cuaca atau konsultan.", () => file.current?.click())}
      </div>
      <input ref={file} type="file" hidden aria-label="Berkas cuaca" accept=".epw,.csv,.txt,.tmy3" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      <label className="s2-field"><span>Untuk CSV saja, EPW dan TMY3 sudah membawa zona waktu</span><select value={zone} onChange={(e) => setZone(e.target.value)}>{ZONES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      {moved && <p className="s2-note is-error">Lokasi sudah pindah {num(away, 1)} km sejak data ini diambil. Pilih PVGIS lagi untuk titik baru.</p>}
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
    </Section>
  );
}
