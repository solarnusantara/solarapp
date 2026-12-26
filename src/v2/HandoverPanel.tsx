// The side panel of the sheets a person fills in: places on the plan, texts, equipment origin, attached files
// and the lists as spreadsheets.
import { useMemo, useRef, useState } from "react";
import { Download, Paperclip, Trash2 } from "lucide-react";
import { boqCsv, designLines, mergeBoq } from "./boq";
import { cableList, scheduleCsv } from "./cad/cables";
import { equipmentCsv, equipmentList } from "./cad/more";
import type { DrawingSet } from "./cad/set";
import { signCsv, type Sign } from "./cad/signs";
import { ATTACH_KINDS, NOTE_KEYS, attachmentsOf, noteOf, type AttachKind, type Attachment, type NoteKey } from "./docsData";
import { download } from "./download";
import { deleteFile, putFile } from "./files";
import { NumberField } from "./LayoutFrame";
import { PIN_KINDS, pinsOf, type NamedPin, type Pin, type PinKind } from "./pins";
import { safeName, signsFor, wrapFile } from "./extraFiles";
import { storePicture } from "./photos";
import { TextField } from "./SurveyScreen";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

const MAX_BYTES = 3 * 1024 * 1024;
type Patch = (fn: (doc: any) => any) => Promise<boolean>;

/** Places on a small copy of the plan: pick a thing, click where it stands, drag to correct, or type metres. */
export function Places({ data, set }: { data: StudioData; set: DrawingSet }) {
  const pins = useMemo(() => pinsOf(data.layout), [data.layout]), [kind, setKind] = useState<PinKind>("lvmdp"), [at, setAt] = useState<string | null>(null), [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null), [note, setNote] = useState("");
  const svg = useRef<SVGSVGElement>(null), plan = set.plan, chosen = pins.find((p) => p.id === at);
  const all = [...plan.modules.flatMap((m) => [m, { x: m.x + m.w, y: m.y + m.h }]), ...(plan.site ?? []), ...pins];
  const x0 = Math.min(...all.map((p) => p.x)), y0 = Math.min(...all.map((p) => p.y)), w = Math.max(...all.map((p) => p.x)) - x0, h = Math.max(...all.map((p) => p.y)) - y0, pad = Math.max(w, h, 1000) * 0.2;
  // The box holds still while something is dragged.
  const held = useRef<number[] | null>(null), box = held.current ?? [x0 - pad, y0 - pad, w + 2 * pad, h + 2 * pad], r = Math.max(box[2], box[3]) / 60;
  const patch: Patch = async (fn) => { const ok = !!(await data.session?.patch(fn)); setNote(ok ? "" : "Belum tersimpan. Coba lagi."); return ok; };
  const put = (id: string, pin: Pin) => patch((doc) => ({ ...doc, sitePins: { ...doc.sitePins, [id]: { kind: pin.kind, x: Math.round(pin.x), y: Math.round(pin.y), ...(pin.note ? { note: pin.note } : {}) } } }));
  const remove = (id: string) => { setAt(null); void patch((doc) => { const next = { ...doc.sitePins }; delete next[id]; return { ...doc, sitePins: next }; }); };
  const add = (p: { x: number; y: number }) => { const id = crypto.randomUUID(); setAt(id); void put(id, { kind, ...p }); };
  const where = (e: React.PointerEvent | React.MouseEvent) => { const m = svg.current!.getScreenCTM()!.inverse(); return { x: m.a * e.clientX + m.c * e.clientY + m.e, y: m.b * e.clientX + m.d * e.clientY + m.f }; };
  const shown = (p: NamedPin) => (live?.id === p.id ? { ...p, ...live } : p);
  return (
    <Section title="Letak di denah">
      <label className="s2-field"><span>Yang ditandai</span><select className="s2-select" value={kind} onChange={(e) => setKind(e.target.value as PinKind)}>{Object.entries(PIN_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
      <svg ref={svg} viewBox={box.join(" ")} style={{ width: "100%", maxHeight: 280, touchAction: "none", border: "1px solid var(--border-strong)", borderRadius: 6, cursor: "crosshair" }} role="group" aria-label="Denah untuk menandai letak"
        onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).tagName === "rect") add(where(e)); }}>
        {plan.modules.map((m, i) => <rect key={i} x={m.x} y={m.y} width={m.w} height={m.h} transform={m.rot ? `rotate(${m.rot} ${m.x + m.w / 2} ${m.y + m.h / 2})` : undefined} fill="currentColor" fillOpacity={0.18} />)}
        {pins.map((p) => { const q = shown(p); return (
          <g key={p.id} tabIndex={0} role="button" aria-label={`${p.tag}, ${PIN_KINDS[p.kind].label}`} aria-pressed={p.id === at} style={{ cursor: "move" }}
            onFocus={() => setAt(p.id)}
            onPointerDown={(e) => { setAt(p.id); e.currentTarget.setPointerCapture(e.pointerId); held.current = box; }}
            onPointerMove={(e) => { if (e.buttons && held.current) setLive({ id: p.id, ...where(e) }); }}
            onPointerUp={() => { held.current = null; if (live) void put(p.id, { ...p, ...live }); setLive(null); }}
            onKeyDown={(e) => {
              const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
              if (e.key === "Delete") remove(p.id);
              else if (d) { e.preventDefault(); void put(p.id, { ...p, x: p.x + d[0] * (e.shiftKey ? 1000 : 100), y: p.y + d[1] * (e.shiftKey ? 1000 : 100) }); }
            }}>
            <circle cx={q.x} cy={q.y} r={r} fill={p.id === at ? "currentColor" : "var(--input)"} stroke="currentColor" strokeWidth={r / 4} />
            <text x={q.x + r * 1.3} y={q.y + r * 0.7} fontSize={r * 2.2} fill="currentColor">{p.tag}</text>
          </g>
        ); })}
      </svg>
      <button type="button" className="s2-btn is-wide" onClick={() => add({ x: x0 + w + pad / 2, y: y0 + h / 2 })}>Tambah di sisi kanan array</button>
      {chosen && <>
        <div className="s2-form-2">
          <NumberField label={`${chosen.tag}, X`} unit="m" digits={2} value={chosen.x / 1000} onCommit={(v) => void put(chosen.id, { ...chosen, x: v * 1000 })} />
          <NumberField label={`${chosen.tag}, Y`} unit="m" digits={2} value={chosen.y / 1000} onCommit={(v) => void put(chosen.id, { ...chosen, y: v * 1000 })} />
        </div>
        <TextField key={chosen.id} label="Keterangan atau nama jalan" value={chosen.note ?? ""} onCommit={(v) => void put(chosen.id, { ...chosen, note: v })} />
        <button type="button" className="s2-btn is-wide" onClick={() => remove(chosen.id)}><Trash2 size={14} aria-hidden="true" />Hapus {chosen.tag}</button>
      </>}
      <p className="s2-note">Klik denah untuk menandai. Geser titik, atau pakai tombol panah, untuk membetulkan.</p>
      {note && <p className="s2-note is-warn" role="alert">{note}</p>}
    </Section>
  );
}

