// On the structure screen: the maker's span table, the round trip with a racking maker, and the engineer's members.
import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { download } from "../download";
import { NumberField } from "../LayoutFrame";
import { num } from "../format";
import { TextField } from "../SurveyScreen";
import { Section } from "../ui";
import type { StudioData } from "../useStudioData";
import { FOOTING, MEMBERS, engineerOf, membersOf } from "./members";
import { applySpanTable, parseSpanCsv, spanTableOf } from "./span";
import { readVendorBom, vendorBomOf, vendorGeometry } from "./vendor";

const Pick = ({ label, accept, onFile }: { label: string; accept: string; onFile: (text: string, name: string) => void }) => (
  <label className="s2-btn is-wide"><Upload size={14} aria-hidden="true" />{label}
    <input type="file" accept={accept} className="s2-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((t) => onFile(t, f.name)); }} />
  </label>
);

export default function StructureExtras({ data }: { data: StudioData }) {
  const layout = data.layout as any, session = data.session;
  const [note, setNote] = useState<{ part: string; text: string; bad?: boolean } | null>(null);
  const table = spanTableOf(layout), bom = vendorBomOf(layout), m = membersOf(layout) ?? {}, who = engineerOf(layout);
  const put = (key: string, patch: object) => void session?.patch((d) => ({ ...d, settings: { ...d.settings, [key]: { ...d.settings?.[key], ...patch } } }));
  const say = (part: string) => note?.part === part && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>;
  const use = (t: NonNullable<typeof table>) => void session?.patch((d) => { const got = applySpanTable(d, t); setNote({ part: "span", text: got.note }); return got.doc; });
  const geometry = () => vendorGeometry(data.design, layout);
  return (
    <>
      <Section title="Tabel bentang vendor">
        {table && <p className="s2-note">{table.name}, {num(table.rows.length)} baris. <button type="button" className="s2-link" onClick={() => use(table)}>Pakai lagi untuk angin sekarang</button></p>}
        <Pick label="Impor tabel CSV" accept=".csv,text/csv" onFile={(text, name) => { const got = parseSpanCsv(text, name.replace(/\.csv$/i, "")); if ("error" in got) setNote({ part: "span", text: got.error, bad: true }); else use(got.table); }} />
        {say("span")}
        <p className="s2-note">Kolom: angin_ms, zona (sudut, tepi, tengah), bentang_m. Minta ke vendor rel.</p>
      </Section>
      <Section title="Vendor rel">
        <button type="button" className="s2-btn is-wide" disabled={!data.design.modules} onClick={() => download(`Geometri ${data.project?.name ?? "proyek"}.json`, JSON.stringify(geometry(), null, 1), "application/json")}><Download size={14} aria-hidden="true" />Unduh geometri (JSON)</button>
        <Pick label="Unggah BOM vendor" accept=".json,application/json" onFile={(text, name) => { const g = geometry(), got = readVendorBom(text, name, g); if ("error" in got) { setNote({ part: "bom", text: got.error, bad: true }); return; } put("vendorBom", got.bom); setNote({ part: "bom", text: `${num(got.bom.rows.length)} baris dari ${got.bom.vendor} masuk BoQ.` }); }} />
        {bom && <p className={`s2-note ${geometry().geometryId === bom.geometryId ? "" : "is-warn"}`}>{geometry().geometryId === bom.geometryId ? `BOM ${bom.vendor} cocok dengan layout.` : `Layout berubah sejak BOM ${bom.vendor}. Unduh geometri lagi dan minta BOM baru.`} <button type="button" className="s2-link" onClick={() => void session?.patch((d) => { const { vendorBom: _gone, ...settings } = d.settings ?? {}; return { ...d, settings }; })}>Lepas BOM</button></p>}
        {say("bom")}
        <p className="s2-note">BOM berisi geometryId dan moduleCount dari berkas geometri, lalu rows: code, description, unit, quantity.</p>
      </Section>
      <details className="s2-group" open={!!membersOf(layout)}>
        <summary>Profil dan fondasi dari ahli struktur<i>{membersOf(layout) ? "diisi" : ""}</i></summary>
        {(Object.entries(MEMBERS) as Array<[keyof typeof MEMBERS, string]>).map(([k, label]) => <TextField key={k} label={label} value={m[k] ?? ""} onCommit={(v) => put("members", { [k]: v })} />)}
        <div className="s2-form-2">{(Object.entries(FOOTING) as Array<[keyof typeof FOOTING, string]>).map(([k, label]) => <NumberField key={k} label={label} unit="mm" min={50} max={10000} value={m[k] ?? NaN} onCommit={(v) => put("members", { [k]: v })} onClear={() => put("members", { [k]: undefined })} />)}</div>
        <TextField label="Sumber atau nomor dokumen" value={m.source ?? ""} onCommit={(v) => put("members", { source: v })} />
        <TextField label="Nama ahli struktur" value={who.name} onCommit={(v) => put("roofZones", { engineer: v })} />
        <TextField label="Nomor registrasi" value={who.no} onCommit={(v) => put("roofZones", { engineerNo: v })} />
        <p className="s2-note">Muncul di Gambar, lembar PV-010.</p>
      </details>
    </>
  );
}
