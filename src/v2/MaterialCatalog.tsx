// The company's own materials: a datasheet goes in, every number is checked by a person beside its page, then it is kept.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FileText, Plus, Search } from "lucide-react";
import * as api from "../api";
import { engineErrorMessage } from "../engine/client";
import { MAX_FILE_MB, deleteMaterial, fetchKinds, fetchMaterials, optionText, pageUrl, readDatasheet, readNumber, saveMaterial, specText, typed, type Extraction, type Material, type MaterialKind, type ReadItem } from "../materials";
import { useAccount } from "./account";
import { Empty, Row, Section, Title } from "./ui";

const BLANK: ReadItem = { manufacturer: "", model: "", fields: {}, notes: [] };
const CHECK = { text: "", none: "", missing: "Angka ini tidak ditemukan di teks halaman, cek.", image: "Dibaca dari gambar, cek." } as const;

function ReviewForm({ kind, item, index, extraction, open, onPage, onSaved }: { kind: MaterialKind; item: ReadItem; index: number; extraction: Extraction | null; open: boolean; onPage: (page: number) => void; onSaved: (id: string | null) => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => ({ manufacturer: item.manufacturer, model: item.model, source: "", ...Object.fromEntries(kind.fields.map((f) => [f.key, typed(item.fields[f.key]?.value)])) }));
  const [state, setState] = useState<"" | "busy" | "saved">(""), [error, setError] = useState("");
  const read = Object.values(item.fields), doubt = read.filter((f) => CHECK[f.check]).length;
  const put = (k: string, v: string) => { setForm((f) => ({ ...f, [k]: v })); if (state === "saved") setState(""); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (state) return;
    const specs: Record<string, number | string> = {};
    for (const f of kind.fields) {
      const raw = form[f.key].trim();
      if (!raw) continue;
      if (f.type === "text" || f.type === "choice") { specs[f.key] = raw; continue; }
      const n = readNumber(raw);
      if (n === null) { setError(`${f.label}: tulis angka saja, desimal dengan koma. Contoh: 1500 atau 1,5.`); return; }
      specs[f.key] = n;
    }
    const manufacturer = form.manufacturer.trim(), model = form.model.trim(), source = form.source.trim();
    setState("busy"); setError("");
    try {
      if (kind.component) {
        const pages = [...new Set(read.map((f) => f.page))].sort((a, b) => a - b).join(", ");
        const from = [extraction && `${extraction.filename} hal. ${pages}, dibaca AI dan ditinjau`, source].filter(Boolean).join("; ");
        if (!from) throw new Error("Isi sumber data dulu.");
        if (kind.key === "bess") specs.nameplate_w = Number(specs.bess_capacity_kwh ?? 0) * 1000;
        await api.saveCatalogDatasheet({ ...specs, kind: kind.key, manufacturer, model, source: from, nameplate_source: from, ...(kind.key === "hybrid_inverter" ? { hybrid_efficiency_source: from } : {}) } as unknown as Parameters<typeof api.saveCatalogDatasheet>[0]);
        onSaved(null);
      } else {
        onSaved((await saveMaterial({ kind: kind.key, manufacturer, model, specs, source, ...(extraction ? { extraction_id: extraction.id, item: index } : {}) })).id);
      }
      setState("saved");
    } catch (err) { setError(`Belum tersimpan. ${engineErrorMessage(err)}`); setState(""); }
  };
  return (
    <details className="s2-section s2-fold" open={open || undefined}>
      <summary><h2>{`${item.manufacturer} ${item.model}`.trim() || "Material baru"}</h2><span className={doubt ? "is-warn" : undefined}>{state === "saved" ? "Tersimpan" : read.length ? `${read.length} data terbaca${doubt ? `, ${doubt} perlu dicek` : ""}` : ""}</span></summary>
      <form className="s2-stack" onSubmit={save}>
        <div className="s2-form-3">
          <label className="s2-field">Pabrikan (wajib)<input required maxLength={200} value={form.manufacturer} onChange={(e) => put("manufacturer", e.target.value)} /></label>
          <label className="s2-field">Model (wajib)<input required maxLength={200} value={form.model} onChange={(e) => put("model", e.target.value)} /></label>
          <label className="s2-field">Sumber data yang diketik sendiri<input maxLength={300} placeholder="mis. brosur 2026 hal. 4" value={form.source} onChange={(e) => put("source", e.target.value)} /></label>
          {kind.fields.map((f) => { const r = item.fields[f.key]; return (
            <div key={f.key} className="s2-field"><label>{f.label}{f.unit && `, ${f.unit}`}
              {f.type === "choice" ? <select className="s2-select" style={{ width: "100%" }} value={form[f.key]} onChange={(e) => put(f.key, e.target.value)}><option value="">Belum diisi</option>{f.options!.map((o) => <option key={o} value={o}>{optionText(o)}</option>)}</select>
                : <input inputMode={f.type === "text" ? undefined : "decimal"} maxLength={300} value={form[f.key]} onChange={(e) => put(f.key, e.target.value)} />}</label>
              {r && <small className={CHECK[r.check] ? "is-warn" : undefined}>Tercetak “{r.printed}”, <button type="button" className="s2-link" onClick={() => onPage(r.page)}>hal. {r.page}</button>. {CHECK[r.check]}</small>}
            </div>); })}
        </div>
        {item.notes.map((n) => <p key={n} className="s2-note is-warn">{n}</p>)}
        {error && <p className="s2-note is-error" role="alert">{error}</p>}
        <div className="s2-actions"><button type="submit" className="s2-btn is-primary" disabled={!!state}>{state === "busy" ? "Menyimpan" : state === "saved" ? "Tersimpan" : "Simpan"}</button></div>
      </form>
    </details>
  );
}

