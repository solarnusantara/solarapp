// The test list of a microinverter plant. There is no DC string to measure: what is tested on site is each AC branch,
// and each unit is checked once through its monitoring. IEC 62446-1 asks for the AC circuits to be tested to IEC 60364-6.
import { useState } from "react";
import { Printer } from "lucide-react";
import { CheckMark } from "./ElectricalScreens";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { printDocument } from "./print";
import { branchResults, branchReportHtml, type BranchReading } from "./branchCheck";
import { MIN_INSULATION_MOHM } from "./stringTest";
import { REPORT_CSS, stateWord } from "./stringTestPrint";
import { Row, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const MARK = { todo: "need", ok: "ok", check: "warn", fail: "error" } as const;

export default function BranchTest({ data, person }: { data: StudioData; person: string }) {
  const { design, layout, session, project } = data, micro = design.micro!;
  const rows = branchResults(micro, layout), [pick, setPick] = useState(rows[0]?.no ?? 1), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const row = rows.find((r) => r.no === pick) ?? rows[0];
  const done = rows.filter((r) => r.state !== "todo").length;
  /** Only this branch is written, so somebody filling in another one is never overwritten. */
  const save = async (p: Partial<BranchReading>) => {
    if (!session?.doc) return setNote({ text: "Proyek belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await session.patch((doc: any) => ({ ...doc, branchTests: { ...doc.branchTests, [row.no]: { ...doc.branchTests?.[row.no], ...p, n: row.units, at: new Date().toISOString(), by: person } } }));
    setNote(ok ? { text: "Tersimpan" } : { text: "Tersimpan di perangkat ini. Dikirim sendiri begitu ada sinyal." });
  };
  const yes = (k: "pe" | "polarity" | "live", label: string) => (
    <label className="s2-field"><span>{label}</span>
      <select className="s2-select" value={row.r[k] === undefined ? "" : row.r[k] ? "ok" : "bad"} onChange={(x) => void save({ [k]: x.target.value ? x.target.value === "ok" : undefined })}>
        <option value="">Belum diuji</option><option value="ok">Lolos</option><option value="bad">Tidak lolos</option>
      </select></label>
  );
  const print = () => printDocument(`Uji cabang AC ${project?.name ?? ""}`, REPORT_CSS, branchReportHtml(rows, project));
  if (!row) return <Screen label="Uji cabang AC"><Title>Uji cabang AC</Title><p className="s2-note">Belum ada cabang. Gambar modul dan isi data mikroinverter.</p></Screen>;
  return (
    <Screen label="Uji cabang AC" side={<>
      <Section title="Hasil"><Row label="Sudah diuji" value={`${num(done)} dari ${num(rows.length)}`} /><Row label="Tidak lolos" value={num(rows.filter((r) => r.state === "fail").length)} tone={rows.some((r) => r.state === "fail") ? "error" : undefined} /></Section>
      <Section title="Cetak"><button type="button" className="s2-btn is-wide" disabled={!done} onClick={print}><Printer size={14} aria-hidden="true" />Laporan uji cabang AC</button></Section>
    </>}>
      <Title sub="Mikroinverter tidak punya string DC. Yang diuji tiap cabang AC, mengikuti IEC 62446-1 yang merujuk IEC 60364-6 untuk sisi AC, lalu tiap unit dicek di monitoring.">Uji cabang AC</Title>
      <Section title={`Cabang QB${row.no}, ${num(row.units)} unit`} end={<CheckMark v={MARK[row.state]} />}>
        <div className="s2-form-3">
          {yes("pe", "Kontinuitas pembumian")}{yes("polarity", "Polaritas dan urutan fasa")}{yes("live", "Uji nyala dan padam (anti-islanding)")}
          <NumberField key={`v${row.no}`} label="Tegangan terukur" unit="V" digits={1} min={0} max={500} value={row.r.vac ?? NaN} onCommit={(v) => void save({ vac: v })} onClear={() => void save({ vac: undefined })} />
          <NumberField key={`i${row.no}`} label={`Tahanan isolasi, minimal ${MIN_INSULATION_MOHM}`} unit="MΩ" digits={2} min={0} max={100000} value={row.r.ins ?? NaN} onCommit={(v) => void save({ ins: v })} onClear={() => void save({ ins: undefined })} />
          <NumberField key={`s${row.no}`} label="Unit tampil di monitoring" unit="unit" digits={0} min={0} max={row.units} value={row.r.seen ?? NaN} onCommit={(v) => void save({ seen: v })} onClear={() => void save({ seen: undefined })} />
        </div>
        {row.notes.map((t) => <p key={t} className={`s2-note ${row.state === "fail" ? "is-error" : "is-warn"}`}>{t}</p>)}
        <span className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? "Tersimpan otomatis"}</span>
      </Section>
      <Section title="Semua cabang">
        <Table label="Hasil semua cabang AC" rows={rows} rowKey={(r) => String(r.no)} empty="" cols={[
          { head: "Cabang", width: "20%", cell: (r) => <button type="button" className="s2-link" aria-current={r.no === row.no} onClick={() => setPick(r.no)}>QB{r.no}</button> },
          { head: "Unit", right: true, width: "15%", cell: (r) => num(r.units) }, { head: "Tegangan (V)", right: true, width: "20%", cell: (r) => num(r.r.vac, 1) },
          { head: "Isolasi (MΩ)", right: true, width: "20%", cell: (r) => num(r.r.ins, 2) }, { head: "Hasil", cell: (r) => stateWord(r.state) },
        ]} />
      </Section>
    </Screen>
  );
}
