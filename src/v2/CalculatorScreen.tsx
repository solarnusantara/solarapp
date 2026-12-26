import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Download } from "lucide-react";
import * as api from "../api";
import type { PowerCalculatorData, PowerCalculatorMonth, Project } from "../api";
import { whileSaving } from "../collab/busy";
import { billsOf, calculatorCsv, calculatorOf, emptyMonths, parseNumber, pastedValues } from "./calculator";
import { download } from "./download";
import { dateTime, num } from "./format";
import { NumberField } from "./LayoutFrame";
import { Cell, Empty, Row, Screen, Section, Title, Fold } from "./ui";
import type { ModuleId } from "./steps";
import { SIZING_DEFAULTS, sizeSystems, sizingInputs, topologyOf, type SizingInputs, type Topology } from "./sizing";
import type { StudioData } from "./useStudioData";
import LoadUpload from "./LoadUpload";

type Column = "kwhTotal" | "kwhLwbp";
const TOPOLOGY: Record<Topology, string> = { onGrid: "On-grid", hybrid: "Hybrid", offGrid: "Off-grid" };
/** Assumptions a person may change, by the kind of system they belong to. */
const ASSUMED: Array<[keyof SizingInputs, string, string, number, number, number]> = [
  ["psh", "Jam puncak matahari", "jam/hari", 2, 1, 8], ["prOnGridPct", "PR on-grid", "%", 0, 40, 95], ["prHybridPct", "PR hybrid", "%", 0, 40, 95], ["prOffGridPct", "PR off-grid", "%", 0, 40, 95],
  ["selfUsePct", "Dipakai sendiri", "%", 0, 10, 100], ["windowHours", "Jam surya efektif", "jam", 1, 1, 12], ["maxOfPlnPct", "Batas terhadap daya PLN", "%", 0, 10, 100], ["dcAc", "Rasio DC/AC", "", 2, 0.8, 2],
  ["moduleWp", "Daya modul", "Wp", 0, 100, 1000], ["backupHours", "Lama backup hybrid", "jam", 1, 0.5, 24], ["criticalPct", "Beban kritis", "%", 0, 1, 100], ["autonomyDays", "Otonomi off-grid", "hari", 1, 0.5, 7],
];
const localKey = (id: string) => `sonus-power-calc-v1:${id}`;
const local = (id: string): PowerCalculatorData | null => { try { return JSON.parse(localStorage.getItem(localKey(id)) || "null"); } catch { return null; } };

