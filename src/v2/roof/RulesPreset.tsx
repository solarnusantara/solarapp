// Ready-made sets of fire rules, each copied from a document that was read; the clauses stand under the choice.
import type { LayoutSession } from "../../collab/session";
import { PRESETS, presetRules } from "./fire";
import { rulesOf } from "./rules";

export default function RulesPreset({ session, layout }: { session: LayoutSession | null | undefined; layout: any }) {
  const r = rulesOf(layout);
  // A set stays named only while every one of its numbers is still in place.
  const p = PRESETS.find((x) => x.id === r.preset && Object.entries(x.values).every(([k, v]) => r[k as keyof typeof x.values] === v));
  return (
    <>
      <label className="s2-field">Aturan siap pakai
        <select className="s2-input" value={p?.id ?? ""} onChange={(e) => { const id = e.target.value; void session?.patch((d: any) => ({ ...d, settings: { ...d.settings, rules: { ...d.settings?.rules, ...presetRules(id, rulesOf(d)) } } })); }}>
          <option value="">Isi sendiri</option>
          {PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
      {p && <details className="s2-note"><summary>Pasal yang dipakai</summary><p>{p.title}, {p.edition}. <a href={p.url} target="_blank" rel="noreferrer">Buka sumber</a></p><ul>{p.clauses.map((c) => <li key={c}>{c}</li>)}</ul></details>}
    </>
  );
}