function Reader({ kinds, ai, maxPages, start, onSaved, onClose }: { kinds: MaterialKind[]; ai: boolean; maxPages: number; start: string; onSaved: (id: string | null) => void; onClose: () => void }) {
  const [kindKey, setKindKey] = useState(start), [file, setFile] = useState<File | null>(null), [first, setFirst] = useState("1");
  const [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [got, setGot] = useState<{ kind: MaterialKind; extraction: Extraction | null; items: ReadItem[]; run: number } | null>(null);
  const [page, setPage] = useState<number | null>(null);
  const picture = useRef<HTMLImageElement>(null), job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => { if (page !== null) picture.current?.scrollIntoView({ block: "nearest" }); }, [page]);
  const kind = kinds.find((k) => k.key === kindKey) ?? kinds[0];
  const show = (extraction: Extraction | null, items: ReadItem[]) => { setPage(null); setGot((g) => ({ kind, extraction, items, run: (g?.run ?? 0) + 1 })); };
  const read = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || busy) return;
    if (file.size > MAX_FILE_MB * 1024 * 1024) { setNote({ text: `Berkas paling besar ${MAX_FILE_MB} MB. Pisahkan halaman yang dibutuhkan, lalu unggah lagi.`, bad: true }); return; }
    const run = (job.current = new AbortController());
    setBusy(true); setGot(null); setNote({ text: "Mengunggah" });
    try {
      const x = await readDatasheet(file, kind.key, Math.max(1, Math.round(Number(first)) || 1), (s) => setNote({ text: s === "queued" ? "Menunggu giliran" : "AI sedang membaca datasheet, biasanya satu sampai dua menit" }), run.signal);
      const r = x.result!, range = `halaman ${r.first_page} sampai ${r.last_page}`;
      setNote({ bad: r.failed_pages.length > 0 || !r.items.length, text: [
        r.items.length ? `${r.items.length} produk terbaca dari ${range}. Cocokkan dengan halamannya sebelum menyimpan.` : `Tidak ada data ${kind.label} di ${range}.`,
        r.failed_pages.length ? `Halaman ${r.failed_pages.map(([a, b]) => (a === b ? a : `${a} sampai ${b}`)).join(", ")} gagal dibaca. Unggah lagi mulai dari sana.` : "",
        r.page_limit_reached ? `Halaman sesudahnya belum dibaca. Unggah lagi mulai halaman ${r.last_page + 1}.` : ""].filter(Boolean).join(" ") });
      show(x, r.items);
    } catch (err) { if (!run.signal.aborted) setNote({ text: `Gagal. ${engineErrorMessage(err)}`, bad: true }); }
    finally { if (!run.signal.aborted) setBusy(false); }
  };
  return (
    <>
      <Title sub="AI menyalin angka dari datasheet. Anda mencocokkannya dengan halaman aslinya, lalu menyimpan." end={<button type="button" className="s2-btn" onClick={onClose}>Tutup</button>}>Tambah dari datasheet</Title>
      <form className="s2-stack" onSubmit={read}>
        <div className="s2-form-3">
          <label className="s2-field">Jenis<select className="s2-select" value={kind.key} disabled={busy} onChange={(e) => { setKindKey(e.target.value); setGot(null); setNote(null); }}>{kinds.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></label>
          <label className="s2-field">Datasheet, PDF, JPG atau PNG<input type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <label className="s2-field">Mulai halaman<input inputMode="numeric" value={first} disabled={busy} onChange={(e) => setFirst(e.target.value)} /></label>
        </div>
        <p className="s2-note">Dibaca paling banyak {maxPages} halaman sekali unggah. Berkas dikirim ke layanan AI luar, jadi jangan unggah penawaran harga atau dokumen rahasia.</p>
        <div className="s2-actions"><button type="submit" className="s2-btn is-primary" disabled={!ai || !file || busy}>{busy ? "Membaca" : "Baca datasheet"}</button><button type="button" className="s2-btn" disabled={busy} onClick={() => { show(null, [BLANK]); setNote(null); }}>Isi sendiri</button></div>
        {!ai && <p className="s2-note is-warn">Pembaca datasheet belum aktif di server. Data tetap bisa diisi sendiri.</p>}
        {note && <p className={`s2-note ${note.bad ? "is-warn" : ""}`} role="status">{note.text}</p>}
      </form>
      {got?.items.map((item, i) => <ReviewForm key={`${got.run}-${i}`} kind={got.kind} item={item} index={i} extraction={got.extraction} open={got.items.length <= 3} onPage={setPage} onSaved={onSaved} />)}
      {got?.extraction && page !== null && <Section title={`${got.extraction.filename}, halaman ${page}`} end={<button type="button" className="s2-link" onClick={() => setPage(null)}>Tutup gambar</button>}><img ref={picture} src={pageUrl(got.extraction.id, page)} alt={`Halaman ${page} dari ${got.extraction.filename}`} style={{ width: "100%", minHeight: 200, background: "#fff" }} /></Section>}
    </>
  );
}

