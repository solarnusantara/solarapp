import { useState } from "react";
import type { Energy } from "./energy";
import { MONTHS, isNum, num } from "./format";
import { NumberField, readNumber } from "./LayoutFrame";
import { Cell, Section, Table } from "./ui";
import type { StudioData } from "./useStudioData";

const MAX_KWH = 1e9;
/** Metered production per month, next to the simulated month. Kept as kWh under "2026-03". */
export const actualOf = (layout: any): Record<string, number> => (layout?.actualKwh && typeof layout.actualKwh === "object" ? layout.actualKwh : {});

export interface MonthRow { month: number; sim: number | null; real: number | null; dev: number | null }
export function compareMonths(sim: Array<number | null>, actual: Record<string, number>, year: number): { rows: MonthRow[]; sim: number; real: number; dev: number | null; months: number } {
  const rows = MONTHS.map((_, i): MonthRow => {
    const s = isNum(sim[i]) ? sim[i] : null, v = actual[`${year}-${String(i + 1).padStart(2, "0")}`], real = isNum(v) ? v : null;
    return { month: i, sim: s, real, dev: real !== null && s ? ((s - real) / real) * 100 : null };
  });
  // Only months that have both, or a half-filled year would look like a bad simulation.
  const both = rows.filter((r) => r.real !== null && r.real > 0 && r.sim !== null), a = both.reduce((n, r) => n + r.sim!, 0), b = both.reduce((n, r) => n + r.real!, 0);
  return { rows: rows.map((r) => (r.real === 0 ? { ...r, dev: null } : r)), sim: a, real: b, dev: b > 0 ? ((a - b) / b) * 100 : null, months: both.length };
}
const pct = (v: number | null) => (v === null ? "-" : `${v > 0 ? "+" : ""}${num(v, 1)}%`);

export default function ActualProduction({ data, energy }: { data: StudioData; energy: Energy }) {
  const all = actualOf(data.layout), years = Object.keys(all).map((k) => Number(k.slice(0, 4))).filter(Number.isFinite);
  const [year, setYear] = useState(() => (years.length ? Math.max(...years) : new Date().getFullYear())), [open, setOpen] = useState(years.length > 0), [note, setNote] = useState<string | null>(null);
  const c = compareMonths(energy.monthlyKwh, all, year);
  const save = async (month: number, text: string) => {
    const k = `${year}-${String(month + 1).padStart(2, "0")}`, v = text.trim() ? readNumber(text, 0, false, MAX_KWH) : null;
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > MAX_KWH)) return setNote("Isi angka kWh, misalnya 142.500.");
    const ok = data.session?.doc ? await data.session.patch((doc) => { const { [k]: _old, ...others } = doc.actualKwh ?? {}; return { ...doc, actualKwh: v === null ? others : { ...others, [k]: v } }; }) : false;
    setNote(ok ? "Tersimpan" : data.session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  return (
    <Section title="Simulasi dan kenyataan" end={<button type="button" className="s2-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "Tutup" : "Isi produksi nyata"}</button>}>
      {!open ? <p className="s2-note">Isi produksi dari meter atau FusionSolar untuk melihat selisihnya per bulan.</p> : <>
        <div className="s2-form-3"><NumberField label="Tahun" min={2010} max={2100} value={year} onCommit={setYear} /></div>
        <Table label="Simulasi dan produksi nyata per bulan" rows={c.rows} rowKey={(r) => MONTHS[r.month]} empty="" cols={[
          { head: "Bulan", width: "18%", cell: (r) => MONTHS[r.month] }, { head: "Simulasi (kWh)", right: true, width: "26%", cell: (r) => num(r.sim, 0) },
          { head: "Nyata (kWh)", right: true, width: "30%", cell: (r) => <Cell money label={`Produksi nyata ${MONTHS[r.month]} ${year}, kWh`} value={r.real === null ? "" : num(r.real, 0)} onCommit={(t) => void save(r.month, t)} /> },
          { head: "Simulasi terhadap nyata", right: true, cell: (r) => pct(r.dev) },
        ]} foot={[`${c.months} bulan`, c.months ? num(c.sim, 0) : "-", c.months ? num(c.real, 0) : "-", pct(c.dev)]} />
        <p className="s2-note" role="status">{note ?? "Simulasi memakai cuaca tahun acuan, jadi satu bulan bisa berbeda karena cuacanya. Total beberapa bulan lebih bisa dipercaya."}</p>
      </>}
    </Section>
  );
}
