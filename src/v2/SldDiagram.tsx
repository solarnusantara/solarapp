import type { ElectricalSolution } from "../electricalEngine";
import { peSizeMm2, type InverterRow, type Protection } from "./electrical";
import { num } from "./format";

const SHOWN = 4;

/** Single line diagram. Solid = from the design; dashed = needs survey or utility data. */
export default function SldDiagram({ name, rows, solution: s, protection: p }: { name: string; rows: InverterRow[]; solution: ElectricalSolution; protection: Protection }) {
  const shown = rows.slice(0, SHOWN), rest = rows.length - shown.length;
  const W = 870, step = 190, x0 = (W - (shown.length - 1) * step) / 2, mid = W / 2;
  const left = Math.min(x0, mid - 160) - 60, right = Math.max(x0 + (shown.length - 1) * step, mid + 200) + 45;
  const Breaker = ({ x, y }: { x: number; y: number }) => <g className="sld-box"><rect x={x - 7} y={y - 7} width={14} height={14} /><path d={`M${x - 7} ${y + 7}L${x + 7} ${y - 7}`} /></g>;
  return (
    <svg className="s2-sld" viewBox={`0 0 ${W} 730`} role="img" aria-label={`SLD ${name}: ${rows.length} inverter ke busbar ACDB lalu jaringan PLN`}>
      {shown.map((r, i) => {
        const x = x0 + i * step;
        return (
          <g key={r.label}>
            <rect className="sld-box" x={x - 75} y={10} width={150} height={52} rx={3} />
            <text x={x} y={33} className="c b">PV {r.label}</text>
            <text x={x} y={50} className="c d">{num(r.strings)} × {s.chosenModulesPerString} modul, {num(r.dcKwp, 1)} kWp</text>
            <path className="sld-line" d={`M${x} 62V114M${x} 170V318`} />
            <text x={x + 6} y={92} className="d">{num(r.strings)} string, {r.mppt.length} MPPT</text>
            <rect className="sld-box" x={x - 75} y={114} width={150} height={56} rx={3} />
            <text x={x} y={138} className="c b">{r.label}</text>
            <text x={x} y={156} className="c d">{r.inverter.model.slice(0, 18)}, {num(r.inverter.ratedPowerKw)} kW</text>
            <text x={x + 6} y={202} className="d">{s.acCable.label}</text>
            <text x={x + 6} y={218} className="d">+ PE {peSizeMm2(s.acCable.sizeMm2)} mm²</text>
            <text x={x + 6} y={234} className="d">panjang {r.acLengthM === null ? "-" : `${num(r.acLengthM, 0)} m`}</text>
            <Breaker x={x} y={273} /><text x={x + 14} y={277}>MCCB {num(p.mccbA)} A</text>
          </g>
        );
      })}
      {rest > 0 && <text x={left + 26} y={340} className="d">+ {rest} inverter dengan rangkaian sama</text>}
      <path className="sld-bus" d={`M${left} 320H${right}`} />
      <text x={right} y={340} className="e b">Busbar ACDB, incomer {num(p.incomerA)} A</text>
      <path className="sld-line" d={`M${left + 8} 320V376M${left - 2} 376h20M${left + 2} 380h12M${left + 5} 384h6M${mid} 320V430`} />
      <text x={left + 26} y={382} className="d">Elektroda bumi, target &lt; 5 Ω</text>
      <path className="sld-line" d={`M${mid + 150} 320V352M${mid + 150} 382V392M${mid + 141} 392h18M${mid + 145} 396h10`} />
      <rect className="sld-box" x={mid + 138} y={352} width={24} height={30} /><text x={mid + 150} y={371} className="c s">SPD</text>
      <text x={mid + 170} y={371} className="d">tipe II, Uc {num(p.spdUc)} V</text>
      <Breaker x={mid} y={380} /><text x={mid + 14} y={384}>{num(p.incomerA)} A</text>
      <g className="sld-need">
        <rect x={mid - 75} y={430} width={150} height={50} rx={3} /><path d={`M${mid} 480V520M${mid} 556V592M${mid} 646V680`} />
        <circle cx={mid} cy={538} r={18} /><circle cx={mid} cy={609} r={16} /><circle cx={mid} cy={629} r={16} />
      </g>
      <text x={mid} y={452} className="c b">LVMDP eksisting</text><text x={mid} y={468} className="c d">rating -</text>
      <text x={mid} y={542} className="c s">kWh</text><text x={mid + 28} y={542} className="d">Meter ekspor-impor PLN, -</text>
      <text x={mid + 28} y={623} className="d">Trafo, - kVA</text>
      <text x={mid} y={698} className="c b">Jaringan PLN, tegangan -</text>
      <path className="sld-line" d="M10 690h30" /><text x={48} y={694} className="d">Dari data desain</text>
      <g className="sld-need"><path d="M10 712h30" /></g><text x={48} y={716} className="d">Butuh data survey atau PLN</text>
    </svg>
  );
}