export default function MaterialCatalog({ toggle, start }: { toggle: ReactNode; /** Opens the reader on this kind. */ start: string | null }) {
  // Every company fills in its own, so this follows who may write, not who keeps the shared catalogue.
  const canEdit = useAccount()?.canWrite ?? true;
  const [info, setInfo] = useState<{ kinds: MaterialKind[]; ai_available: boolean; max_pages: number } | null>(null);
  const [list, setList] = useState<Material[]>([]), [picked, setPicked] = useState<string | null>(null);
  const [q, setQ] = useState(""), [only, setOnly] = useState("");
  const [adding, setAdding] = useState(start !== null), [error, setError] = useState("");
  const load = () => fetchMaterials().then(setList, (e) => setError(engineErrorMessage(e)));
  useEffect(() => { fetchKinds().then(setInfo, (e) => setError(engineErrorMessage(e))); void load(); }, []);
  const kindOf = (k: string) => info?.kinds.find((x) => x.key === k);
  const rows = useMemo(() => { const s = q.trim().toLowerCase(); return list.filter((m) => (!only || m.kind === only) && (!s || `${m.manufacturer} ${m.model}`.toLowerCase().includes(s))); }, [list, q, only]);
  const item = rows.find((m) => m.id === picked) ?? rows[0] ?? null, kind = item && kindOf(item.kind);
  const remove = async (m: Material) => {
    if (!window.confirm(`Hapus ${m.manufacturer} ${m.model}? Desain yang sudah memakai angkanya tidak berubah.`)) return;
    try { await deleteMaterial(m.id); await load(); } catch (e) { setError(`Belum terhapus. ${engineErrorMessage(e)}`); }
  };
  return (
    <div className="s2-with-left s2-catalog">
      <aside className="s2-left" aria-label="Daftar material">
        {toggle}
        <label className="s2-search"><Search size={14} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari merek atau model" aria-label="Cari material" /></label>
        <select className="s2-select" aria-label="Jenis material" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">Semua jenis</option>{info?.kinds.filter((k) => !k.component).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
        {canEdit && info && <button type="button" className="s2-btn is-wide" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />Tambah dari datasheet</button>}
        <div className="s2-list">
          {rows.map((m) => <button type="button" key={m.id} className={item === m && !adding ? "is-on" : ""} aria-pressed={item === m && !adding} onClick={() => { setPicked(m.id); setAdding(false); }}><span><b>{m.model}</b><i>{kindOf(m.kind)?.label}</i></span><small>{m.manufacturer}</small></button>)}
          {!rows.length && <p className="s2-note">{list.length ? "Tidak ada yang cocok." : "Belum ada material."}</p>}
        </div>
      </aside>
      <section className="s2-main" aria-label="Rincian material">
        {error && <p className="s2-note is-error" role="alert">{error}</p>}
        {adding && canEdit && info ? <Reader kinds={info.kinds} ai={info.ai_available} maxPages={info.max_pages} start={start ?? "clamp"} onClose={() => setAdding(false)} onSaved={(id) => { if (id) setPicked(id); void load(); }} />
          : !item ? <Empty title="Belum ada material" body="Unggah datasheet klem, rel, kabel atau material lain. Datanya hanya terlihat oleh perusahaan Anda." action={canEdit && info ? <button type="button" className="s2-btn is-primary" onClick={() => setAdding(true)}><FileText size={14} aria-hidden="true" />Tambah dari datasheet</button> : undefined} />
          : <>
            <Title sub={`${item.manufacturer}, ${kind?.label ?? ""}`} end={canEdit && <button type="button" className="s2-btn" onClick={() => void remove(item)}>Hapus</button>}>{item.model}</Title>
            <Section title="Data"><div>{kind?.fields.filter((f) => item.specs[f.key]).map((f) => <Row key={f.key} label={<>{f.label}<small className="s2-origin">{item.specs[f.key].source}</small></>} value={specText(f, item.specs[f.key].value)} />)}</div></Section>
            {item.kind === "cable" && <p className="s2-note">Data kabel ini belum dipakai hitungan. Penampang masih dipilih dari tabel IEC.</p>}
            {item.kind !== "cable" && <p className="s2-note">Data material ini membantu mengganti asumsi generik di perhitungan, tetapi tidak menggantikan verifikasi ahli struktur berlisensi (SNI 1727:2020). Lembar detail dan struktur skematik (PV-005, PV-006*, CV-001*, CV-002*, CV-003, ST-001) tetap disembunyikan secara bawaan hingga datasheet lengkap tersedia.</p>}
          </>}
      </section>
    </div>
  );
}
