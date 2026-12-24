import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { num } from "./format";
import { LOAD_HELP, averageDay, clockAt, parseLoad, readLoad, storeLoad, type LoadChoice, type LoadUnit } from "./load";
import type { ModuleId } from "./steps";
import { Bars, Row, Section } from "./ui";
import type { StudioData } from "./useStudioData";

/** Measured load of the building: 15, 30 or 60 minute data from the PLN meter or a logger. */
export default function LoadUpload({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { project, session, load, selfUse } = data;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [unit, setUnit] = useState<"" | LoadUnit>("");
  const [zone, setZone] = useState<number | null>(null);
  const [day, setDay] = useState<{ id: string; kw: number[] } | null>(null);
  const file = useRef<HTMLInputElement>(null), clock = zone ?? clockAt(data.design.coords?.lng);
  useEffect(() => {
    if (!project || !load) return;
    let live = true;
    readLoad(project.id, load.id).then((f) => live && setDay({ id: load.id, kw: averageDay(f.hourly) }), () => live && setNote({ text: "Data beban belum terbaca dari server.", bad: true }));
    return () => { live = false; };
  }, [project?.id, load?.id]);
  if (!project) return null;
  const keep = async (choice: LoadChoice | null, text: string) => {
    if (!session?.doc) throw new Error("Proyek belum terbaca dari server. Coba lagi sebentar.");
    const ok = await session.patch((doc: any) => { const { load: _old, ...settings } = doc.settings ?? {}; return { ...doc, settings: choice ? { ...settings, load: choice } : settings }; });
    setNote(ok ? { text } : { text: session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.", bad: true });
  };
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setNote(null);
    try { await job(); } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    setBusy(false);
  };
  const upload = (f: File | undefined) => f && run(async () => {
    if (/\.xlsx?$/i.test(f.name)) throw new Error("Berkas Excel belum bisa dibaca. Simpan sebagai CSV dulu.");
    if (f.size > 12e6) throw new Error("Berkas lebih dari 12 MB. Setahun data 15 menit biasanya di bawah 2 MB.");
    const p = parseLoad(await f.text(), f.name, { unit: unit || null, utcOffsetH: clock });
    await keep(await storeLoad(project.id, p), [`${num(p.file.stepMin)} menit, dibaca sebagai ${p.unit === "kwh" ? "kWh per interval" : "kW rata-rata"}.`, ...p.notes].join(" "));
  });
  return (
    <Section title="Beban terukur" end={<span className="s2-actions">
      {load && <button type="button" className="s2-link" disabled={busy} onClick={() => void run(() => keep(null, "Data beban dilepas dari proyek."))}>Lepas</button>}
      <button type="button" className="s2-link" disabled={busy || !session?.doc} onClick={() => file.current?.click()}><Upload size={13} aria-hidden="true" /> {busy ? "Membaca" : load ? "Ganti berkas" : "Unggah CSV"}</button>
    </span>}>
      <input ref={file} type="file" hidden aria-label="Berkas beban" accept=".csv,.txt,.tsv,.xls,.xlsx" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      {load && <div className="s2-form-2">
        <div>
          <Row label="Berkas" value={load.name} />
          <Row label="Setahun" value={`${num(load.kwh)} kWh`} />
          <Row label={`Puncak ${num(load.stepMin)} menit`} value={`${num(load.peakKw, 1)} kW`} />
          <Row label="Jam terukur" value={`${num(load.measured)} dari 8.760`} tone={load.measured < 8760 ? "warn" : undefined} />
          {selfUse && <><Row label="Energi surya terpakai sendiri" value={`${num(selfUse.share * 100, 1)} %`} /><Row label="Diekspor per tahun" value={`${num(selfUse.exportKwh / 1000, 1)} MWh`} /></>}
          <button type="button" className="s2-link" onClick={() => go("economics")}>Lihat pengaruhnya di Ekonomi</button>
        </div>
        {day?.id === load.id && <Bars height={170} label="Beban rata-rata per jam dalam kW" tickEvery={6} labels={day.kw.map((_, h) => String(h))} values={day.kw} format={(v) => `${num(v, v < 10 ? 1 : 0)} kW`} />}
      </div>}
      <div className="s2-form-2">
        <label className="s2-field"><span>Satuan di berkas</span><select className="s2-select" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}><option value="">Baca dari judul kolom</option><option value="kwh">kWh per interval</option><option value="kw">kW rata-rata</option></select></label>
        <label className="s2-field"><span>Jam di berkas</span><select className="s2-select" value={clock} onChange={(e) => setZone(Number(e.target.value))}><option value={7}>WIB</option><option value={8}>WITA</option><option value={9}>WIT</option></select></label>
      </div>
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? (load ? "Dipakai untuk energi yang terpakai sendiri, hemat, dan Hitung." : `Dengan data ini, hemat dihitung dari energi yang benar-benar terpakai. ${LOAD_HELP}`)}</p>
    </Section>
  );
}
