// Upload a client's title block and click on it where each value of a sheet belongs.
import { useState, type PointerEvent } from "react";
import Ents from "./cad/Ents";
import { CLIENT_FIELDS, clientFromDxf, drawClientKop, placeOf, type ClientField, type ClientKop } from "./cad/clientKop";
import { TITLE } from "./cad/frame";
import { PAPERS } from "./cad/paper";
import { Pen } from "./cad/pen";
import { dwgToDxf } from "./dwg";

export function ClientKopForm({ kop, save }: { kop: ClientKop | null; save: (k: ClientKop | null) => void }) {
  const [field, setField] = useState<ClientField | null>(null), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const upload = async (file: File) => {
    setBusy(true); setNote(null);
    try {
      if (!/\.(dxf|dwg)$/i.test(file.name)) throw new Error("Pakai berkas DXF atau DWG.");
      save(clientFromDxf(/\.dwg$/i.test(file.name) ? await dwgToDxf(file) : await file.text(), file.name));
      setField("project");
    } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const pick = <label className="s2-btn">{busy ? "Membaca berkas..." : kop ? "Ganti berkas" : "Unggah kop klien, DXF atau DWG"}<input type="file" accept=".dxf,.dwg" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} /></label>;
  if (!kop) return <div className="gb-client">{pick}{note && <p className="s2-note is-error" role="alert">{note}</p>}</div>;
  const page = PAPERS.A3, at = placeOf(kop, page, { x: 230, y: 241, w: 180, h: 46 }), view = kop.mode === "sheet" ? { x: 0, y: 0, ...page } : { ...TITLE };
  const pen = new Pen();
  drawClientKop(pen, kop, at, Object.fromEntries(Object.keys(kop.marks).map((k) => [k, `[${CLIENT_FIELDS[k as ClientField]}]`])), [[`[${CLIENT_FIELDS.history}]`]]);
  const place = (e: PointerEvent<SVGSVGElement>) => {
    if (!field) return;
    const b = e.currentTarget.getBoundingClientRect(), x = view.x + ((e.clientX - b.left) / b.width) * view.w, y = view.y + ((e.clientY - b.top) / b.height) * view.h;
    save({ ...kop, marks: { ...kop.marks, [field]: { x: (x - at.x) / at.w, y: (y - at.y) / at.h, h: kop.marks[field]?.h ?? 2.5 } } });
  };
  const mark = field ? kop.marks[field] : undefined;
  return (
    <div className="gb-client">
      <p className="s2-note">{kop.name}. {kop.mode === "sheet" ? "Seluruh bingkai dipakai di tiap lembar. Isi gambar tetap memakai susunan studio, jadi periksa tiap lembar." : "Menggantikan kotak judul di sudut kanan bawah tiap lembar."}</p>
      <div className="gb-fields" role="group" aria-label="Isian yang ditaruh">{(Object.keys(CLIENT_FIELDS) as ClientField[]).map((k) => <button type="button" key={k} className={`s2-btn ${field === k ? "is-primary" : ""}`} aria-pressed={field === k} onClick={() => setField(field === k ? null : k)}>{CLIENT_FIELDS[k]}{kop.marks[k] ? " ✓" : ""}</button>)}</div>
      <p className="s2-note" role="status">{field ? `Klik tempat ${CLIENT_FIELDS[field].toLowerCase()} mulai ditulis.` : "Pilih isian, lalu klik tempatnya pada gambar."}</p>
      <div className="s2-paper"><svg className="dw" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-label="Kop klien" style={{ cursor: field ? "crosshair" : "default" }} onPointerDown={place}><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#fff" /><Ents ents={pen.ents} /></svg></div>
      {field && mark && <div className="gb-pair">
        <label className="s2-field">Tinggi huruf, mm<input className="s2-input" type="number" min={1.2} max={8} step={0.1} value={mark.h} onChange={(e) => { const h = Number(e.target.value); if (h >= 1.2 && h <= 8) save({ ...kop, marks: { ...kop.marks, [field]: { ...mark, h } } }); }} /></label>
        <button type="button" className="s2-link" onClick={() => { const { [field]: _, ...rest } = kop.marks; save({ ...kop, marks: rest }); }}>Buang isian ini</button>
      </div>}
      <div className="rl-acts">{pick}<button type="button" className="s2-link" onClick={() => { if (window.confirm("Lepas kop klien? Lembar kembali memakai kop studio.")) save(null); }}>Lepas kop klien</button></div>
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
    </div>
  );
}
