// The live single line. Dashes run the way the current does, faster the fuller the cable; the colour says the same
// as the percentage written beside it. A feeder is named above its line and valued below; a bus is written above.
import type { CSSProperties } from "react";
import { UNKNOWN, twoLines, type Diagram } from "./grid/diagram";

const COL = 178, ROW = 68, LEFT = 62, TOP = 56, BOX = 116;
export const bandColour = { low: "var(--green)", mid: "color-mix(in srgb, var(--green) 35%, var(--warn))", high: "var(--warn)", over: "var(--error)", none: "var(--text-2)" } as const;

export default function GridDiagram({ view, picked, pick, open }: { view: Diagram; picked: string | null; pick: (id: string) => void; open: (panel: number) => void }) {
  const x = (col: number) => LEFT + col * COL, y = (row: number) => TOP + row * ROW;
  const width = x(view.cols - 1) + BOX + 8, height = y(Math.max(0, view.rows - 1)) + 40;
  const at = new Map(view.nodes.map((n) => [n.id, n]));
  const press = (id: string, fn: () => void) => ({ tabIndex: 0, role: "button", "aria-pressed": picked === id, onClick: fn, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } } });
  const said = (v: string) => (v === UNKNOWN ? "belum bisa dihitung" : v);
  return (
    <div className="kj-diagram">
      <svg width={width} viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: "100%", minWidth: width * 0.9, height: "auto" }} role="group" aria-label="Diagram satu garis hasil hitungan">
        {view.edges.map((e) => {
          const from = at.get(e.from), x0 = x(from?.col ?? e.col - 1), x1 = x(e.col), py = y(e.row), mid = (x0 + x1) / 2, colour = bandColour[e.band], [name, rest] = twoLines(e.name);
          const speed = e.pct === null ? 1.4 : Math.max(0.35, Math.min(2.8, 70 / (e.pct + 5)));
          return (
            <g key={`e-${e.id}`} className={`kj-edge ${picked === `e:${e.id}` ? "is-on" : ""}`} aria-label={`${e.name}. ${e.value}`} {...press(`e:${e.id}`, () => pick(`e:${e.id}`))}>
              <rect x={x0 + 8} y={py - 19} width={x1 - x0 - 16} height={50} rx={4} />
              <line x1={x0} y1={py} x2={x1} y2={py} stroke={colour} strokeWidth={e.band === "over" ? 4 : 2.5} />
              {e.dir !== 0 && <line className={`kj-flow ${e.dir < 0 ? "is-back" : ""}`} x1={x0} y1={py} x2={x1} y2={py} style={{ "--kj-dur": `${speed}s` } as CSSProperties} />}
              {e.dir !== 0 && <path d={e.dir > 0 ? `M${mid - 4},${py - 5}L${mid + 5},${py}L${mid - 4},${py + 5}Z` : `M${mid + 4},${py - 5}L${mid - 5},${py}L${mid + 4},${py + 5}Z`} fill={colour} />}
              <text x={mid} y={py - 8} textAnchor="middle" className="kj-small">{name}</text>
              <text x={mid} y={py + 15} textAnchor="middle" fill={e.band === "over" || e.band === "high" ? colour : undefined}>{e.value}</text>
              {rest && <text x={mid} y={py + 27} textAnchor="middle" className="kj-small">{rest}</text>}
            </g>
          );
        })}
        {view.nodes.map((n) => {
          const nx = x(n.col), top = y(n.row), bottom = y(n.to), folded = n.ids.length > 1, inverter = n.kind === "inverter";
          const bad = n.verdict === "gagal";
          return (
            <g key={n.id} className={`kj-node ${picked === `n:${n.id}` ? "is-on" : ""}`} aria-label={`${n.label}. ${said(n.value)}${bad ? ", tidak lolos" : ""}${n.busbar ? `, ${n.busbar.text}` : ""}`} {...press(`n:${n.id}`, () => (folded ? open(Number(n.id.slice(5))) : pick(`n:${n.id}`)))}>
              {inverter ? <>
                <rect x={nx} y={top - 17} width={BOX} height={34} rx={5} className="kj-box" stroke={bad ? "var(--error)" : undefined} />
                <text x={nx + BOX / 2} y={top - 3} textAnchor="middle" className="kj-strong">{folded ? `${n.ids.length} inverter` : n.label}</text>
                <text x={nx + BOX / 2} y={top + 11} textAnchor="middle" fill={bad ? "var(--error)" : undefined}>{n.value}{bad ? " !" : ""}</text>
              </> : <>
                <rect x={nx - 9} y={top - 16} width={18} height={bottom - top + 32} className="kj-hit" />
                {n.kind === "source" ? <circle cx={nx} cy={top} r={9} className="kj-box" /> : <line x1={nx} y1={top - 12} x2={nx} y2={bottom + 12} className="kj-bus" stroke={n.busbar ? bandColour[n.busbar.band] : bad ? "var(--error)" : undefined} />}
                <text x={nx} y={top - (n.busbar ? 43 : 31)} textAnchor="middle" className="kj-strong">{n.label}</text>
                <text x={nx} y={top - (n.busbar ? 31 : 19)} textAnchor="middle" fill={bad ? "var(--error)" : undefined}>{n.value}{bad ? " !" : ""}</text>
                {n.busbar && <text x={nx} y={top - 19} textAnchor="middle" className="kj-small" fill={n.busbar.band === "over" ? "var(--error)" : undefined}>{n.busbar.text}</text>}
              </>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
