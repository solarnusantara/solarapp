import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { FileText, Plus, Search, Upload } from "lucide-react";
import * as api from "../api";
import { emptyInverterForm, emptyModuleForm, getDatasheetPdfUrl, inverterFormToPayload, moduleFormToPayload, type EditorState } from "../catalogForms";
import { engineErrorMessage } from "../engine/client";
import { fetchHelioPage, isHelioId, mapHelioItems, type HelioKind } from "../helioCatalog";
import { AUTHENTIC_BATTERIES, AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, inverterDesignGaps, moduleDesignGaps, upsertHelioCatalog, useCatalogVersion, type BatterySpec, type InverterSpec, type PVModuleSpec } from "../pvDatabase";
import { isNum, num } from "./format";
import MaterialCatalog from "./MaterialCatalog";
import type { ModuleId } from "./steps";
import { Empty, Row, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

type Kind = "module" | "inverter" | "battery";
type Item = { kind: "module"; x: PVModuleSpec } | { kind: "inverter"; x: InverterSpec } | { kind: "battery"; x: BatterySpec };
const KINDS: Array<[Kind, string]> = [["module", "Modul"], ["inverter", "Inverter"], ["battery", "Baterai"]];
const rating = (i: Item) => (i.kind === "module" ? `${num(i.x.powerWp)} W` : i.kind === "inverter" ? `${num(i.x.ratedPowerKw, i.x.ratedPowerKw % 1 ? 1 : 0)} kW` : `${num(i.x.ratedCapacityKwh, i.x.ratedCapacityKwh % 1 ? 1 : 0)} kWh`);
const pdfOf = (i: Item) => (i.kind === "battery" ? null : getDatasheetPdfUrl(`${i.x.id} ${i.x.model}`) ?? i.x.sourceRef.match(/https?:\/\/\S+/)?.[0] ?? null);
/** What was noted about the origin, without the name of the service it came through. */
const noted = (ref: string) => ref.replace(/^helio(\s*—\s*)?/i, "").replace(/\s*—\s*/g, ", ").replace(/https?:\/\/\S+/g, "").replace(/[\s·,]+$/, "");
const v = (x: number | undefined, unit: string, max = 2) => (isNum(x) ? `${x.toLocaleString("id-ID", { maximumFractionDigits: max })} ${unit}`.trim() : "-");

function specs(i: Item): Array<[string, Array<[string, string]>]> {
  if (i.kind === "module") { const m = i.x; return [
    ["Listrik, kondisi uji standar", [["Daya", v(m.powerWp, "W")], ["Vmp", v(m.vmp, "V")], ["Imp", v(m.imp, "A")], ["Voc", v(m.voc, "V")], ["Isc", v(m.isc, "A")], ["Efisiensi", v(m.efficiencyPct, "%")], ["Tegangan sistem maksimum", v(m.maxSystemVoltage, "V")], ["Sekering seri maksimum", v(m.maxSeriesFuse, "A")]]],
    ["Koefisien suhu", [["Daya", v(m.tempCoeffPmax, "%/°C", 3)], ["Voc", v(m.tempCoeffVoc, "%/°C", 3)], ["Isc", v(m.tempCoeffIsc, "%/°C", 3)]]],
    ["Fisik", [["Ukuran", m.widthMm && m.heightMm ? `${num(m.heightMm)} × ${num(m.widthMm)}${m.depthMm ? ` × ${num(m.depthMm)}` : ""} mm` : "-"], ["Berat", v(m.weightKg, "kg", 1)], ["Jenis sel", m.cellType ?? "-"], ["Dua sisi (bifacial)", m.bifacial === undefined ? "-" : m.bifacial ? (isNum(m.bifacialityFactor) ? `Ya, faktor ${num(m.bifacialityFactor * 100)} %` : "Ya") : "Tidak"]]],
  ]; }
  if (i.kind === "inverter") { const n = i.x; return [
    ["Sisi DC", [["Tegangan maksimum", v(n.maxDcVoltageV, "V")], ["Rentang MPPT", n.mpptVoltageRangeV ? `${num(n.mpptVoltageRangeV[0])} sampai ${num(n.mpptVoltageRangeV[1])} V` : "-"], ["Tegangan nominal", v(n.nominalDcVoltageV, "V")], ["Jumlah MPPT", v(n.mpptCount, "")], ["Masukan string", v(n.totalDcInputs, "")], ["Arus maksimum", v(n.maxDcCurrentA, "A")]]],
    ["Sisi AC", [["Daya nominal", v(n.ratedPowerKw, "kW")], ["Daya maksimum", v(n.maxPowerKw, "kW")], ["Tegangan", n.acVoltage?.replace("1-Ph", "1 fasa").replace("3-Ph", "3 fasa") ?? "-"], ["Arus maksimum", v(n.maxAcCurrentA, "A")]]],
    ["Efisiensi dan fisik", [["Efisiensi maksimum", v(n.maxEfficiencyPct, "%")], ["Efisiensi Eropa", v(n.euroEfficiencyPct, "%")], ["Ukuran", n.dimensionsMm ? `${n.dimensionsMm.map((x) => num(x)).join(" × ")} mm` : "-"], ["Berat", v(n.weightKg, "kg", 1)], ["Perlindungan", n.ipRating ?? "-"]]],
  ]; }
  const b = i.x; return [
    ["Kapasitas", [["Nominal", v(b.ratedCapacityKwh, "kWh")], ["Terpakai", v(b.usableCapacityKwh, "kWh")], ["Daya", v(b.continuousPowerKw, "kW")], ["Tegangan nominal", v(b.nominalVoltageV, "V")], ["Laju C", b.cRate]]],
    ["Umur dan efisiensi", [["Siklus", `${num(b.cycleLife)} pada DoD ${num(b.dodPct)} %`], ["Efisiensi bolak-balik", v(b.roundTripEfficiencyPct, "%")]]],
    ["Fisik", [["Kimia sel", b.chemistry], ["Ukuran", `${b.dimensionsMm.map((x) => num(x)).join(" × ")} mm`], ["Berat", v(b.weightKg, "kg")], ["Pendingin", b.coolingType === "Liquid Cooled" ? "Cairan" : "Udara"], ["Perlindungan", b.ipRating]]],
  ];
}

const MODULE_FIELDS = [["manufacturer", "Pabrikan", 1], ["model", "Model", 1], ["powerWp", "Daya, W", 1], ["technology", "Jenis sel", 0], ["heightMm", "Panjang, mm", 0], ["widthMm", "Lebar, mm", 0], ["depthMm", "Tebal, mm", 0], ["weightKg", "Berat, kg", 0], ["maxSystemVoltage", "Tegangan sistem maksimum, V", 0], ["datasheetUrl", "Alamat datasheet (https)", 0]] as const;
const INVERTER_FIELDS = [["manufacturer", "Pabrikan", 1], ["model", "Model", 1], ["ratedPowerKw", "Daya nominal, kW", 1], ["maxPowerKw", "Daya maksimum, kW", 0], ["vOutV", "Tegangan AC, V", 0], ["maxDcVoltageV", "Tegangan DC maksimum, V", 0], ["mpptMinV", "MPPT terendah, V", 1], ["mpptMaxV", "MPPT tertinggi, V", 1], ["mpptCount", "Jumlah MPPT", 0], ["inputsPerMppt", "String per MPPT", 0], ["iMaxPerMpptA", "Arus maksimum per MPPT, A", 1], ["iscMaxPerMpptA", "Isc maksimum per MPPT, A", 0], ["nominalDcVoltageV", "Tegangan DC nominal, V", 0], ["maxEfficiencyPct", "Efisiensi maksimum, %", 0], ["euroEfficiencyPct", "Efisiensi Eropa, %", 0], ["weightKg", "Berat, kg", 0], ["datasheetUrl", "Alamat datasheet (https)", 0]] as const;

function AddForm({ kind, onDone, onCancel }: { kind: HelioKind; onDone: (id: string, note: string) => void; onCancel: () => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => ({ ...(kind === "module" ? emptyModuleForm() : emptyInverterForm()) }));
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const editor = { kind, form } as unknown as EditorState;
    // Indonesian decimals are typed with a comma.
    for (const k of Object.keys(form)) if (/^\s*-?\d+,\d+\s*$/.test(form[k])) (editor.form as any)[k] = form[k].replace(",", ".");
    const body = editor.kind === "module" ? moduleFormToPayload(editor.form) : inverterFormToPayload(editor.form);
    if (typeof body === "string") { setError(body); return; }
    setBusy(true); setError("");
    try { const r = await api.saveCatalogDatasheet(body); onDone(`helio:${r.skuId}`, ["Tersimpan di katalog.", ...r.warnings].join(" ")); }
    catch (err) { setError(`Belum tersimpan. ${engineErrorMessage(err)}`); setBusy(false); }
  };
  return (
    <form className="s2-stack" onSubmit={save}>
      <Title sub="Isi dari datasheet. Kosongkan yang tidak tertulis di sana.">{kind === "module" ? "Tambah modul" : "Tambah inverter"}</Title>
      <div className="s2-form-3">{(kind === "module" ? MODULE_FIELDS : INVERTER_FIELDS).map(([k, label, need]) => (
        <label key={k} className="s2-field">{label}{need ? " (wajib)" : ""}<input required={!!need} value={form[k] ?? ""} onChange={(e) => { const t = e.target.value; setForm((f) => ({ ...f, [k]: t })); }} /></label>
      ))}</div>
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
      <div className="s2-actions"><button type="submit" className="s2-btn is-primary" disabled={busy}>{busy ? "Menyimpan" : "Simpan ke katalog"}</button><button type="button" className="s2-btn" disabled={busy} onClick={onCancel}>Batal</button></div>
    </form>
  );
}

