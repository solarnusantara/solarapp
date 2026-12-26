// Per MPPT with more than one string: straight into the inverter, or joined first.
import { useState } from "react";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import type { InverterRow } from "./electrical";
import { JOIN_KINDS, joinList } from "./joins";
import { Section } from "./ui";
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
  return (
    <Section title={`Gabung string, ${row.label}`} end={<span className="s2-unit">{num(inputs)} input per MPPT</span>}>
      {many.map((m) => {
        const j = joins.find((x) => x.inverter === row.index && x.mppt === m.mppt);
        return <div key={m.mppt}>
          <label className="s2-field"><span>MPPT {m.mppt}, {num(m.strings)} string</span><select className="s2-select" value={s.joins?.[`${row.index}/${m.mppt}`] ?? ""} onChange={(e) => save(m.mppt, e.target.value)}>
            <option value="">Langsung ke inverter</option>{Object.entries(JOIN_KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {j && <p className={`s2-note ${j.out ? "" : "is-warn"}`}>{j.tag}: arus gabungan Isc {num(j.iscA, 1)} A, kabel keluaran {j.out ? `paling kecil ${j.out.label}` : "melebihi satu kabel string"}. Cocokkan dengan arus maksimum per MPPT di datasheet inverter.</p>}
          {j && <NumberField label={`Panjang kabel ${j.tag} ke inverter`} unit="m" digits={1} min={0.5} max={300} value={j.outM ?? NaN} onCommit={(v) => length(m.mppt, v)} onClear={() => length(m.mppt, undefined)} />}
        </div>;
      })}
      <p className="s2-note">Dipasang di dekat inverter, jadi panjang tiap string tetap. Muncul di SLD, label dan BoQ.</p>
      {error && <p className="s2-note is-error" role="alert">{error}</p>}
    </Section>
  );
}
