import type { LossOverrides } from "../reports/reportYield";
import { NumberField } from "./LayoutFrame";
import { isNum } from "./format";

const FIELDS = [
  { key: "lowLight", label: "Cahaya rendah", max: 5 },
  { key: "moduleQuality", label: "Kualitas modul", max: 8 },
  { key: "transformer", label: "Trafo", max: 5 },
  { key: "iam", label: "Pantulan kaca (IAM)", max: 8 },
  { key: "temperature", label: "Suhu modul", max: 18 },
] as const;

/** Losses taken from a test, contract or datasheet. An empty field means the simulation decides. */
export default function OverrideForm({ value, onSave }: { value: LossOverrides; onSave: (o: LossOverrides) => void }) {
  const without = (key: string) => Object.fromEntries(Object.entries(value).filter(([k]) => k !== key));
  return (
    <>
      <div className="s2-form-3">{FIELDS.map((f) => <NumberField key={f.key} label={f.label} unit="%" digits={2} min={0} max={f.max} value={value[f.key]?.value ?? NaN}
        onCommit={(v) => onSave({ ...value, [f.key]: { ...value[f.key], value: v } })} onClear={() => onSave(without(f.key))} />)}</div>
      {FIELDS.filter((f) => isNum(value[f.key]?.value)).map((f) => {
        const was = value[f.key]!.evidence ?? "";
        return (
          <label key={f.key} className="s2-field"><span>Sumber angka {f.label.toLowerCase()}</span>
            <input key={was} className="s2-input" maxLength={200} defaultValue={was} placeholder="Hasil uji, kontrak, atau datasheet" onBlur={(e) => { const v = e.target.value.trim(); if (v !== was) onSave({ ...value, [f.key]: { ...value[f.key]!, evidence: v } }); }} /></label>
        );
      })}
    </>
  );
}
