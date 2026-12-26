// The equipment that is not on the roof layout itself: main panel, meter, transformer and roof isolator, as
// objects on the drawing canvas, and the AC route from the AC panel to the main panel along the tray. They are
// the same places (sitePins) the sheets and the cable schedule read.
import { useRef, useState } from "react";
import type { ElectricalSolution } from "../electricalEngine";
import { cablePath } from "../pv/cableRoute";
import { batteryOf } from "./battery";
import { num } from "./format";
import { PIN_KINDS, firstPin, pinsOf, type NamedPin } from "./pins";
import { siteOf } from "./siteData";
import { Section } from "./ui";

const KINDS = ["lvmdp", "meter", "trafo", "isolator", "battery"] as const;
/** The battery is offered only where one is designed. */
const offered = (doc: unknown) => KINDS.filter((k) => k !== "battery" || !!batteryOf(doc));
type Session = { patch: (fn: (doc: any) => any) => unknown } | null | undefined;
type Solution = Pick<ElectricalSolution, "acPanels" | "trays">;

/** AC panel to the main panel as drawn; null without a mark, or where each AC panel goes to a transformer. */
export function mainRun(doc: unknown, s: Solution): ReturnType<typeof cablePath> | null {
  const to = firstPin(pinsOf(doc as never), "lvmdp");
  return to && s.acPanels.length === 1 ? cablePath(s.acPanels[0], to, s.trays) : null;
}

const move = (session: Session, p: NamedPin, x: number, y: number) =>
  void session?.patch((doc) => ({ ...doc, sitePins: { ...doc.sitePins, [p.id]: { kind: p.kind, x: Math.round(x), y: Math.round(y), ...(p.note ? { note: p.note } : {}) } } }));

export function PlanEquipmentLayer({ doc, solution, session, X, Y, size, mmPerPx }: {
  doc: unknown; solution: Solution; session: Session; X: (mm: number) => number; Y: (mm: number) => number; size: number; mmPerPx: () => number;
}) {
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null), from = useRef<{ cx: number; cy: number; x: number; y: number } | null>(null);
  const pins = pinsOf(doc as never).filter((p) => (KINDS as readonly string[]).includes(p.kind)), shown = (p: NamedPin) => (live?.id === p.id ? { ...p, ...live } : p);
  const moved = live ? { ...(doc as any), sitePins: { ...(doc as any)?.sitePins, [live.id]: { ...(doc as any)?.sitePins?.[live.id], x: live.x, y: live.y } } } : doc;
  const run = mainRun(moved, solution), battery = batteryOf(doc);
  return (
    <g>
      {/* The cabinets at their datasheet size in a row, and the free space they ask for. */}
      {battery?.size && pins.filter((p) => p.kind === "battery").slice(0, 1).map((p) => { const q = shown(p), w = battery.size!.w * battery.count, h = battery.size!.d, c = battery.clear;
        const box = (l: number, t: number, bw: number, bh: number, dash?: boolean) => <rect x={X(q.x + l)} y={Y(q.y + t)} width={Math.abs(X(q.x + l + bw) - X(q.x + l))} height={Math.abs(Y(q.y + t + bh) - Y(q.y + t))} fill={dash ? "none" : "#7c3aed55"} stroke="#c4b5fd" strokeDasharray={dash ? "4 3" : undefined} />;
        return <g key="foot" pointerEvents="none">{box(-w / 2, -h / 2, w, h)}{c && box(-w / 2 - c.side, -h / 2 - c.back, w + 2 * c.side, h + c.back + c.front, true)}</g>; })}
      {run && <polyline points={run.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill="none" stroke="#ef4444" strokeWidth={2 * size} pointerEvents="none" />}
      {pins.map((p) => { const q = shown(p), w = Math.max(26, p.tag.length * 7 + 10); return (
        <g key={p.id} tabIndex={0} role="button" aria-label={`${p.tag}, ${PIN_KINDS[p.kind].label}. Geser atau pakai tombol panah.`} style={{ cursor: "grab" }} transform={`translate(${X(q.x)}, ${Y(q.y)}) scale(${size})`}
          onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); from.current = { cx: e.clientX, cy: e.clientY, x: p.x, y: p.y }; }}
          onPointerMove={(e) => { const a = from.current; if (a && e.buttons) setLive({ id: p.id, x: a.x + (e.clientX - a.cx) * mmPerPx(), y: a.y + (e.clientY - a.cy) * mmPerPx() }); }}
          onPointerUp={() => { from.current = null; if (live) move(session, p, live.x, live.y); setLive(null); }}
          onKeyDown={(e) => {
            const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key];
            if (d) { e.preventDefault(); e.stopPropagation(); const step = e.shiftKey ? 1000 : 100; move(session, p, p.x + d[0] * step, p.y + d[1] * step); }
          }}>
          <title>{PIN_KINDS[p.kind].label}</title>
          <rect x={-w / 2} y={-9} width={w} height={18} rx={p.kind === "isolator" ? 9 : 3} fill="#7c3aed" stroke="#ffffff" />
          <text y={3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#ffffff">{p.tag}</text>
        </g>
      ); })}
    </g>
  );
}

export function PlanEquipmentPanel({ doc, solution, session }: { doc: unknown; solution: Solution; session: Session }) {
  const pins = pinsOf(doc as never), at = solution.acPanels[0], typed = siteOf(doc as never).lvmdpM, run = mainRun(doc, solution);
  if (!at) return null;
  // Beside the AC panel, to be dragged to where the thing really is.
  const add = (kind: (typeof KINDS)[number], i: number) => void session?.patch((d) => ({ ...d, sitePins: { ...d.sitePins, [crypto.randomUUID()]: { kind, x: Math.round(at.x + 2500), y: Math.round(at.y + i * 1500) } } }));
  return (
    <Section title="Panel induk dan peralatan AC">
      <div className="s2-equip">
        {offered(doc).map((k, i) => (k === "isolator" || !firstPin(pins, k)) && <button key={k} type="button" className="s2-btn" disabled={!session} onClick={() => add(k, i)}>Taruh {PIN_KINDS[k].label}</button>)}
      </div>
      <p className="s2-note">{typed ? `Kabel ACDB ke LVMDP ${num(typed, 1)} m, diketik di Data lapangan.` : run ? `Kabel ACDB ke LVMDP ${num(Math.max(5, run.mm / 1000 + 5), 1)} m: jalur di gambar ditambah 5 m naik turun.`
        : solution.acPanels.length > 1 ? "Ada beberapa panel AC: panjang ke trafo belum dihitung." : "Taruh LVMDP lalu geser ke tempatnya. Jalur kabel mengikuti tray."}</p>
    </Section>
  );
}
