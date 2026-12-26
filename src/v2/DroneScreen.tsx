import { useMemo, useState } from "react";
import { Plane as PlaneIcon, Upload } from "lucide-react";
import { buildFrame } from "../engine/sceneAdapter";
import { applyReading, foundObjects, readDsm, type Placement, type Reading } from "./drone";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import type { ModuleId } from "./steps";
import { Empty, Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const RACKED = ["fixed_tilt", "east_west"];

export default function DroneScreen({ data, go, person }: { data: StudioData; go: (m: ModuleId) => void; person: string }) {
  const { layout, session } = data, saved = (layout as any)?.settings?.drone as { file?: string; by?: string; at?: string } | undefined;
  const [file, setFile] = useState<File | null>(null), [at, setAt] = useState<Placement>({ groundM: null, eastM: 0, northM: 0 }), [reading, setReading] = useState<Reading | null>(null);
  const [roofs, setRoofs] = useState<string[]>([]), [heights, setHeights] = useState(true), [objects, setObjects] = useState<number[]>([]);
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const found = useMemo(() => (layout && reading ? foundObjects(layout, reading) : []), [layout, reading]);
  const drawn = new Map((layout?.segments ?? []).map((s) => [s.id, s])), hasRoof = drawn.size > 0 && !!layout?.site?.coordinates;
  const racked = RACKED.includes(String(layout?.engine_inputs?.racking ?? "")), rough = !!layout && hasRoof && buildFrame(layout).approximate;
  const read = async (f: File, p: Placement) => {
    if (!layout) return;
    setBusy(true); setNote(null);
    try { const r = await readDsm(layout, f, p); setReading(r); setObjects([]); setRoofs(racked ? [] : r.roofs.filter((x) => x.fit).map((x) => x.id)); }
    catch (e) { setReading(null); setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  const place = (p: Partial<Placement>) => { const next = { ...at, ...p }; setAt(next); if (file) void read(file, next); };
  const apply = async () => {
    if (!reading || !session) return;
    setBusy(true);
    let kept: string[] = [];
    const ok = await session.patch((doc: any) => {
      const r = applyReading(doc, reading, { roofs, heights, objects: objects.map((i) => found[i]) }); kept = r.kept;
      return { ...r.doc, settings: { ...(r.doc.settings ?? {}), drone: { file: file?.name ?? "", ...at, by: person, at: new Date().toISOString() } } };
    }).catch(() => false);
    setBusy(false);
    if (ok) { setReading(null); setObjects([]); }
    setNote(ok ? { text: `Diterapkan ke layout.${kept.length ? ` Modul di ${kept.join(", ")} pernah diedit satu per satu, jadi tidak diisi ulang.` : ""}` } : { text: "Belum tersimpan. Periksa koneksi atau izin akun ini, lalu coba lagi.", bad: true });
  };
  if (!hasRoof) return (
    <Screen label="Drone"><Title>Atap dari drone</Title><Empty title="Lokasi atau atap belum ada" body="Tentukan lokasi dan gambar area atap dulu. Hasil drone dicocokkan dengan atap yang digambar." action={<button type="button" className="s2-btn is-primary" onClick={() => go(layout?.site?.coordinates ? "layout" : "location")}>{layout?.site?.coordinates ? "Buka Layout" : "Buka Lokasi"}</button>} /></Screen>
  );
  const heightsMeasured = reading?.roofs.reduce((n, r) => n + (r.fit?.keepouts.filter((k) => (k.height_above_roof_m ?? 0) > 0).length ?? 0), 0) ?? 0, others = reading?.roofs.reduce((n, r) => n + (r.fit?.other_objects ?? 0), 0) ?? 0;
  const count = roofs.length + objects.length + (heights ? heightsMeasured : 0);
  const side = (
    <>
      <Section title="Berkas DSM">
        <label className={`s2-btn is-wide ${reading ? "" : "is-primary"}`} aria-disabled={busy}><Upload size={14} aria-hidden="true" />{busy ? "Membaca" : file ? "Ganti berkas" : "Pilih GeoTIFF"}<input type="file" accept=".tif,.tiff,image/tiff" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setFile(f); void read(f, at); } }} /></label>
        {file && <Row label="Berkas" value={file.name} />}
        <p className="s2-note">Model ketinggian (DSM) dari WebODM, Pix4D atau DJI Terra, paling besar 96 MB. Berkasnya hanya dibaca, tidak disimpan.</p>
        {saved?.at && <p className="s2-note">Terakhir diterapkan: {saved.file}, {new Date(saved.at).toLocaleDateString("id-ID")}, oleh {saved.by}.</p>}
      </Section>
      <Section title="Penempatan">
        <NumberField label="Elevasi tanah" unit="m" digits={2} min={-500} max={9000} value={at.groundM ?? NaN} onCommit={(v) => place({ groundM: v })} onClear={() => place({ groundM: null })} />
        {reading && <p className="s2-note">DSM ini antara {num(reading.low_elevation_m, 2)} dan {num(reading.high_elevation_m, 2)} m. Yang terendah biasanya tanah. Tanpa elevasi tanah, tinggi atap tidak dihitung.</p>}
        <div className="s2-form-2">
          <NumberField label="Geser timur" unit="m" digits={2} min={-100} max={100} value={at.eastM} onCommit={(v) => place({ eastM: v })} />
          <NumberField label="Geser utara" unit="m" digits={2} min={-100} max={100} value={at.northM} onCommit={(v) => place({ northM: v })} />
        </div>
        <p className="s2-note">Geser kalau hasil drone tidak pas dengan gambar, misalnya karena GPS drone meleset.</p>
      </Section>
      {reading && <Section title="Terapkan">
        <button type="button" className="s2-btn is-wide is-primary" disabled={busy || !session || !count} onClick={() => void apply()}>Terapkan yang dicentang</button>
        <p className="s2-note">Modul yang disusun otomatis diisi ulang mengikuti kemiringan dan penghalang baru.</p>
      </Section>}
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="alert">{note.text}</p>}
    </>
  );
  const deg = (v: number | null | undefined) => (typeof v === "number" ? `${num(v, 1)}°` : "-");
  return (
    <Screen label="Drone" side={side}>
      <Title sub="Kemiringan, arah, tinggi atap dan benda di atasnya, diukur dari model ketinggian drone.">Atap dari drone</Title>
      {rough && <p className="s2-note is-warn" role="alert">Atap ini tidak digambar dari peta, jadi letaknya di dunia nyata hanya perkiraan. Cocokkan dengan geser timur dan utara sebelum menerapkan.</p>}
      {!reading ? <div className="s2-empty"><PlaneIcon size={22} aria-hidden="true" /><b>{busy ? "Membaca DSM" : "Belum ada DSM"}</b><p>{busy ? "Berkas besar bisa butuh beberapa menit." : "Pilih berkas GeoTIFF di panel kanan. Hasilnya dibandingkan dengan gambar, dan baru dipakai kalau disetujui."}</p></div> : <>
        <Section title="Atap"><Table label="Atap" rows={reading.roofs} rowKey={(r) => r.id} empty="" cols={[
          { head: "Pakai", width: "56px", cell: (r) => <input type="checkbox" className="s2-check" aria-label={`Pakai ${drawn.get(r.id)?.name}`} disabled={!r.fit} checked={roofs.includes(r.id)} onChange={(e) => setRoofs((p) => (e.target.checked ? [...p, r.id] : p.filter((x) => x !== r.id)))} /> },
          { head: "Atap", cell: (r) => drawn.get(r.id)?.name ?? "-" },
          { head: "Kemiringan", cell: (r) => (r.fit ? <>{deg(drawn.get(r.id)?.tilt)} menjadi <b>{deg(r.fit.tilt_deg)}</b></> : <span className="is-warn">{r.message}</span>) },
          { head: "Arah", cell: (r) => (!r.fit ? "-" : r.fit.azimuth_deg === null ? "datar" : <>{deg(drawn.get(r.id)?.azimuth)} menjadi <b>{deg(r.fit.azimuth_deg)}</b></>) },
          { head: "Tepi terendah", right: true, cell: (r) => (r.fit?.height_m == null ? "-" : `${num(r.fit.height_m, 2)} m`) },
          { head: "Ketelitian", cell: (r) => (r.fit ? `${num(r.fit.rms_m * 100, 1)} cm, data ${num(r.fit.coverage * 100, 0)}%` : "-") },
        ]} />
          {racked && <p className="s2-note">Modul di proyek ini memakai rangka sendiri, jadi kemiringan atap tidak dicentang otomatis.</p>}
        </Section>
        <Section title="Benda di atap">
          {heightsMeasured > 0 && <div className="s2-checks"><label><input type="checkbox" checked={heights} onChange={(e) => setHeights(e.target.checked)} />Perbarui tinggi {num(heightsMeasured)} penghalang yang sudah digambar</label></div>}
          <Table label="Benda yang belum digambar" rows={found} rowKey={(_, i) => String(i)} empty="Tidak ada benda lain yang terbaca di atap." cols={[
            { head: "Tambah", width: "72px", cell: (_, i) => <input type="checkbox" className="s2-check" aria-label={`Tambah benda ${i + 1}`} checked={objects.includes(i)} onChange={(e) => setObjects((p) => (e.target.checked ? [...p, i] : p.filter((x) => x !== i)))} /> },
            { head: "Benda", cell: (_, i) => `Benda ${i + 1}` }, { head: "Atap", cell: (o) => drawn.get(o.roof)?.name ?? "-" },
            { head: "Tinggi", right: true, cell: (o) => `${num(o.heightM, 2)} m` }, { head: "Ukuran di gambar", right: true, cell: (o) => `${num(o.w / 1000, 2)} × ${num(o.h / 1000, 2)} m` },
          ]} />
          {others > 0 && <p className="s2-note">{num(others)} bentuk memanjang, misalnya parapet atau pipa, tidak diusulkan. Gambar sendiri di Layout.</p>}
        </Section>
      </>}
    </Screen>
  );
}