/** Writes one entry of a record in the settings; an empty value is taken out. */
function useSetting(data: StudioData) {
  const [note, setNote] = useState("");
  const save = async (name: "notes" | "signs" | "equipment", key: string, value: unknown) => {
    const ok = !!(await data.session?.patch((doc: any) => { const next = { ...doc.settings?.[name], [key]: value }; if (value === undefined) delete next[key]; return { ...doc, settings: { ...doc.settings, [name]: next } }; }));
    setNote(ok ? "Tersimpan" : "Belum tersimpan. Coba lagi.");
  };
  return { save, note: note && <p className="s2-note" role="status">{note}</p> };
}

export function Notes({ data }: { data: StudioData }) {
  const { save, note } = useSetting(data);
  return (
    <Section title="Teks lembar catatan">
      {(Object.keys(NOTE_KEYS) as NoteKey[]).map((k) => <TextField key={k} area label={NOTE_KEYS[k].label} value={noteOf(data.layout, k)} onCommit={(v) => void save("notes", k, v)} />)}
      <p className="s2-note">Satu baris satu butir. Isi awal hanya usulan, sesuaikan dengan kontrak.</p>
      <button type="button" className="s2-link" onClick={() => (Object.keys(NOTE_KEYS) as NoteKey[]).forEach((k) => void save("notes", k, undefined))}>Kembalikan ke teks awal</button>
      {note}
    </Section>
  );
}

export function SignTexts({ data, signs }: { data: StudioData; signs: Sign[] }) {
  const { save, note } = useSetting(data);
  return (
    <Section title="Tulisan label dan rambu">
      {signs.map((s, i) => <TextField key={s.id} label={`${i + 1}. ${s.where}`} value={s.text} onCommit={(v) => void save("signs", s.id, v || undefined)} />)}
      <p className="s2-note">Kosongkan untuk kembali ke usulan.</p>
      {signs.some((s) => s.id === "optimiser" || s.id === "rsd") && <p className="s2-note">Label optimiser dan rapid shutdown tidak diusulkan: salin dari manual pabrik. Isi &quot;tidak ada&quot; bila fungsinya tidak dipakai.</p>}
      {note}
    </Section>
  );
}

