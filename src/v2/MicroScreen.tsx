// The Listrik screens of a microinverter project. There is no string inverter, so each screen shows its own
// part of the AC side once, not the same summary four times.
import { checkCounts, countsText } from "./badges";
import { Download } from "lucide-react";
import { useMemo } from "react";
import { cableList } from "./cad/cables";
import { PAPER_CSS, SheetSvg, saveDxf, useDrawings } from "./DrawingsScreen";
import { num } from "./format";
import LightningPanel from "./LightningPanel";
import MlpePanel, { MicroResult } from "./MlpePanel";
import { dutyOf, icuText } from "./grid/fault";
import type { ModuleId } from "./steps";
import { Screen, Section, Table, Title } from "./ui";
import type { StudioData } from "./useStudioData";

type Props = { data: StudioData; go: (m: ModuleId) => void; title: string };
const v = (x: number | null | undefined, k: number, u: string) => (x === null || x === undefined ? "perlu data" : `${num(x, k)} ${u}`);

export default function MicroScreen({ data, go, title }: Props) {
  const m = data.design.micro!;
  if (title === "Kabel") return <Cables data={data} />;
  if (title === "SLD") return <Diagrams data={data} go={go} />;
  if (title.startsWith("Proteksi")) return (
    <Screen label={title} side={<LightningPanel data={data} />}>
      <Title>{title}</Title>
      <Section title="Pemutus di ACDB">
        <Table label="Pemutus" rowKey={(r) => r.tag} empty="Isi data mikroinverter di layar String."
          rows={[...m.branches.map((b) => ({ tag: `QB${b.no}`, what: `Cabang ${b.no}, ${num(b.units.length)} unit`, amps: b.currentA, pick: b.breakerA })), { tag: "QA0", what: "Incomer ACDB", amps: m.busyA || null, pick: m.incomerA }]}
          cols={[{ head: "Kode", cell: (r) => r.tag }, { head: "Untuk", cell: (r) => r.what }, { head: "Arus", right: true, cell: (r) => v(r.amps, 1, "A") }, { head: "Pemutus", right: true, cell: (r) => v(r.pick, 0, "A") }, { head: "Kapasitas putus", cell: () => icuText(dutyOf(data.design, undefined, m.vac ?? 0)) }]} />
      </Section>
    </Screen>
  );
  return (
    <Screen label={title} side={<MlpePanel data={data} />}>
      <Title>{title}</Title>
      {countsText(checkCounts(data.design)) && <p className={`s2-note ${checkCounts(data.design).limit ? "is-error" : "is-warn"}`}>{countsText(checkCounts(data.design))}</p>}
      <MicroResult data={data} />
      <p className="s2-note">Kabel ada di layar Kabel, pemutus di Proteksi, gambar di SLD.</p>
    </Screen>
  );
}

function Cables({ data }: { data: StudioData }) {
  const list = useMemo(() => cableList(data.design, []).cables, [data.design]);
  return (
    <Screen label="Kabel">
      <Title>Kabel</Title>
      <Table label="Jadwal kabel" rows={list} rowKey={(c) => c.tag} empty="Isi data mikroinverter di layar String."
        cols={[{ head: "Kode", cell: (c) => c.tag }, { head: "Dari", cell: (c) => c.from }, { head: "Ke", cell: (c) => c.to }, { head: "Jenis", cell: (c) => c.type },
          { head: "Panjang", right: true, cell: (c) => v(c.lengthM, 1, "m") }, { head: "Arus", right: true, cell: (c) => v(c.currentA, 1, "A") }, { head: "Drop", right: true, cell: (c) => v(c.dropPct, 2, "%") }]} />
    </Screen>
  );
}

function Diagrams({ data, go }: { data: StudioData; go: Props["go"] }) {
  const set = useDrawings(data), name = data.project?.name ?? "Proyek";
  const sheets = [...(set?.sheets ?? []), ...(set?.off ?? [])].filter((x) => x.id.startsWith("sld") || x.id.startsWith("three"));
  return (
    <Screen label="SLD" side={
      <Section title="Ekspor">
        {sheets.map((x) => <button key={x.id} type="button" className="s2-btn is-wide" onClick={() => saveDxf(x, name)}><Download size={14} aria-hidden="true" />{x.no}, DXF</button>)}
        <button type="button" className="s2-btn is-wide" onClick={() => go("cad")}>Semua gambar dan PDF</button>
      </Section>
    }>
      <style>{PAPER_CSS}</style>
      {sheets.map((x) => <div key={x.id} className="s2-paper" style={{ marginBottom: 16 }}><SheetSvg sheet={x} /></div>)}
    </Screen>
  );
}
