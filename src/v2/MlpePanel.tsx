import { useState } from "react";
// The choice between plain strings, optimisers and microinverters, the datasheet figures of the choice,
// and for microinverters the whole electrical result, since there is no string screen to show it on.
import { num } from "./format";
import { MICRO, MICRO_GROUP, MLPE_GROUPS, OPT, OPT_GROUP } from "./mlpe";
import SiteFields from "./SiteFields";
import { Fold, Section, Table } from "./ui";
import type { StudioData } from "./useStudioData";

const choice = { ...MLPE_GROUPS[0].fields[0], label: "Di tiap modul" };

export default function MlpePanel({ data, fold }: { data: StudioData; /** Closed by default, for a screen where most projects do not need it. */ fold?: boolean }) {
  const d = data.design, mode = d.site.mlpe, o = d.solution?.optimiser;
  const state = mode ?? "tidak ada", title = "Optimiser atau mikroinverter";
  const body = (
    <>
      <SiteFields data={data} fields={[choice]} />
      {mode === OPT && <><SiteFields data={data} fields={OPT_GROUP.fields} />{o && <p className="s2-note">{o.units === null ? "Jumlah optimiser belum bisa dihitung: isi modul per optimiser." : `${num(o.units)} optimiser.`} Hasil ceknya ada di Pemeriksaan string.</p>}</>}
      {mode === MICRO && <SiteFields data={data} fields={MICRO_GROUP.fields} />}
      {mode && <p className="s2-note">Angkanya dari datasheet. Pilih &quot;Belum diisi&quot; untuk kembali ke string biasa.</p>}
    </>
  );
  return fold ? <Fold title={title} state={state} alert={mode === OPT && d.solution?.validations.some((v) => v.id.startsWith("opt-") && v.status === "fail")}>{body}</Fold>
    : <Section title={title} end={<span className="s2-unit">{state}</span>}>{body}</Section>;
}

export function MicroResult({ data }: { data: StudioData }) {
  const m = data.design.micro!, v = (x: number | null, k: number, u: string) => (x === null ? "belum ada" : `${num(x, k)} ${u}`);
  return (
    <>
      <Section title="Pemeriksaan mikroinverter">
        <ul className="s2-checks">{m.checks.map((c) => <li key={c.id}><b>{c.status === "pass" ? "Lolos: " : c.status === "fail" ? "Tidak lolos: " : "Perlu dicek: "}{c.label}</b><small>{c.detail}</small></li>)}</ul>
        <p className="s2-note">{num(m.units.length)} unit, {num(m.branches.length)} cabang, AC {v(m.acKw, 1, "kW")}.{data.design.micro!.energyGaps.length > 0 ? ` Energi belum dihitung: isi ${data.design.micro!.energyGaps.map((g) => g.text).join(", ")}.` : ""}</p>
      </Section>
      <FewerUnits data={data} />
      <Section title="Cabang AC">
        <Table label="Cabang AC mikroinverter" rows={m.branches} rowKey={(b) => String(b.no)} empty="Isi modul per unit dan unit per cabang."
          cols={[{ head: "Cabang", cell: (b) => `QB${b.no}` }, { head: "Unit", right: true, cell: (b) => num(b.units.length) }, { head: "Arus", right: true, cell: (b) => v(b.currentA, 1, "A") },
            { head: "MCB", right: true, cell: (b) => v(b.breakerA, 0, "A") }, { head: "Panjang", right: true, cell: (b) => v(b.runM, 0, "m") }, { head: "Kabel", cell: (b) => b.cable?.label ?? "belum ada" }, { head: "Drop", right: true, cell: (b) => v(b.dropPct, 2, "%") }]} />
      </Section>
    </>
  );
}

/** The one click that answers a branch no cable can carry within the drop: put fewer units on each. */
function FewerUnits({ data }: { data: StudioData }) {
  const m = data.design.micro!, max = data.design.site.microBranchMax, [note, setNote] = useState<string | null>(null);
  const save = async (use: number | undefined) => {
    const ok = await data.session?.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, siteData: { ...doc.settings?.siteData, microBranchUse: use } } }));
    setNote(ok ? null : "Belum tersimpan. Coba lagi sebentar.");
  };
  const short = m.branches.filter((b) => !b.cable).length;
  return (
    <>
      {m.fit !== null && <div className="s2-next" role="status"><span>{num(short)} cabang terlalu jauh untuk {num(m.size)} unit.</span><button type="button" className="s2-btn is-primary" onClick={() => void save(m.fit!)}>Pakai {num(m.fit)} unit per cabang</button></div>}
      {max !== undefined && m.size < max && <p className="s2-note">Dipakai {num(m.size)} unit per cabang, batas pabrik {num(max)}. <button type="button" className="s2-link" onClick={() => void save(undefined)}>Kembali ke batas pabrik</button></p>}
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
    </>
  );
}