export function EquipmentOrigin({ data }: { data: StudioData }) {
  const { save, note } = useSetting(data), list = equipmentList({ design: data.design, layout: data.layout });
  return (
    <Section title="Merek, asal dan tahun">
      {list.map((e) => (
        <details key={e.id} className="s2-group">
          <summary>{e.type}<i>{e.brand && e.origin && e.year ? "lengkap" : "belum"}</i></summary>
          {([["brand", "Merek"], ["origin", "Negara asal"], ["year", "Tahun produksi"]] as const).map(([k, label]) => <TextField key={k} label={label} value={e[k]} onCommit={(v) => void save("equipment", e.id, { brand: e.brand, origin: e.origin, year: e.year, [k]: v })} />)}
        </details>
      ))}
      {note}
    </Section>
  );
}

export function Attachments({ data }: { data: StudioData }) {
  const [kind, setKind] = useState<AttachKind>("datasheet"), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const files = attachmentsOf(data.layout), project = data.project?.id, input = useRef<HTMLInputElement>(null);
  const save = (change: (list: Attachment[]) => Attachment[], site?: [string, string | undefined]) => data.session?.patch((doc: any) => {
    const siteData = { ...doc.settings?.siteData };
    if (site) { if (site[1] === undefined) delete siteData[site[0]]; else siteData[site[0]] = site[1]; }
    return { ...doc, settings: { ...doc.settings, attachments: change(attachmentsOf(doc)), ...(site ? { siteData } : {}) } };
  });
  const add = async (file: File) => {
    if (!project) return setNote("Proyek belum terbaca dari server.");
    const picture = file.type.startsWith("image/");
    if (!picture && file.type !== "application/pdf") return setNote("Pakai PDF, JPG atau PNG.");
    if (!picture && file.size > MAX_BYTES) return setNote("PDF paling besar 3 MB. Perkecil dulu.");
    setBusy(true); setNote("");
    try {
      let id: string;
      if (picture) id = await storePicture(project, file);
      else { id = `weather-${crypto.randomUUID()}`; await putFile(project, id, await wrapFile(file)); }
      // A study that the utility asks for is recorded as present by its file.
      const ok = await save((l) => [...l, { id, kind, name: file.name.slice(0, 120) }], kind.startsWith("doc") ? [kind, file.name.slice(0, 120)] : undefined);
      setNote(ok ? "Tersimpan" : "Berkas terkirim tetapi belum tercatat. Coba lagi.");
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async (f: Attachment) => {
    const other = files.find((x) => x.id !== f.id && x.kind === f.kind);
    if (!(await save((l) => l.filter((x) => x.id !== f.id), f.kind.startsWith("doc") ? [f.kind, other?.name] : undefined))) return setNote("Belum terhapus. Coba lagi.");
    if (project) await deleteFile(project, f.id).catch(() => {});
  };
  return (
    <Section title="Lampiran">
      <label className="s2-field"><span>Jenis</span><select className="s2-select" value={kind} onChange={(e) => setKind(e.target.value as AttachKind)}>{Object.entries(ATTACH_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <button type="button" className="s2-btn is-wide" disabled={busy} onClick={() => input.current?.click()}><Paperclip size={14} aria-hidden="true" />{busy ? "Mengirim" : "Pilih PDF atau foto"}</button>
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
      {files.map((f, i) => (
        <div key={f.id} className="s2-row"><span>L{i + 1}. {f.name}<small className="s2-sub">{ATTACH_KINDS[f.kind]}</small></span>
          <button type="button" className="s2-btn" aria-label={`Hapus ${f.name}`} onClick={() => void remove(f)}><Trash2 size={14} aria-hidden="true" /></button></div>
      ))}
      {note && <p className="s2-note" role="status">{note}</p>}
    </Section>
  );
}

export function SignEditor({ data }: { data: StudioData }) {
  const signs = useMemo(() => signsFor(data.design, data.layout), [data.design, data.layout]);
  return <SignTexts data={data} signs={signs} />;
}

const LISTS = [
  { id: "schedule", file: "Jadwal-kabel", label: "Jadwal kabel, CSV", csv: (d: StudioData) => scheduleCsv(cableList(d.design)) },
  { id: "signs", file: "Label-rambu", label: "Daftar label, CSV", csv: (d: StudioData) => signCsv(signsFor(d.design, d.layout)) },
  { id: "bom", file: "Material", label: "Daftar material, CSV", csv: (d: StudioData) => boqCsv(mergeBoq(designLines(d.design, d.layout), [])) },
  { id: "equipment", file: "Peralatan", label: "Daftar peralatan, CSV", csv: (d: StudioData) => equipmentCsv(equipmentList({ design: d.design, layout: d.layout })) },
];
/** The open sheet's own list as a spreadsheet. */
export function ListDownload({ data, sheet }: { data: StudioData; sheet: string }) {
  const name = safeName(data.project?.name ?? "proyek");
  return <>{LISTS.filter((l) => sheet.startsWith(l.id)).map((l) => <button key={l.id} type="button" className="s2-btn is-wide" onClick={() => download(`${l.file}-${name}.csv`, l.csv(data), "text/csv;charset=utf-8")}><Download size={14} aria-hidden="true" />{l.label}</button>)}</>;
}