export default function CatalogScreen({ data, canEdit, go }: { data: StudioData; canEdit: boolean; go: (m: ModuleId) => void }) {
  const version = useCatalogVersion();
  const [kind, setKind] = useState<Kind>("module");
  const [q, setQ] = useState(""), [brand, setBrand] = useState(""), [onlyPdf, setOnlyPdf] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /** The company's own materials instead of the catalogue; `start`: reading a datasheet of this kind. */
  const [own, setOwn] = useState<{ start: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [remote, setRemote] = useState<{ hits: Set<string>; next: number | null; state: "busy" | "ok" | "error" }>({ hits: new Set(), next: null, state: "ok" });
  const file = useRef<HTMLInputElement>(null);

  const load = async (offset: number, signal?: AbortSignal) => {
    if (kind === "battery") return;
    setRemote((r) => ({ ...r, state: "busy" }));
    try {
      const page = await fetchHelioPage(kind, { q, offset }, signal), m = mapHelioItems(kind, page.items);
      upsertHelioCatalog(m);
      const ids = [...m.modules, ...m.inverters].map((x) => x.id);
      setRemote((r) => ({ hits: new Set(offset ? [...r.hits, ...ids] : ids), next: page.next_offset, state: "ok" }));
    } catch { if (!signal?.aborted) setRemote((r) => ({ ...r, state: "error" })); }
  };
  useEffect(() => {
    const ac = new AbortController(), timer = setTimeout(() => void load(0, ac.signal), q.trim() ? 300 : 0);
    return () => { clearTimeout(timer); ac.abort(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind]);

  const all = useMemo<Item[]>(() => (kind === "module" ? AUTHENTIC_PV_MODULES.map((x) => ({ kind, x })) : kind === "inverter" ? AUTHENTIC_INVERTERS.map((x) => ({ kind, x })) : AUTHENTIC_BATTERIES.map((x) => ({ kind: "battery" as const, x }))), [kind, version]);
  const brands = useMemo(() => [...new Set(all.map((i) => i.x.manufacturer))].sort(), [all]);
  const pdfCount = useMemo(() => all.filter((i) => !!pdfOf(i)).length, [all]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter((i) => (!onlyPdf || !!pdfOf(i)) && (!brand || i.x.manufacturer === brand) && (!s || (isHelioId(i.x.id) ? remote.hits.has(i.x.id) : `${i.x.manufacturer} ${i.x.model} ${rating(i)}`.toLowerCase().includes(s))))
      .sort((a, b) => Number(!!pdfOf(b)) - Number(!!pdfOf(a)));
  }, [all, brand, onlyPdf, q, remote.hits]);
  const item = rows.find((i) => i.x.id === picked) ?? rows[0] ?? null;
  const pdf = item && pdfOf(item);
  const gaps = !item || item.kind === "battery" ? [] : item.kind === "module" ? moduleDesignGaps(item.x) : inverterDesignGaps(item.x);
  const { design, layout, session, project } = data;
  const usedId = item?.kind === "module" ? (design.moduleChosen ? design.module?.id : null) : item?.kind === "inverter" ? (design.inverterChosen ? design.solution?.inverter.id : null) : null;

  const upload = async (f: File) => {
    const format = f.name.toLowerCase().endsWith(".pan") ? "pan" as const : f.name.toLowerCase().endsWith(".ond") ? "ond" as const : null;
    if (!format) { setNote({ text: "Pilih berkas .PAN untuk modul atau .OND untuk inverter.", bad: true }); return; }
    setNote({ text: `Membaca ${f.name}` });
    try {
      const r = await api.uploadCatalogFile(f, format);
      setKind(format === "pan" ? "module" : "inverter"); setQ(""); setBrand(""); setPicked(`helio:${r.skuId}`);
      setNote({ text: [`${f.name} tersimpan di katalog.`, ...r.warnings].join(" ") });
    } catch (err) { setNote({ text: `${f.name} belum tersimpan. ${engineErrorMessage(err)}`, bad: true }); }
  };
  /** Only where the drawn modules keep their size; another size needs a new arrangement in Layout. */
  const use = async (m: PVModuleSpec) => {
    const w = Math.max(m.widthMm!, m.heightMm!), h = Math.min(m.widthMm!, m.heightMm!);
    const fits = (s: any) => !s.panels?.length || (Math.max(s.moduleWidth, s.moduleHeight) === w && Math.min(s.moduleWidth, s.moduleHeight) === h);
    const other = (layout?.segments ?? []).filter((s) => !fits(s)).length;
    const ok = await session?.patch((doc) => ({ ...doc, segments: (doc.segments ?? []).map((s: any) => (fits(s) ? { ...s, moduleId: m.id, moduleWatts: m.powerWp, moduleWidth: w, moduleHeight: h } : s)) }));
    setNote(!ok ? { text: "Belum tersimpan di proyek. Coba lagi.", bad: true } : other ? { text: `${num(other)} segmen berisi modul ukuran lain dan tidak diubah. Ganti di Layout supaya susunannya dihitung ulang.`, bad: true } : { text: `Dipakai di ${project!.name}.` });
  };
  const pick = (id: string) => { setPicked(id); setAdding(false); setNote(null); };

  const toggle = <div className="s2-toggle" role="group" aria-label="Jenis komponen">{KINDS.map(([k, label]) => <button type="button" key={k} aria-pressed={!own && kind === k} onClick={() => { setOwn(null); setKind(k); setBrand(""); setOnlyPdf(false); setPicked(null); setAdding(false); setNote(null); }}>{label}</button>)}<button type="button" aria-pressed={!!own} onClick={() => setOwn({ start: null })}>Material</button></div>;
  if (own) return <MaterialCatalog toggle={toggle} start={own.start} />;

  return (
    <div className="s2-with-left s2-catalog">
      <aside className="s2-left" aria-label="Daftar komponen">
        {toggle}
        <label className="s2-search"><Search size={14} aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari merek, model, daya" aria-label="Cari komponen" /></label>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <select className="s2-select" style={{ flex: 1, minWidth: 0 }} aria-label="Merek" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">Semua merek</option>{brands.map((b) => <option key={b}>{b}</option>)}</select>
          {kind !== "battery" && (
            <button
              type="button"
              className={`s2-btn${onlyPdf ? " is-primary" : ""}`}
              aria-pressed={onlyPdf}
              onClick={() => setOnlyPdf((v) => !v)}
              style={{ whiteSpace: "nowrap", padding: "6px 9px", fontSize: 11.5 }}
              title="Tampilkan hanya komponen dengan datasheet PDF"
            >
              <FileText size={13} aria-hidden="true" /> PDF ({pdfCount})
            </button>
          )}
        </div>
        <div className="s2-list">
          {rows.map((i) => {
            const hasPdf = !!pdfOf(i);
            return (
              <button type="button" key={i.x.id} className={item === i && !adding ? "is-on" : ""} aria-pressed={item === i && !adding} onClick={() => pick(i.x.id)}>
                <span><b>{i.x.model}</b><i>{rating(i)}</i></span>
                <small style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span>{i.x.manufacturer}</span>
                  {hasPdf && (
                    <span style={{ fontSize: 9.5, fontWeight: 700, color: "#b8f36b", background: "rgba(184, 243, 107, 0.12)", border: "1px solid rgba(184, 243, 107, 0.35)", borderRadius: 4, padding: "0px 5px", lineHeight: "15px" }}>
                      PDF
                    </span>
                  )}
                </small>
              </button>
            );
          })}
          {!rows.length && <p className="s2-note">{remote.state === "busy" ? "Mencari" : "Tidak ada yang cocok."}</p>}
        </div>
        {remote.next !== null && kind !== "battery" && <button type="button" className="s2-btn is-wide" disabled={remote.state === "busy"} onClick={() => void load(remote.next!)}>Muat lebih banyak</button>}
        {remote.state === "error" && kind !== "battery" && <p className="s2-note is-warn">Katalog di server tidak terjangkau. Yang tampil hanya daftar bawaan.</p>}
      </aside>
      <section className="s2-main" aria-label="Rincian komponen">
        {adding && kind !== "battery" ? <AddForm key={kind} kind={kind} onCancel={() => setAdding(false)} onDone={(id, text) => { setAdding(false); setQ(""); setBrand(""); setPicked(id); setNote({ text }); }} /> : !item ? <Empty title="Belum ada komponen yang dipilih" body="Pilih dari daftar, atau ubah kata cari." /> : (
          <>
            <Title sub={`${item.x.manufacturer}, ${rating(item)}`} end={<span className="s2-actions">
              {pdf && <a className="s2-btn" href={pdf} target="_blank" rel="noopener noreferrer" style={{ borderColor: "rgba(184, 243, 107, 0.45)", color: "#b8f36b" }}><FileText size={14} aria-hidden="true" />Buka PDF</a>}
              {canEdit && kind !== "battery" && <><button type="button" className="s2-btn" onClick={() => { setAdding(true); setNote(null); }}><Plus size={14} aria-hidden="true" />Tambah</button>
                <button type="button" className="s2-btn" title="Hanya untuk file .pan/.ond resmi dari pabrikan atau supplier terotorisasi (input privat)" onClick={() => file.current?.click()}><Upload size={14} aria-hidden="true" />Unggah PAN atau OND</button>
                <button type="button" className="s2-btn" onClick={() => setOwn({ start: kind })}><FileText size={14} aria-hidden="true" />Baca dari PDF</button></>}
              {item.kind === "module" && project && layout && item.x.widthMm && item.x.heightMm && (usedId === item.x.id ? <span className="s2-status">Dipakai di proyek ini</span> : <button type="button" className="s2-btn is-primary" onClick={() => void use(item.x)}>Pakai di {project.name}</button>)}
              {item.kind === "inverter" && project && (usedId === item.x.id ? <span className="s2-status">Dipakai di proyek ini</span> : <button type="button" className="s2-btn" onClick={() => go("string")}>Pilih inverter di String</button>)}
            </span>}>{item.x.model}</Title>
            {note && <p className={`s2-note ${note.bad ? "is-warn" : ""}`} role="status">{note.text}</p>}
            <div className="s2-specs">{specs(item).map(([title, list]) => <Section key={title} title={title}><div>{list.map(([k, x]) => <Row key={k} label={k} value={x} />)}</div></Section>)}</div>
            <Section title="Sumber angka">
              {pdf ? <p><a className="s2-link" href={pdf} target="_blank" rel="noopener noreferrer"><FileText size={14} aria-hidden="true" /> Buka datasheet</a></p> : <p className="is-warn">Belum ada datasheet yang dilampirkan. Cocokkan angka ini dengan dokumen pabrikan sebelum dipakai.</p>}
              {noted(item.x.sourceRef) && <p className="s2-note">Catatan saat angka dimasukkan: {noted(item.x.sourceRef)}.</p>}
              {canEdit && kind !== "battery" && <p className="s2-note">File .pan atau .ond hanya boleh diunggah bila berasal resmi dari pabrikan atau supplier (disimpan privat per perusahaan/proyek, tidak diredistribusi). Data katalog standar disajikan dalam format JSON terbuka.</p>}
              {gaps.length > 0 && <p className="s2-note is-warn">Belum bisa dipakai untuk hitungan string. Tidak ada: {gaps.join(", ")}.</p>}
            </Section>
          </>
        )}
        <input ref={file} type="file" accept=".pan,.ond" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
      </section>
    </div>
  );
}