export default function CalculatorScreen({ data, onProject, go }: { data: StudioData; onProject: (p: Project) => void; go: (m: ModuleId) => void }) {
  const { project, layout, session } = data, id = project?.id ?? null;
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
  const inputs = useMemo(() => sizingInputs(layout), [layout]);
  const r = useMemo(() => (doc ? sizeSystems(doc, inputs) : null), [doc, inputs]);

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
  const topology = topologyOf(project?.connection_type), best = r.systems?.[topology] ?? null, bills = billsOf(doc), limited = !!best && best.kwp < best.wantedKwp - 1e-6;
  const assume = async (p: Partial<SizingInputs>) => {
    const ok = session?.doc ? await session.patch((x: any) => ({ ...x, settings: { ...x.settings, sizing: { ...x.settings?.sizing, ...p } } })) : false;
    setNote(ok ? { text: "Asumsi tersimpan" } : { text: "Asumsi belum tersimpan. Coba lagi.", bad: true });
  };
  const use = async () => {
    const kwp = Math.round(best!.kwp * 10) / 10, p = await api.updateProject(project!.id, { capacity: kwp }).catch(() => null);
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
  const [op, lwbp] = [same("opHoursPerDay"), same("lwbpHoursPerDay")];
  const hours = Number.isNaN(op) || Number.isNaN(lwbp) ? "beda tiap bulan" : !op && !lwbp ? "belum diisi" : `operasi ${num(op, op % 1 ? 1 : 0)} jam, LWBP ${num(lwbp, lwbp % 1 ? 1 : 0)} jam`;
  const changed = ASSUMED.filter(([k]) => inputs[k] !== SIZING_DEFAULTS[k]).length + (inputs.daytimePct ? 1 : 0);
  const side = (
    <>
      <Section title="Hasil">
        <Row label={`Rekomendasi ${TOPOLOGY[topology].toLowerCase()}`} value={best ? `${num(best.kwp, 1)} kWp` : "-"} />
        {limited && <Row label="Sebelum batas rekening minimum" value={`${num(best!.wantedKwp, 1)} kWp`} />}
        <Row label="Beban rata-rata" value={best ? `${num(r.loadKw, 1)} kW` : "-"} />
        <Row label="Pemakaian siang" value={best ? `${num(r.daytimePerDay, 1)} kWh/hari` : "-"} />
        <Row label="Rekening minimum" value={r.minimumKwh === null ? (r.missing.length ? "Belum dicek" : "Tidak berlaku") : `${num(r.minimumKwh)} kWh/bulan`} tone={r.missing.length ? "warn" : undefined} />
        <Row label="Daya sambung" value={doc.installedKva ? `${num(doc.installedKva, doc.installedKva % 1 ? 1 : 0)} kVA` : "Perlu data"} tone={doc.installedKva ? undefined : "warn"} />
        {r.missing.length > 0 && <p className="s2-note is-warn">Isi {r.missing.map((x) => (x === "kva" ? "daya sambung" : "golongan tarif")).join(" dan ")} supaya batas PLN ikut diperiksa.</p>}
        {doc.installedKva > 0 && doc.months.some((m) => m.kwhTotal > doc.installedKva * 744) && <p className="s2-note is-error" role="alert">Pemakaian sebulan melebihi yang bisa lewat di {num(doc.installedKva, doc.installedKva % 1 ? 1 : 0)} kVA selama 24 jam penuh. Periksa daya sambung atau kWh-nya.</p>}
        {topology === "onGrid" && r.cappedByPln && <p className="s2-note is-warn">Kapasitas ditahan di daya sambung PLN.</p>}
        {limited && <p className="s2-note is-warn">Kapasitas diturunkan supaya pemakaian dari PLN tetap di atas rekening minimum 40 jam nyala.</p>}
        <button type="button" className="s2-btn is-primary is-wide" disabled={!best?.kwp} onClick={() => void use()}>Pakai sebagai kapasitas proyek</button>
        <button type="button" className="s2-btn is-wide" onClick={() => go("layout")}>Lanjut ke layout</button>
        <p className="s2-note">Mengisi kapasitas di info proyek. Kapasitas desain tetap dihitung dari modul di layout.</p>
      </Section>
      <Fold title="Jam pakai, semua bulan" state={hours}>
        <div className="s2-form-2">
          <NumberField label="Operasi" unit="jam" digits={1} min={0} max={24} value={same("opHoursPerDay")} onCommit={(v) => everyMonth({ opHoursPerDay: v })} />
          <NumberField label="LWBP" unit="jam" digits={1} min={0} max={24} value={same("lwbpHoursPerDay")} onCommit={(v) => everyMonth({ lwbpHoursPerDay: v })} />
        </div>
      </Fold>
      <Fold title="Asumsi" state={changed ? `${changed} diubah` : "bawaan"}>
        <div className="s2-form-2">
          {ASSUMED.map(([k, label, unit, digits, min, max]) => <NumberField key={k} label={label} unit={unit} digits={digits} min={min} max={max} value={inputs[k]} onCommit={(v) => void assume({ [k]: v })} onClear={() => void assume({ [k]: SIZING_DEFAULTS[k] })} />)}
          <NumberField label="Beban siang tanpa LWBP" unit="%" digits={0} min={5} max={100} value={inputs.daytimePct || NaN} onCommit={(v) => void assume({ daytimePct: v })} onClear={() => void assume({ daytimePct: 0 })} />
        </div>
        <p className="s2-note">Kosongkan satu isian untuk kembali ke nilai bawaan.</p>
      </Fold>
      <button type="button" className="s2-btn is-wide" onClick={() => download(`Kalkulator daya ${project!.name}.csv`, calculatorCsv(doc, r))}><Download size={14} aria-hidden="true" />Unduh CSV</button>
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? (doc.updatedAt ? `Tersimpan ${dateTime(doc.updatedAt)}` : "Isian tersimpan otomatis di proyek.")}</p>
    </>
  );
  return (
    <Screen label="Kalkulator daya" side={side}>
      <Title sub="Perkiraan kapasitas dari tagihan listrik 12 bulan.">Kalkulator daya</Title>
      <Section title="Pelanggan">
        <div className="s2-form-3">{field("tariffGroup", "Golongan tarif")}
          <NumberField label="Daya sambung" unit="kVA" digits={1} min={0} value={doc.installedKva || NaN} onCommit={(v) => change({ ...doc, installedKva: v })} onClear={() => change({ ...doc, installedKva: 0 })} />
        </div>
        <Fold title="Data pelanggan" state={`${[doc.customerName, doc.address, doc.plnId].filter(Boolean).length} dari 3 diisi, tahun ${doc.dataYear}`}>
        <div className="s2-form-3">{field("customerName", "Nama")}{field("address", "Alamat")}{field("plnId", "ID pelanggan PLN")}
          <label className="s2-field">Tahun data<input key={doc.dataYear} defaultValue={doc.dataYear} inputMode="numeric" onBlur={(e) => { const v = Number(e.target.value); if (v >= 2000 && v <= 2100 && v !== doc.dataYear) change({ ...doc, dataYear: v }); else e.target.value = String(doc.dataYear); }} /></label>
        </div>
        </Fold>
      </Section>
      <Section title="Pemakaian per bulan" end={<span className="s2-actions">
        <button type="button" className="s2-link" aria-expanded={paste === "kwhTotal"} onClick={() => setPaste(paste === "kwhTotal" ? null : "kwhTotal")}>Tempel kWh total</button>
        <button type="button" className="s2-link" aria-expanded={paste === "kwhLwbp"} onClick={() => setPaste(paste === "kwhLwbp" ? null : "kwhLwbp")}>Tempel LWBP</button>
        <button type="button" className="s2-link" disabled={!bills.filled} onClick={() => { if (window.confirm("Kosongkan pemakaian 12 bulan?")) change({ ...doc, months: emptyMonths() }); }}>Kosongkan</button>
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
            <thead><tr><th>Bulan</th>{["kWh total", "kWh LWBP", "Jam operasi", "Hari kerja", "Jam LWBP", "Beban, kW", "kWh siang per hari"].map((h) => <th key={h} className="r">{h}</th>)}</tr></thead>
            <tbody>{doc.months.map((m, i) => (
              <tr key={m.month}><td>{m.label}</td><td className="r">{cell(i, "kwhTotal", "kWh total")}</td><td className="r">{cell(i, "kwhLwbp", "kWh LWBP")}</td><td className="r">{cell(i, "opHoursPerDay", "Jam operasi", 24)}</td><td className="r">{cell(i, "workDays", "Hari kerja", 31)}</td><td className="r">{cell(i, "lwbpHoursPerDay", "Jam LWBP", 24)}</td><td className="r">{num(r.months[i]?.loadKw, 1)}</td><td className="r">{num(r.months[i]?.daytime, 1)}</td></tr>
            ))}</tbody>
            {bills.filled > 0 && <tfoot><tr><td>Total</td><td className="r">{num(bills.kwhTotal)}</td><td className="r">{num(bills.kwhLwbp)}</td><td /><td /><td /><td className="r">{num(best ? r.loadKw : null, 1)}</td><td className="r">{num(best ? r.daytimePerDay : null, 1)}</td></tr></tfoot>}
          </table>
        </div>
        <p className="s2-note">Kapasitas on-grid = kWh siang x porsi dipakai sendiri / (jam puncak matahari x PR), paling besar sebatas daya sambung PLN. Tanpa LWBP, kWh siang diperkirakan dari jam operasi: 80 % untuk satu shift, 50 % dua shift, 40 % untuk 24 jam.</p>
      </Section>
      {r.systems && <Section title="Tiga pilihan sistem">
        <div className="s2-table-wrap"><table className="s2-table" aria-label="Ukuran on-grid, hybrid dan off-grid">
          <thead><tr><th>Sistem</th>{["PV, kWp", "Modul", "Inverter, kW", "Baterai, kWh", "Produksi, kWh/bulan"].map((h) => <th key={h} className="r">{h}</th>)}</tr></thead>
          <tbody>{(["onGrid", "hybrid", "offGrid"] as const).map((k) => { const x = r.systems![k]; return <tr key={k}><td>{k === topology ? <b>{TOPOLOGY[k]}, proyek ini</b> : TOPOLOGY[k]}</td><td className="r">{num(x.kwp, 1)}</td><td className="r">{num(x.modules)}</td><td className="r">{num(x.inverterKw, 1)}</td><td className="r">{num(x.batteryKwh, 1)}</td><td className="r">{num(x.kwhPerMonth)}</td></tr>; })}</tbody>
        </table></div>
      </Section>}
      <LoadUpload data={data} go={go} />
    </Screen>
  );
}
