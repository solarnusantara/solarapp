// Per MPPT with more than one string: straight into the inverter, or joined first.
import { useState } from "react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import type { InverterRow } from "./electrical";
import { JOIN_KINDS, joinList } from "./joins";
import { Fold, Table } from "./ui";
import type { StudioData } from "./useStudioData";

export default function JoinPanel({ data, row, rows }: { data: StudioData; row: InverterRow; rows: InverterRow[] }) {
  const s = data.design.solution!, many = row.mppt.filter((m) => m.strings > 1), [error, setError] = useState<string | null>(null);
  const joins = joinList(data.design, rows), inputs = Math.max(1, Math.round(row.inverter.totalDcInputs / Math.max(1, row.inverter.mpptCount)));
  if (!many.length) return null;
  const save = (mppt: number, kind: string) => {
    const { [`${row.index}/${mppt}`]: _old, ...others } = s.joins ?? {};
    void data.saveElectrical({ stringJoins: kind ? { ...others, [`${row.index}/${mppt}`]: kind as "y" | "box" } : others }).then(setError);
  };
  const length = (mppt: number, v: number | undefined) => {
    const { [`${row.index}/${mppt}`]: _old, ...others } = s.joinOutM ?? {};
    void data.saveElectrical({ joinOutM: v === undefined ? others : { ...others, [`${row.index}/${mppt}`]: v } }).then(setError);
  };
  const kinds = new Set(joins.map((j) => j.kind)), word = kinds.size > 1 ? "gabungan" : kinds.has("y") ? "konektor Y" : "kombiner";
  const here = many.flatMap((m) => joins.find((x) => x.inverter === row.index && x.mppt === m.mppt) ?? []);
  return (
    <Fold title="Gabung string" alert={here.some((j) => !j.out)} state={joins.length ? `${num(joins.length)} ${word}` : "Semua langsung ke inverter"}>
      <Table label={`Gabung string ${row.label}`} rows={many} rowKey={(m) => String(m.mppt)} empty="Tidak ada MPPT dengan lebih dari satu string."
        cols={[
          { head: "MPPT", cell: (m) => m.mppt },
          { head: "String", right: true, cell: (m) => num(m.strings) },
          { head: "Sambungan", cell: (m) => <select className="s2-select" aria-label={`Sambungan MPPT ${m.mppt}`} value={s.joins?.[`${row.index}/${m.mppt}`] ?? ""} onChange={(e) => save(m.mppt, e.target.value)}>
            <option value="">Langsung</option>{Object.entries(JOIN_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select> },
        ]} />
      {here.map((j) => <div key={j.tag}>
        <p className={`s2-note ${j.out ? "" : "is-warn"}`}>{j.tag}, MPPT {j.mppt}: arus gabungan Isc {num(j.iscA, 1)} A, kabel keluaran {j.out ? `paling kecil ${j.out.label}` : "melebihi satu kabel string"}.</p>
        <NumberField label={`Panjang kabel ${j.tag} ke inverter`} unit="m" digits={1} min={0.5} max={300} value={j.outM ?? NaN} onCommit={(v) => length(j.mppt, v)} onClear={() => length(j.mppt, undefined)} />
      </div>)}
      <p className="s2-note">{row.label}, {num(inputs)} input per MPPT. Penggabung dipasang dekat inverter, jadi panjang tiap string tetap. {here.length ? "Cocokkan arus gabungan dengan arus maksimum per MPPT di datasheet inverter." : ""}</p>
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </Fold>
  );
}
