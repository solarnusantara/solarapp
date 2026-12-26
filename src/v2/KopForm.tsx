// The drafter's part of the title block, with the block itself as it will print.
import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { fetchProjectLayout, fetchProjects, type Project } from "../api";
import { useBrand } from "./account";
import Ents from "./cad/Ents";
import { TITLE, titleBlock } from "./cad/frame";
import { LOGO_MAX, MAX_FIELDS, NO_KOP, kopOf, traceOutlines, type Kop, type Logo } from "./cad/kop";
import { Pen } from "./cad/pen";
import { reportMeta } from "./report";
import { ClientKopForm } from "./ClientKopForm";
import type { StudioData } from "./useStudioData";

/** A picture loaded through an image element runs no script, also when it is SVG; only its pixels are kept. */
export async function readPicture(file: File, side: number, max: number, type: "image/png" | "image/jpeg"): Promise<{ data: string; w: number; h: number; canvas: HTMLCanvasElement }> {
  if (!/^image\/(png|jpeg|svg\+xml)$/.test(file.type)) throw new Error("Pakai berkas PNG, JPG atau SVG.");
  // A data address, not a blob one: the site's content policy loads pictures from those only.
  const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error("Gambar itu tidak terbaca.")); r.readAsDataURL(file); }), img = new Image();
  img.src = url;
  await img.decode().catch(() => { throw new Error("Gambar itu tidak terbaca."); });
  const iw = img.naturalWidth || 600, ih = img.naturalHeight || 300;
  // A drawing without pixels of its own is enlarged; a photograph is not.
  for (let k = Math.min(file.type === "image/svg+xml" ? Infinity : 1, side / Math.max(iw, ih)); k * Math.max(iw, ih) > 40; k *= 0.8) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(iw * k)); canvas.height = Math.max(1, Math.round(ih * k));
    const c = canvas.getContext("2d")!;
    if (type === "image/jpeg") { c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height); }
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL(type, 0.85);
    if (data.length <= max) return { data, w: canvas.width, h: canvas.height, canvas };
  }
  throw new Error("Gambar terlalu besar.");
}

export async function readLogo(file: File): Promise<Logo> {
  const { data, w, h, canvas } = await readPicture(file, 480, LOGO_MAX, "image/png");
  // The CAD file gets outlines, traced on a smaller copy.
  const k = Math.min(1, 240 / Math.max(w, h)), small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(w * k)); small.height = Math.max(1, Math.round(h * k));
  const c = small.getContext("2d")!;
  c.drawImage(canvas, 0, 0, small.width, small.height);
  const px = c.getImageData(0, 0, small.width, small.height).data, ink = new Uint8Array(small.width * small.height);
  for (let i = 0; i < ink.length; i++) ink[i] = px[4 * i + 3] > 127 && Math.min(px[4 * i], px[4 * i + 1], px[4 * i + 2]) <= 235 ? 1 : 0;
  return { data, w, h, rings: traceOutlines(ink, small.width, small.height) };
}

function Preview({ data, kop }: { data: StudioData; kop: Kop }) {
  const owner = useBrand()?.name;
  const ents = useMemo(() => {
    const p = new Pen(), meta = reportMeta(data.layout);
    titleBlock(p, { project: data.project?.name ?? "Proyek", address: "", client: data.project?.client_name || "", title: "Tata letak modul", type: "Gambar tata letak", no: "PV-001", sheet: 1, sheets: 1, scale: "1:150", capacity: "", meta, date: new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }), owner, kop });
    return p.ents;
  }, [data.layout, data.project, owner, kop]);
  return <div className="s2-paper"><svg className="dw" viewBox={`${TITLE.x - 1} ${TITLE.y - 1} ${TITLE.w + 2} ${TITLE.h + 2}`} role="img" aria-label="Pratinjau kop gambar"><rect x={TITLE.x - 1} y={TITLE.y - 1} width={TITLE.w + 2} height={TITLE.h + 2} fill="#fff" /><Ents ents={ents} /></svg></div>;
}

