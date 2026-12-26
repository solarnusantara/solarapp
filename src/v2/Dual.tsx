// One panel or two. The choice, the view and the split are remembered on this computer.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Columns2 } from "lucide-react";
import { setPick } from "./pick";
import type { StudioData } from "./useStudioData";
import type { ModuleId } from "./steps";
import Companion, { type View } from "./Companion";

interface Saved { on: boolean; view: View; share: number }
const KEY = "sonus-dua-panel", ORDER: View[] = ["plan", "sld", "strings", "boq", "sheet"];
const read = (): Saved => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? ""); return { on: v.on === true, view: ORDER.includes(v.view) ? v.view : "sld", share: v.share >= 25 && v.share <= 60 ? v.share : 42 }; } catch { return { on: false, view: "sld", share: 42 }; } };
let state = read();
const listeners = new Set<() => void>();
export function setDual(p: Partial<Saved>) { state = { ...state, ...p }; if (p.on === false) setPick(null); try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* only remembered for now */ } listeners.forEach((f) => f()); }
export const useDual = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);

/** Screens that show the design. Not the drawings screen: its own two lists leave no room, and every sheet can be the second panel. */
const WITH: ModuleId[] = ["layout", "layout3d", "mounting", "string", "cable", "protection", "sld", "boq"];
export const canDual = (m: ModuleId) => WITH.includes(m);

export function DualButton({ active }: { active: ModuleId }) {
  const { on } = useDual(), can = canDual(active);
  useEffect(() => {
    if (!can) return;
    const down = (e: KeyboardEvent) => {
      const view = e.altKey && !e.ctrlKey && !e.shiftKey ? ORDER[Number(/^Digit([1-5])$/.exec(e.code)?.[1]) - 1] : undefined;
      if (view) { e.preventDefault(); setDual({ on: true, view }); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "\\" || e.code === "Backslash")) { e.preventDefault(); setDual({ on: !state.on }); }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [can]);
  return can ? <button type="button" className="s2-dual-open" aria-pressed={on} title={"Lihat denah, SLD, string, BoQ atau lembar di samping layar ini (Ctrl+\\)"} onClick={() => setDual({ on: !on })}><Columns2 size={14} aria-hidden="true" />Dua panel</button> : null;
}

export function Dual({ active, data, project, children }: { active: ModuleId; data: StudioData; project: string | null; children: ReactNode }) {
  const { on, view, share } = useDual(), show = on && !!project && canDual(active), box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => () => setPick(null), [project]);
  const at = drag ?? share, limit = (v: number) => Math.min(60, Math.max(25, Math.round(v)));
  const from = (x: number) => { const r = box.current!.getBoundingClientRect(); return limit(((r.right - x) / r.width) * 100); };
  // The same wrapper with one panel or two, so turning it on never restarts the screen that is open.
  return (
    <div ref={box} className={show ? "s2-dual is-two" : "s2-dual"}>
      <div className="s2-dual-main">{children}</div>
      {show && <>
        <div className="s2-dual-bar" role="separator" aria-orientation="vertical" aria-label="Lebar panel kedua" aria-valuemin={25} aria-valuemax={60} aria-valuenow={at} tabIndex={0}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(share); }} onPointerMove={(e) => { if (drag !== null) setDrag(from(e.clientX)); }}
          onPointerUp={() => { if (drag !== null) setDual({ share: drag }); setDrag(null); }} onPointerCancel={() => setDrag(null)}
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setDual({ share: limit(share + (e.key === "ArrowLeft" ? 2 : -2)) }); } }} />
        <div className="s2-dual-second" style={{ flexBasis: `${at}%` }}><Companion data={data} view={view} onView={(v) => setDual({ view: v })} onClose={() => setDual({ on: false })} /></div>
      </>}
    </div>
  );
}
