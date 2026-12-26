// The live single line. Dashes run the way the current does, faster the fuller the cable; the colour says the same
// as the percentage written beside it.
import type { CSSProperties } from "react";
import type { Diagram } from "./grid/diagram";

const COL = 172, ROW = 58, LEFT = 56, TOP = 46;
export const bandColour = { low: "var(--green)", mid: "color-mix(in srgb, var(--green) 35%, var(--warn))", high: "var(--warn)", over: "var(--error)", none: "var(--text-2)" } as const;

export default function GridDiagram({ view, picked, pick, open }: { view: Diagram; picked: string | null; pick: (id: string) => void; open: (panel: number) => void }) {
  const x = (col: number) => LEFT + col * COL, y = (row: number) => TOP + row * ROW;
  const width = x(view.cols - 1) + 92, height = y(Math.max(0, view.rows - 1)) + 34;
  const at = new Map(view.nodes.map((n) => [n.id, n]));
  const press = (id: string, fn: () => void) => ({ tabIndex: 0, role: "button", "aria-pressed": picked === id, onClick: fn, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } } });
  return (
    <div className="kj-diagram">
      <svg width={width} viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: "100%", minWidth: width * 0.85, height: "auto" }} role="group" aria-label="Diagram satu garis hasil hitungan">
        {view.edges.map((e) => {
          const from = at.get(e.from), x0 = x(from?.col ?? e.col - 1), x1 = x(e.col), py = y(e.row), mid = (x0 + x1) / 2, colour = bandColour[e.band];
          const speed = e.pct === null ? 1.4 : Math.max(0.35, Math.min(2.8, 70 / (e.pct + 5)));
          return (
            <g key={`e-${e.id}`} className={`kj-edge ${picked === `e:${e.id}` ? "is-on" : ""}`} aria-label={`${e.name}. ${e.value}`} {...press(`e:${e.id}`, () => pick(`e:${e.id}`))}>
              <rect x={x0 + 4} y={py - 18} width={x1 - x0 - 8} height={36} rx={4} />
              <line x1={x0} y1={py} x2={x1} y2={py} stroke={colour} strokeWidth={e.band === "over" ? 4 : 2.5} />
              {e.dir !== 0 && <line className={`kj-flow ${e.dir < 0 ? "is-back" : ""}`} x1={x0} y1={py} x2={x1} y2={py} style={{ "--kj-dur": `${speed}s` } as CSSProperties} />}
              {e.dir !== 0 && <path d={e.dir > 0 ? `M${mid - 4},${py - 5}L${mid + 5},${py}L${mid - 4},${py + 5}Z` : `M${mid + 4},${py - 5}L${mid - 5},${py}L${mid + 4},${py + 5}Z`} fill={colour} />}
              <text x={mid} y={py - 8} textAnchor="middle" className="kj-small">{e.name.length > 28 ? `${e.name.slice(0, 27)}…` : e.name}</text>
              <text x={mid} y={py + 15} textAnchor="middle" fill={e.band === "over" || e.band === "high" ? colour : undefined}>{e.value}</text>
            </g>
          );
        })}
        {view.nodes.map((n) => {
          const nx = x(n.col), top = y(n.row), bottom = y(n.to), folded = n.ids.length > 1, inverter = n.kind === "inverter";
          const bad = n.verdict === "gagal";
          return (
            <g key={n.id} className={`kj-node ${picked === `n:${n.id}` ? "is-on" : ""}`} aria-label={`${n.label}. ${n.value}${bad ? ", tidak lolos" : ""}`} {...press(`n:${n.id}`, () => (folded ? open(Number(n.id.slice(5))) : pick(`n:${n.id}`)))}>
              {inverter ? <>
                <rect x={nx} y={top - 17} width={88} height={34} rx={5} className="kj-box" stroke={bad ? "var(--error)" : undefined} />
                <text x={nx + 44} y={top - 3} textAnchor="middle" className="kj-strong">{folded ? `${n.ids.length} inverter` : n.label}</text>
                <text x={nx + 44} y={top + 11} textAnchor="middle" fill={bad ? "var(--error)" : undefined}>{n.value}</text>
              </> : <>
                <rect x={nx - 9} y={top - 16} width={18} height={bottom - top + 32} className="kj-hit" />
                {n.kind === "source" ? <circle cx={nx} cy={top} r={9} className="kj-box" /> : <line x1={nx} y1={top - 14} x2={nx} y2={bottom + 14} className="kj-bus" stroke={n.busbar ? bandColour[n.busbar.band] : bad ? "var(--error)" : undefined} />}
                <text x={nx} y={top - 33} textAnchor="middle" className="kj-strong">{n.label}</text>
                <text x={nx} y={top - 20} textAnchor="middle" fill={bad ? "var(--error)" : undefined}>{n.value}{bad ? " !" : ""}{n.busbar && <tspan fill={n.busbar.band === "over" ? "var(--error)" : "var(--muted)"}> · {n.busbar.text.toLowerCase()}</tspan>}</text>
              </>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
