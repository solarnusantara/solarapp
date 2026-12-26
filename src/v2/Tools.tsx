// Quick calculators that need no project. The formulas are in toolsCalc.ts; every calculator has the same screen.
import { useMemo, useState } from "react";
import { CheckMark } from "./ElectricalScreens";
import { NumberField } from "./LayoutFrame";
import { TOOLS, fromProject, toInverter, type Values } from "./toolsCalc";
import { Card, Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

export default function Tools({ data }: { data: StudioData }) {
  const [id, setId] = useState(TOOLS[0].id);
  const [all, setAll] = useState<Record<string, Values>>(() => Object.fromEntries(TOOLS.map((t) => [t.id, t.start])));
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const project = useMemo(() => fromProject(data.design), [data.design]);
  const tool = TOOLS.find((t) => t.id === id)!, v = all[id], r = tool.run(v), next = id === "string" ? toInverter(v) : null;
  const [filled, setFilled] = useState<string | null>(null);
  const missing = filled === id && project?.[id] ? tool.groups.flatMap((g) => g.fields).filter((x) => !Number.isFinite(project[id][x.key]) && (!x.show || x.show(v))).map((x) => x.label.toLowerCase()) : [];
  const put = (to: string, p: Values) => { setAll((a) => ({ ...a, [to]: { ...a[to], ...p } })); setTouched((t) => new Set(t).add(to)); };
  const side = (
    <>
      {project?.[id] && <div><button type="button" className="s2-btn is-wide" onClick={() => { put(id, project[id]); setFilled(id); }}>Isi dari {data.project?.name ?? "proyek"}</button></div>}
      {data.design.solution?.optimiser && (id === "string" || id === "inverter") && <p className="s2-note">Proyek ini memakai optimiser: tegangan string diatur optimiser, jadi hitungan ini tidak diisi dari proyek.</p>}
      {missing.length > 0 && <p className="s2-note">Tidak ada di data proyek, periksa sendiri: {missing.join(", ")}.</p>}
      {!touched.has(id) && <p className="s2-note">Angka di bawah ini contoh. Ganti dengan data Anda.</p>}
      {tool.groups.map((g) => (
        <Section key={g.title} title={g.title}>
          <div className="s2-form-2 s2-tool-form">
            {g.fields.filter((x) => !x.show || x.show(v)).map((x) => x.options
              ? <label className="s2-field" key={x.key}>{x.label}<select className="s2-select" value={v[x.key]} onChange={(e) => put(id, { [x.key]: Number(e.target.value) })}>{x.options.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
              : <NumberField key={x.key} label={x.label} unit={x.unit} digits={x.digits} min={x.min} max={x.max} value={v[x.key]} onCommit={(n) => put(id, { [x.key]: n })} />)}
          </div>
        </Section>
      ))}
    </>
  );
  return (
    <div className="s2-tools">
      <nav aria-label="Alat cepat">
        <p>Hitungan sekali pakai. Hasilnya tidak masuk ke proyek.</p>
        {TOOLS.map((t) => <button type="button" key={t.id} aria-current={t.id === id ? "page" : undefined} className={t.id === id ? "is-on" : undefined} onClick={() => setId(t.id)}>{t.label}</button>)}
      </nav>
      <Screen key={id} label={tool.title} side={side}>
        <Title sub="Hitungan awal, untuk dicek lagi oleh engineer">{tool.title}</Title>
        <div className="s2-cards">{r.cards.map((c) => <Card key={c.label} {...c} />)}</div>
        {next && <div><button type="button" className="s2-btn" onClick={() => { put("inverter", next); setId("inverter"); }}>Lanjut ke Inverter dengan hasil ini</button></div>}
        {r.checks.length > 0 && <Section title="Pemeriksaan"><Table label="Pemeriksaan" rows={r.checks} rowKey={(x) => x.item} empty="" cols={[
          { head: "Hal", cell: (x) => x.item, width: "36%" }, { head: "Nilai", right: true, cell: (x) => <b>{x.value}</b> }, { head: "Batas", right: true, cell: (x) => x.limit }, { head: "Hasil", cell: (x) => <CheckMark v={x.check} />, width: "22%" },
        ]} /></Section>}
        {r.table && <Section title={r.table.title}><Table label={r.table.title} rows={r.table.rows} rowKey={(x) => x[0]} empty="" cols={r.table.head.map((head, i) => ({ head, right: i === 1 || i === 2, cell: (x: string[]) => x[i] }))} /></Section>}
        <p className="s2-note">{tool.note}</p>
      </Screen>
    </div>
  );
}
