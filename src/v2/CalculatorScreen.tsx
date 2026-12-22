import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Download } from "lucide-react";
import * as api from "../api";
import type { PowerCalculatorData, PowerCalculatorMonth, Project } from "../api";
import { whileSaving } from "../collab/busy";
import { calculatorCsv, calculatorOf, emptyMonths, parseNumber, pastedValues, sizeFromBills } from "./calculator";
import { download } from "./download";
import { dateTime, num } from "./format";
import { NumberField } from "./LayoutFrame";
import { Card, Cell, Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

type Column = "kwhTotal" | "kwhLwbp";
const localKey = (id: string) => `sonus-power-calc-v1:${id}`;
const local = (id: string): PowerCalculatorData | null => { try { return JSON.parse(localStorage.getItem(localKey(id)) || "null"); } catch { return null; } };

export default function CalculatorScreen({ data, onProject }: { data: StudioData; onProject: (p: Project) => void }) {
  const { project } = data, id = project?.id ?? null;
  const [doc, setDoc] = useState<PowerCalculatorData | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [paste, setPaste] = useState<Column | null>(null);
  const [text, setText] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!id) return;
    let live = true;
    setDoc(null); setNote(null); setPaste(null);
    api.fetchProjectCalculator(id).then((saved) => { if (live) setDoc(calculatorOf(saved ?? local(id), project)); });
    return () => { live = false; };
  // The project's own fields only fill gaps when the page opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const r = useMemo(() => (doc ? sizeFromBills(doc) : null), [doc]);

  if (!id || !doc || !r) return <Screen label="Kalkulator daya"><Title>Kalkulator daya</Title><Empty title="Memuat data tagihan" body="Mengambil isian terakhir proyek ini." /></Screen>;

  const change = (next: PowerCalculatorData) => {
    setDoc(next);
    try { localStorage.setItem(localKey(id), JSON.stringify(next)); } catch { /* the server copy is the one that counts */ }
    queue.current = queue.current.then(async () => {
      const saved = await whileSaving(async () => !!(await api.saveProjectCalculator(id, next)));
      setNote(saved ? { text: `Tersimpan ${dateTime(new Date().toISOString())}` } : { text: "Belum tersimpan di server. Isian ada di browser ini; ubah satu angka untuk mencoba lagi.", bad: true });
    });
  };
  const month = (i: number, p: Partial<PowerCalculatorMonth>) => change({ ...doc, months: doc.months.map((m, k) => (k === i ? { ...m, ...p } : m)) });
  const everyMonth = (p: Partial<PowerCalculatorMonth>) => change({ ...doc, months: doc.months.map((m) => ({ ...m, ...p })) });
  const same = (k: "opHoursPerDay" | "lwbpHoursPerDay") => (doc.months.every((m) => m[k] === doc.months[0][k]) ? doc.months[0][k] : NaN);
  const values = pastedValues(text);
  const applyPaste = () => {
    change({ ...doc, months: doc.months.map((m, i) => (i < values.length ? { ...m, [paste!]: values[i] } : m)) });
    setPaste(null); setText("");
  };
  const use = async () => {
    const kwp = Math.round(r.kwp! * 10) / 10, p = await api.updateProject(project!.id, { capacity: kwp }).catch(() => null);
    if (p) onProject(p);
    setNote(p ? { text: `Kapasitas di info proyek sekarang ${num(kwp, 1)} kWp.` } : { text: "Kapasitas belum tersimpan. Coba lagi.", bad: true });
  };
  const cell = (i: number, k: Column | "opHoursPerDay" | "workDays" | "lwbpHoursPerDay", label: string, max?: number) => {
    const v = doc.months[i][k];
    return <Cell money label={`${label} ${doc.months[i].label}`} value={v ? num(v, v % 1 ? 1 : 0) : ""} onCommit={(t) => month(i, { [k]: Math.min(max ?? Infinity, Math.max(0, parseNumber(t))) })} />;
  };
  const field = (k: "customerName" | "address" | "plnId" | "tariffGroup", label: string) => (
    <label className="s2-field">{label}<input key={k + doc[k]} defaultValue={doc[k]} onBlur={(e) => { const v = e.target.value.trim(); if (v !== doc[k]) change({ ...doc, [k]: v }); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} /></label>
  );
  const side = (
    <>
      <Section title="Hasil">
        <Row label="Dari kWh total" value={r.fromTotal === null ? "-" : `${num(r.fromTotal, 1)} kWp`} />
        <Row label="Dari LWBP" value={r.fromLwbp === null ? "-" : `${num(r.fromLwbp, 1)} kWp`} />
        <Row label="Daya sambung" value={doc.installedKva ? `${num(doc.installedKva)} kVA` : "Perlu data"} tone={doc.installedKva ? undefined : "warn"} />
        {r.overSupply && <p className="s2-note is-warn">Hasil lebih besar dari daya sambung PLN.</p>}
        <button type="button" className="s2-btn is-primary is-wide" disabled={!r.kwp} onClick={() => void use()}>Pakai sebagai kapasitas proyek</button>
        <p className="s2-note">Mengisi kapasitas di info proyek. Kapasitas desain tetap dihitung dari modul di layout.</p>
      </Section>
      <Section title="Jam pakai, semua bulan">
        <div className="s2-form-2">
          <NumberField label="Operasi" unit="jam" digits={1} min={0} max={24} value={same("opHoursPerDay")} onCommit={(v) => everyMonth({ opHoursPerDay: v })} />
          <NumberField label="LWBP" unit="jam" digits={1} min={0} max={24} value={same("lwbpHoursPerDay")} onCommit={(v) => everyMonth({ lwbpHoursPerDay: v })} />
        </div>
      </Section>
      <button type="button" className="s2-btn is-wide" onClick={() => download(`Kalkulator daya ${project!.name}.csv`, calculatorCsv(doc))}><Download size={14} aria-hidden="true" />Unduh CSV</button>
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? (doc.updatedAt ? `Tersimpan ${dateTime(doc.updatedAt)}` : "Isian tersimpan otomatis di proyek.")}</p>
    </>
  );
  return (
    <Screen label="Kalkulator daya" side={side}>
      <Title sub="Perkiraan kapasitas dari tagihan listrik 12 bulan.">Kalkulator daya</Title>
      <div className="s2-cards">
        <Card label="Perkiraan kapasitas" value={r.kwp === null ? "-" : num(r.kwp, 1)} unit="kWp" note={r.basis ? `Rata-rata dari ${r.basis}` : "Isi pemakaian bulanan"} />
        <Card label="Pemakaian" value={r.filled ? num(r.kwhTotal) : "-"} unit="kWh" note={`${r.filled} dari 12 bulan terisi`} />
        <Card label="LWBP" value={r.kwhLwbp ? num(r.kwhLwbp) : "-"} unit="kWh" note="Luar waktu beban puncak" />
      </div>
      <Section title="Pelanggan">
        <div className="s2-form-3">{field("customerName", "Nama")}{field("address", "Alamat")}{field("plnId", "ID pelanggan PLN")}{field("tariffGroup", "Golongan tarif")}
          <NumberField label="Daya sambung" unit="kVA" digits={1} min={0} value={doc.installedKva || NaN} onCommit={(v) => change({ ...doc, installedKva: v })} onClear={() => change({ ...doc, installedKva: 0 })} />
          <label className="s2-field">Tahun data<input key={doc.dataYear} defaultValue={doc.dataYear} inputMode="numeric" onBlur={(e) => { const v = Number(e.target.value); if (v >= 2000 && v <= 2100 && v !== doc.dataYear) change({ ...doc, dataYear: v }); else e.target.value = String(doc.dataYear); }} /></label>
        </div>
      </Section>
      <Section title="Pemakaian per bulan" end={<span className="s2-actions">
        <button type="button" className="s2-link" aria-expanded={paste === "kwhTotal"} onClick={() => setPaste(paste === "kwhTotal" ? null : "kwhTotal")}>Tempel kWh total</button>
        <button type="button" className="s2-link" aria-expanded={paste === "kwhLwbp"} onClick={() => setPaste(paste === "kwhLwbp" ? null : "kwhLwbp")}>Tempel LWBP</button>
        <button type="button" className="s2-link" disabled={!r.filled} onClick={() => { if (window.confirm("Kosongkan pemakaian 12 bulan?")) change({ ...doc, months: emptyMonths() }); }}>Kosongkan</button>
      </span>}>
        {paste && (
          <div className="s2-confirm s2-swap-in">
            <label className="s2-field">Salin 12 angka {paste === "kwhTotal" ? "kWh total" : "LWBP"} dari Excel, Januari sampai Desember
              <textarea rows={3} autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label>
            <p>{values.length ? `Terbaca ${values.length} angka: ${values.slice(0, 3).map((v) => num(v, v % 1 ? 1 : 0)).join("; ")}${values.length > 3 ? "; ..." : ""}` : "Belum ada angka."}</p>
            <button type="button" className="s2-btn" disabled={!values.length} onClick={applyPaste}><ClipboardPaste size={14} aria-hidden="true" />Masukkan ke tabel</button>
          </div>
        )}
        <div className="s2-table-wrap">
          <table className="s2-table s2-boq" aria-label="Pemakaian listrik per bulan">
            <thead><tr><th>Bulan</th>{["kWh total", "kWh LWBP", "Jam operasi", "Hari kerja", "Jam LWBP", "kWp, total", "kWp, LWBP"].map((h) => <th key={h} className="r">{h}</th>)}</tr></thead>
            <tbody>{r.rows.map((m, i) => (
              <tr key={m.month}><td>{m.label}</td><td className="r">{cell(i, "kwhTotal", "kWh total")}</td><td className="r">{cell(i, "kwhLwbp", "kWh LWBP")}</td><td className="r">{cell(i, "opHoursPerDay", "Jam operasi", 24)}</td><td className="r">{cell(i, "workDays", "Hari kerja", 31)}</td><td className="r">{cell(i, "lwbpHoursPerDay", "Jam LWBP", 24)}</td><td className="r">{num(m.fromTotal, 1)}</td><td className="r">{num(m.fromLwbp, 1)}</td></tr>
            ))}</tbody>
            {r.filled > 0 && <tfoot><tr><td>Total</td><td className="r">{num(r.kwhTotal)}</td><td className="r">{num(r.kwhLwbp)}</td><td /><td /><td /><td className="r">{num(r.fromTotal, 1)}</td><td className="r">{num(r.fromLwbp, 1)}</td></tr></tfoot>}
          </table>
        </div>
        <p className="s2-note">kWp = kWh dibagi jam pakai sebulan. Baris terakhir berisi rata-rata kWp. Ini perkiraan awal, belum memperhitungkan jam matahari di lokasi.</p>
      </Section>
    </Screen>
  );
}
