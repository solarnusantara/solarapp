import { useEffect, useState } from "react";
import { ImagePlus, Plus, Printer, Trash2 } from "lucide-react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { esc, printDocument } from "./print";
import type { ModuleId } from "./steps";
import { SURVEY_FIELDS, surveyDone, surveyOf, type Finding, type Survey } from "./survey";
import { Section, Status, Screen, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const OPTIONS = {
  roofType: ["Metal, bentang lebar", "Metal, standing seam", "Dak beton", "Genteng", "Tanah", "Carport"],
  covering: ["Zincalume", "Galvalum berlapis warna", "Beton", "Genteng beton", "Genteng keramik", "Lainnya"],
  condition: ["Baik", "Perlu perbaikan kecil", "Perlu perbaikan besar"],
  supply: ["400 V, 3 fase", "230 V, 1 fase", "20 kV, 3 fase"],
};
const LABEL: Record<(typeof SURVEY_FIELDS)[number], string> = {
  surveyor: "Surveyor", date: "Tanggal", roofType: "Jenis atap", covering: "Material penutup", condition: "Kondisi", heightM: "Tinggi atap (m)", capacityKnM2: "Kapasitas beban (kN/m²)",
  supplyKva: "Daya sambung PLN (kVA)", supply: "Sistem", lvmdp: "Lokasi LVMDP", route: "Jalur kabel AC",
};

function TextField({ label, value, onCommit, area, type = "text", hideLabel }: { label: string; value: string; onCommit: (v: string) => void; area?: boolean; type?: string; hideLabel?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const p = { value: text, "aria-label": label, onChange: (e: { target: { value: string } }) => setText(e.target.value), onBlur: () => { if (text.trim() !== value) onCommit(text.trim()); } };
  return <label className="s2-field">{!hideLabel && <span>{label}</span>}{area ? <textarea rows={3} {...p} /> : <input type={type} {...p} />}</label>;
}

export default function SurveyScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { project, layout, session, design } = data;
  const s = surveyOf(layout), done = surveyDone(s), findings = s.findings ?? [];
  const [photos, setPhotos] = useState<Array<{ url: string; name: string }>>([]);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => { setPhotos([]); setNote(null); }, [project?.id]);
  const save = async (p: Partial<Survey> | ((s: Survey) => Partial<Survey>)) => {
    if (!session?.doc) return setNote({ text: "Survey belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await session.patch((doc: any) => {
      const now: Survey = doc.settings?.survey ?? {}, next: Record<string, unknown> = { ...now, ...(typeof p === "function" ? p(now) : p) };
      for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === "") delete next[k];
      return { ...doc, settings: { ...doc.settings, survey: next } };
    });
    setNote(ok ? { text: "Tersimpan" } : { text: session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.", bad: true });
  };
  const text = (k: "surveyor" | "date" | "lvmdp" | "route") => <TextField label={LABEL[k]} type={k === "date" ? "date" : "text"} value={s[k] ?? ""} onCommit={(v) => void save({ [k]: v })} />;
  const choice = (k: keyof typeof OPTIONS) => (
    <label className="s2-field"><span>{LABEL[k]}</span><select value={s[k] ?? ""} onChange={(e) => void save({ [k]: e.target.value })}><option value="">Belum diisi</option>{[...new Set([...OPTIONS[k], ...(s[k] ? [s[k]!] : [])])].map((o) => <option key={o}>{o}</option>)}</select></label>
  );
  const number = (k: "heightM" | "capacityKnM2" | "supplyKva", label: string, unit: string, digits: number, max: number) => <NumberField label={label} unit={unit} digits={digits} min={0} max={max} value={s[k] ?? NaN} onCommit={(v) => void save({ [k]: v })} onClear={() => void save({ [k]: undefined })} />;
  const setFinding = (id: number, p: Partial<Finding>) => void save((n) => ({ findings: (n.findings ?? []).map((f) => (f.id === id ? { ...f, ...p } : f)) }));
  const addPhotos = (files: FileList | null) => [...(files ?? [])].forEach((f) => { const r = new FileReader(); r.onload = () => setPhotos((x) => [...x, { url: String(r.result), name: f.name }]); r.readAsDataURL(f); });

  const print = () => {
    const row = (k: string, v: unknown) => `<tr><th>${esc(k)}</th><td>${esc(v || "-")}</td></tr>`;
    const val = (k: (typeof SURVEY_FIELDS)[number]) => { const v = s[k]; return typeof v === "number" ? num(v, v % 1 ? 2 : 0) : k === "date" && v ? new Date(`${v}T00:00`).toLocaleDateString("id-ID") : v; };
    printDocument(`Survey ${project?.name ?? ""}`, `@page{size:A4;margin:16mm}body{font:10pt/1.45 Arial,sans-serif;color:#111}h1{font-size:18pt;margin:0 0 2mm}h2{font-size:11pt;margin:7mm 0 2mm}table{width:100%;border-collapse:collapse}th,td{padding:1.6mm 1mm;border-bottom:.2mm solid #ccc;text-align:left;vertical-align:top}th{width:38%;font-weight:400;color:#555}.f th{width:auto;color:#111;font-weight:700}.p{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.p figure{margin:0;break-inside:avoid}.p img{width:100%;height:60mm;object-fit:cover}figcaption{font-size:8pt;color:#555}`,
      `<h1>Survey lapangan</h1><div>${esc(project?.name)}</div><table>${row("Klien", project?.client_name)}${row("Alamat", design.address)}${row("Koordinat", design.coords && `${num(design.coords.lat, 5)}; ${num(design.coords.lng, 5)}`)}${SURVEY_FIELDS.map((k) => row(LABEL[k], val(k))).join("")}</table>
      <h2>Catatan</h2><div style="white-space:pre-wrap">${esc(s.notes || "-")}</div>
      <h2>Temuan</h2>${findings.length ? `<table class="f"><tr><th>Prioritas</th><th>Temuan</th><th>Tindak lanjut</th></tr>${findings.map((f) => `<tr><td>${esc(f.priority)}</td><td>${esc(f.description || "-")}</td><td>${esc(f.action || "-")}</td></tr>`).join("")}</table>` : "Tidak ada temuan tercatat."}
      ${photos.length ? `<h2>Foto</h2><div class="p">${photos.map((p) => `<figure><img src="${esc(p.url)}"><figcaption>${esc(p.name)}</figcaption></figure>`).join("")}</div>` : ""}`);
  };
  const side = (
    <>
      <Section title="Temuan" end={<button type="button" className="s2-icon" aria-label="Tambah temuan" onClick={() => void save((n) => ({ findings: [...(n.findings ?? []), { id: Date.now(), priority: "Sedang", description: "", action: "" }] }))}><Plus size={14} /></button>}>
        {!findings.length && <p className="s2-note">Belum ada temuan. Catat hal yang bisa menghambat desain atau pemasangan.</p>}
        {findings.map((f) => (
          <div key={f.id} className="s2-finding">
            <div><select aria-label="Prioritas" className={`is-${f.priority.toLowerCase()}`} value={f.priority} onChange={(e) => setFinding(f.id, { priority: e.target.value as Finding["priority"] })}><option>Tinggi</option><option>Sedang</option><option>Rendah</option></select>
              <button type="button" className="s2-icon" aria-label="Hapus temuan" onClick={() => void save((n) => ({ findings: (n.findings ?? []).filter((x) => x.id !== f.id) }))}><Trash2 size={14} /></button></div>
            <TextField label="Temuan" value={f.description} onCommit={(v) => setFinding(f.id, { description: v })} />
            <TextField label="Tindak lanjut" value={f.action} onCommit={(v) => setFinding(f.id, { action: v })} />
          </div>
        ))}
      </Section>
      <button type="button" className="s2-btn is-wide" onClick={print}><Printer size={14} aria-hidden="true" />Cetak laporan survey</button>
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? "Isian tersimpan di proyek dan terlihat oleh semua orang di proyek ini."}</p>
    </>
  );
  return (
    <Screen label="Survey" side={side}>
      <Title sub="Data dari lapangan yang dibutuhkan struktur dan kelistrikan." end={<Status tone={done === SURVEY_FIELDS.length ? "ok" : "warn"}>{done} dari {SURVEY_FIELDS.length} isian</Status>}>Survey lapangan</Title>
      <Section title="Umum"><div className="s2-form-3">{text("surveyor")}{text("date")}
        <div className="s2-field"><span>Alamat</span><p>{design.address ?? "Belum diisi"} <button type="button" className="s2-link" onClick={() => go("location")}>Ubah di Peta</button></p></div></div></Section>
      <Section title="Atap"><div className="s2-form-3">{choice("roofType")}{choice("covering")}{choice("condition")}{number("heightM", "Tinggi atap", "m", 1, 300)}{number("capacityKnM2", "Kapasitas beban, dari ahli struktur", "kN/m²", 2, 100)}</div></Section>
      <Section title="Listrik eksisting"><div className="s2-form-3">{number("supplyKva", "Daya sambung PLN", "kVA", 1, 1e6)}{choice("supply")}{text("lvmdp")}{text("route")}</div></Section>
      <Section title="Catatan"><TextField label="Catatan" hideLabel area value={s.notes ?? ""} onCommit={(v) => void save({ notes: v })} /></Section>
      <Section title="Foto" end={<span className="s2-note">Hanya untuk cetak sekarang, belum disimpan di server</span>}>
        <div className="s2-photos">
          {photos.map((p, i) => <figure key={i}><img src={p.url} alt={p.name} /><button type="button" className="s2-icon" aria-label={`Hapus ${p.name}`} onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}><Trash2 size={14} /></button></figure>)}
          <label><ImagePlus size={18} aria-hidden="true" />Tambah foto<input type="file" accept="image/*" multiple onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} /></label>
        </div>
      </Section>
    </Screen>
  );
}
