// Upload a client's title block and click on it where each value of a sheet belongs.
import { useState, type PointerEvent } from "react";
import Ents from "./cad/Ents";
import { CLIENT_FIELDS, areaOf, clientFromDxf, drawClientKop, placeOf, type Box, type ClientField, type ClientKop } from "./cad/clientKop";
import { FRAME, TITLE } from "./cad/frame";
import { PAPERS } from "./cad/paper";
import { Pen } from "./cad/pen";
import { dwgToDxf } from "./dwg";

export function ClientKopForm({ kop, save }: { kop: ClientKop | null; save: (k: ClientKop | null) => void }) {
  const [field, setField] = useState<ClientField | null>(null), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // The room for the drawing while it is being dragged: from the corner pressed to where the pointer is.
  const [sizing, setSizing] = useState(false), [from, setFrom] = useState<{ x: number; y: number } | null>(null), [drawn, setDrawn] = useState<Box | null>(null);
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
  /** Where the pointer is, as a share of the client's drawing. */
  const spot = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), x = view.x + ((e.clientX - b.left) / b.width) * view.w, y = view.y + ((e.clientY - b.top) / b.height) * view.h;
    return { x: (x - at.x) / at.w, y: (y - at.y) / at.h };
  };
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const between = (a: { x: number; y: number }, b: { x: number; y: number }): Box => ({ x: clamp(Math.min(a.x, b.x)), y: clamp(Math.min(a.y, b.y)), w: clamp(Math.max(a.x, b.x)) - clamp(Math.min(a.x, b.x)), h: clamp(Math.max(a.y, b.y)) - clamp(Math.min(a.y, b.y)) });
  const place = (e: PointerEvent<SVGSVGElement>) => {
    if (sizing) { e.currentTarget.setPointerCapture(e.pointerId); setFrom(spot(e)); return; }
    if (!field) return;
    save({ ...kop, marks: { ...kop.marks, [field]: { ...spot(e), h: kop.marks[field]?.h ?? 2.5 } } });
  };
  const release = (e: PointerEvent<SVGSVGElement>) => {
    if (!from) return;
    const a = between(from, spot(e));
    setFrom(null); setDrawn(null);
    // A click is not a rectangle.
    if (a.w > 0.1 && a.h > 0.1) { save({ ...kop, area: a }); setSizing(false); }
  };
  const room = kop.mode === "sheet" ? drawn ?? areaOf(kop) : null;
  // How much smaller the sheet becomes inside that room, against our own frame on A3.
  const fit = room ? Math.min((room.w * at.w) / (FRAME.x1 - FRAME.x0), (room.h * at.h) / (FRAME.y1 - FRAME.y0)) : 1;
  const side = (key: keyof Box, label: string, total: number) => <label key={key} className="s2-field">{label}, mm<input className="s2-input" type="number" min={0} max={total} step={1} value={Math.round(room![key] * total)} onChange={(e) => { const v = Number(e.target.value) / total, a = { ...room!, [key]: v }; if (v >= 0 && a.w > 0.1 && a.h > 0.1 && a.x + a.w <= 1 && a.y + a.h <= 1) save({ ...kop, area: a }); }} /></label>;
  const mark = field ? kop.marks[field] : undefined;
  return (
    <div className="gb-client">
      <p className="s2-note">{kop.name}. {kop.mode === "sheet" ? "Seluruh bingkai dipakai di tiap lembar. Denah, tabel dan catatan dipasang di dalam kotak putus-putus." : "Menggantikan kotak judul di sudut kanan bawah tiap lembar."}</p>
      <div className="gb-fields" role="group" aria-label="Isian yang ditaruh">{(Object.keys(CLIENT_FIELDS) as ClientField[]).map((k) => <button type="button" key={k} className={`s2-btn ${field === k ? "is-primary" : ""}`} aria-pressed={field === k} onClick={() => setField(field === k ? null : k)}>{CLIENT_FIELDS[k]}{kop.marks[k] ? " ✓" : ""}</button>)}</div>
      <p className="s2-note" role="status">{field ? `Klik tempat ${CLIENT_FIELDS[field].toLowerCase()} mulai ditulis.` : "Pilih isian, lalu klik tempatnya pada gambar."}</p>
      <div className="s2-paper"><svg className="dw" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-label="Kop klien" style={{ cursor: field || sizing ? "crosshair" : "default", touchAction: sizing ? "none" : undefined }} onPointerDown={place} onPointerMove={(e) => { if (from) setDrawn(between(from, spot(e))); }} onPointerUp={release}><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#fff" /><Ents ents={pen.ents} />
        {room && <rect x={at.x + room.x * at.w} y={at.y + room.y * at.h} width={room.w * at.w} height={room.h * at.h} fill="#1f4fbf" fillOpacity={0.06} stroke="#1f4fbf" strokeWidth={0.6} strokeDasharray="3 2" />}
      </svg></div>
      {room && <>
        <div className="rl-acts">
          <button type="button" className={`s2-btn ${sizing ? "is-primary" : ""}`} aria-pressed={sizing} onClick={() => { setSizing(!sizing); setField(null); }}>Atur ruang gambar</button>
          {kop.area && <button type="button" className="s2-link" onClick={() => { const { area: _, ...rest } = kop; save(rest); }}>Pakai deteksi otomatis</button>}
        </div>
        <p className="s2-note" role="status">{sizing ? "Seret pada gambar, dari satu sudut ruang kosong ke sudut seberangnya." : kop.area ? "Ruang gambar diatur sendiri." : "Ruang gambar terdeteksi dari bagian kop yang kosong."}</p>
        {sizing && <div className="gb-pair">{side("x", "Kiri", PAPERS.A3.w)}{side("y", "Atas", PAPERS.A3.h)}{side("w", "Lebar", PAPERS.A3.w)}{side("h", "Tinggi", PAPERS.A3.h)}</div>}
        {fit * 1.8 < 1.4 && <p className="s2-note is-error" role="alert">Ruang gambar sempit: huruf kecil di lembar A3 menjadi {(fit * 1.8).toFixed(1).replace(".", ",")} mm. Perbesar ruang atau pakai kertas A2 atau A1.</p>}
      </>}
      {field && mark && <div className="gb-pair">
        <label className="s2-field">Tinggi huruf, mm<input className="s2-input" type="number" min={1.2} max={8} step={0.1} value={mark.h} onChange={(e) => { const h = Number(e.target.value); if (h >= 1.2 && h <= 8) save({ ...kop, marks: { ...kop.marks, [field]: { ...mark, h } } }); }} /></label>
        <button type="button" className="s2-link" onClick={() => { const { [field]: _, ...rest } = kop.marks; save({ ...kop, marks: rest }); }}>Buang isian ini</button>
      </div>}
      <div className="rl-acts">{pick}<button type="button" className="s2-link" onClick={() => { if (window.confirm("Lepas kop klien? Lembar kembali memakai kop studio.")) save(null); }}>Lepas kop klien</button></div>
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
    </div>
  );
}