export default function KopForm({ data }: { data: StudioData }) {
  const { project, session, layout } = data, meta = reportMeta(layout), owner = useBrand()?.name;
  const saved = kopOf(layout), stored = JSON.stringify((layout as any)?.kop ?? null);
  const [kop, setKop] = useState<Kop>(saved), [rows, setRows] = useState(saved.fields), [note, setNote] = useState<string | null>(null), [others, setOthers] = useState<Project[]>([]);
  useEffect(() => { const k = kopOf(data.layout); setKop(k); setRows(k.fields); }, [stored]);
  useEffect(() => { void fetchProjects().then((l) => setOthers(l.filter((p) => p.id !== project?.id && (p.org_id ?? null) === (project?.org_id ?? null)))); }, [project?.id]);
  const save = async (p: Partial<Kop>) => {
    const ok = await session?.patch((doc: any) => ({ ...doc, kop: { ...doc.kop, ...p } }));
    setNote(ok ? null : "Belum tersimpan. Periksa koneksi atau izin akun ini.");
  };
  const type = (p: Partial<Kop>) => setKop((k) => ({ ...k, ...p }));
  const shown: Kop = { ...kop, fields: rows.filter((f) => f.label || f.value) };
  const field = (i: number, p: { label?: string; value?: string }) => setRows((r) => r.map((f, k) => (k === i ? { ...f, ...p } : f)));
  const logo = async (file: File) => { try { const l = await readLogo(file); type({ logo: l }); await save({ logo: l }); } catch (e) { setNote((e as Error).message); } };
  const copy = async (id: string) => {
    const k = kopOf(await fetchProjectLayout(id));
    if (JSON.stringify(k) === JSON.stringify(NO_KOP)) return setNote("Proyek itu belum punya kop sendiri.");
    // Dates belong to the sign-off of one project; names carry over.
    await save({ company: k.company, address: k.address, logo: k.logo, own: k.own, fields: k.fields, checked: { name: k.checked.name, date: "" }, approved: { name: k.approved.name, date: "" } });
    setNote("Kop disalin. Tanggal periksa dan setuju dikosongkan.");
  };
  const signer = (key: "checked" | "approved", label: string, fallback: string) => (
    <div className="gb-pair">
      <label className="s2-field">{label}<input className="s2-input" maxLength={60} placeholder={fallback} value={kop[key].name} onChange={(e) => type({ [key]: { ...kop[key], name: e.target.value } })} onBlur={() => void save({ [key]: kop[key] })} /></label>
      <label className="s2-field">Tanggal<input className="s2-input" type="date" value={kop[key].date} onChange={(e) => { const v = { ...kop[key], date: e.target.value }; type({ [key]: v }); void save({ [key]: v }); }} /></label>
    </div>
  );
  return (
    <div className="gb-kop">
      <Preview data={data} kop={{ ...shown, own: null }} />
      <fieldset disabled={!session}><legend className="s2-note">Klien punya kop sendiri?</legend><ClientKopForm kop={saved.own} save={(own) => void save({ own })} /></fieldset>
      <fieldset disabled={!session}>
        <label className="s2-field">Nama perusahaan<input className="s2-input" maxLength={80} placeholder={owner ?? "PT Tripower Solar Nusantara"} value={kop.company} onChange={(e) => type({ company: e.target.value })} onBlur={() => void save({ company: kop.company.trim() })} /></label>
        <label className="s2-field">Alamat perusahaan<input className="s2-input" maxLength={160} value={kop.address} onChange={(e) => type({ address: e.target.value })} onBlur={() => void save({ address: kop.address.trim() })} /></label>
        <div className="gb-logo">
          <label className="s2-btn">{kop.logo ? "Ganti logo" : "Unggah logo"}<input type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void logo(f); }} /></label>
          {kop.logo && <button type="button" className="s2-link" onClick={() => { type({ logo: null }); void save({ logo: null }); }}>Hapus logo</button>}
          <span className="s2-note">PNG, JPG atau SVG. Di DXF dan DWG logo menjadi garis tepinya.</span>
        </div>
        <datalist id="gb-labels"><option value="SIUJK" /><option value="Nomor kontrak" /><option value="Konsultan" /><option value="Kontraktor" /></datalist>
        {rows.map((f, i) => <div key={i} className="gb-pair">
          <label className="s2-field">Isian {i + 1}<input className="s2-input" list="gb-labels" maxLength={30} value={f.label} onChange={(e) => field(i, { label: e.target.value })} onBlur={() => void save({ fields: rows })} /></label>
          <label className="s2-field">Isi<input className="s2-input" maxLength={60} value={f.value} onChange={(e) => field(i, { value: e.target.value })} onBlur={() => void save({ fields: rows })} /></label>
          <button type="button" className="s2-icon" aria-label={`Hapus isian ${i + 1}`} onClick={() => { const next = rows.filter((_, k) => k !== i); setRows(next); void save({ fields: next }); }}><Trash2 size={15} aria-hidden="true" /></button>
        </div>)}
        {rows.length < MAX_FIELDS && <button type="button" className="s2-link" onClick={() => setRows([...rows, { label: "", value: "" }])}><Plus size={13} aria-hidden="true" /> Tambah isian</button>}
        {signer("checked", "Diperiksa oleh", meta.checked)}
        {signer("approved", "Disetujui oleh", meta.approved)}
      </fieldset>
      {note && <p className="s2-note" role="status">{note}</p>}
      <p className="s2-note">Kop disimpan di proyek ini. Untuk proyek berikutnya, salin dari sini.</p>
      {session && others.length > 0 && <label className="s2-field">Salin kop dari proyek lain<select className="s2-select" value="" onChange={(e) => e.target.value && void copy(e.target.value)}>
        <option value="">Pilih proyek</option>{others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    </div>
  );
}
