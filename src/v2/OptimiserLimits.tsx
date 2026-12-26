// What the optimisers' maker allows, next to what this design asks: there are no module voltage sums to show.
import { CheckMark } from "./ElectricalScreens";
import type { InverterRow } from "./electrical";
import { num } from "./format";
import { Row, Table } from "./ui";
import type { StudioData } from "./useStudioData";

export default function OptimiserLimits({ data, row }: { data: StudioData; row: InverterRow }) {
  const s = data.design.solution!, o = s.optimiser!, site = data.design.site, inv = row.inverter;
  const limit = inv.maxDcCurrentA / Math.max(1, inv.mpptCount), per = o.per;
  const units = per ? row.slots.map((x) => Math.ceil(x.modules / per)) : [], watts = Math.max(0, ...row.slots.map((x) => x.modules)) * s.moduleSpec.powerWp;
  const span = (l: number[]) => (l.length ? (Math.min(...l) === Math.max(...l) ? num(l[0]) : `${num(Math.min(...l))} sampai ${num(Math.max(...l))}`) : "perlu data");
  const or = (x: number | undefined, unit: string) => (x === undefined ? "perlu data" : `${num(x, x % 1 ? 1 : 0)} ${unit}`);
  return (
    <>
      <Table label={`MPPT ${row.label}`} rows={row.mppt} rowKey={(r) => String(r.mppt)} empty="Tidak ada string di inverter ini."
        cols={[
          { head: "MPPT", cell: (r) => `MPPT ${r.mppt}` },
          { head: "String", right: true, cell: (r) => num(r.strings) },
          { head: "Modul", right: true, cell: (r) => num(r.modules) },
          { head: "Tegangan string", right: true, cell: () => (o.vString ? `${num(o.vString)} V` : "perlu data") },
          { head: "Arus", right: true, cell: (r) => (o.iOut ? `${num(r.impA, 1)} dari ${num(limit, 1)} A` : "perlu data") },
          { head: "Input", cell: (r) => <CheckMark v={r.check} /> },
        ]} />
      <Row label="Modul seri per optimiser" value={per ? num(per) : "perlu data"} />
      <Row label="Optimiser per string" value={`${span(units)}, boleh ${site.optMin ?? "?"} sampai ${site.optMax ?? "?"}`} />
      <Row label="Daya string terbesar" value={`${num(watts)} W, boleh ${or(site.optStringPmax, "W")}`} />
      <Row label="Tegangan dan arus keluaran" value={`${or(site.optStringV, "V")}, ${or(site.optOutImax, "A")}`} />
      <Row label="Batas tiap optimiser" value={`${or(site.optInVmax, "V")}, ${or(site.optInImax, "A")}, ${or(site.optInPmax, "W")}`} />
    </>
  );
}
