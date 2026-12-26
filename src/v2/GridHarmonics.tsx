// Current per order against its limit. Drawn at its own size: text stays the size of the rest of the app.
import { num } from "./format";
import type { Harmonics } from "./grid/harmonics";
import { atMost } from "./grid/verdict";

const STEP = 44, LEFT = 38, TOP = 18, PLOT = 140;

export default function HarmonicsChart({ orders, ilA }: { orders: Harmonics["orders"]; ilA: number | null }) {
  const most = Math.max(...orders.map((o) => Math.max(o.pct ?? 0, o.limitPct)), 1);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => most / s <= 5) ?? 100, max = Math.ceil((most * 1.05) / step) * step;
  const width = LEFT + orders.length * STEP + 8, base = TOP + PLOT, height = base + 34, y = (v: number) => base - (v / max) * PLOT;
  return (
    <figure className="kj-chart">
      <div>
        <svg width={width} height={height} role="img" aria-label="Arus harmonisa tiap orde dibanding batasnya, dalam persen arus beban">
          <text x={0} y={10} className="kj-axis">% IL</text>
          {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map((v) => (
            <g key={v}><line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} stroke="var(--border)" /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end" className="kj-axis">{num(v, step < 1 ? 1 : 0)}</text></g>
          ))}
          {orders.map((o, i) => {
            const x = LEFT + i * STEP, over = atMost(o.pct, o.limitPct) === "gagal";
            return (
              <g key={o.h}>
                <title>{`Orde ${o.h}: ${o.pct === null ? "belum bisa dihitung" : `${num(o.pct, 2)} %`}, batas ${num(o.limitPct, 2)} %`}</title>
                {o.pct === null
                  ? <><rect x={x + 12} y={TOP} width={20} height={PLOT} fill="none" stroke="var(--muted)" strokeDasharray="3 3" /><text x={x + 22} y={base - 8} textAnchor="middle">?</text></>
                  : <rect x={x + 12} y={y(o.pct)} width={20} height={Math.max(1, base - y(o.pct))} rx={2} fill={over ? "var(--error)" : "var(--bar)"} />}
                <line x1={x + 6} x2={x + 38} y1={y(o.limitPct)} y2={y(o.limitPct)} stroke="var(--warn)" strokeWidth={2} />
                {o.pct !== null && <text x={x + 22} y={Math.min(y(o.pct), y(o.limitPct)) - 5} textAnchor="middle" fill={over ? "var(--error)" : undefined}>{num(o.pct, 1)}{over ? " !" : ""}</text>}
                <text x={x + 22} y={base + 15} textAnchor="middle">{o.h}</text>
              </g>
            );
          })}
          <text x={LEFT + (orders.length * STEP) / 2} y={base + 30} textAnchor="middle" className="kj-axis">Orde harmonisa</text>
        </svg>
      </div>
      <figcaption className="kj-legend">
        <span><i style={{ background: "var(--bar)" }} />Arus inverter, % dari IL {ilA === null ? "(belum diketahui)" : `${num(ilA, 0)} A`}</span>
        <span><i style={{ background: "var(--warn)" }} />Batas tiap orde, Aturan Distribusi (Permen ESDM 04/2009)</span>
        <span><i style={{ background: "var(--error)" }} />Melewati batas (!)</span>
      </figcaption>
    </figure>
  );
}
