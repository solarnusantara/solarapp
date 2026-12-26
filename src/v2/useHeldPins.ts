// A setback moves modules, not equipment. When one changes, where the inverters and the AC panel stood is
// kept and the engine leaves them there while the place is still free.
import { useEffect, useRef } from "react";
import type { ElectricalDesignConfig, ElectricalSolution } from "../electricalEngine";

type Segment = { id: string; setback: number; edgeSetbacks?: unknown };
type Solution = Pick<ElectricalSolution, "inverterPins" | "mdpPin" | "movedPins">;

export const heldFrom = (s: Solution): NonNullable<ElectricalDesignConfig["heldPins"]> => ({ inverters: s.inverterPins.map((p) => ({ x: p.x, y: p.y })), panel: { x: s.mdpPin.x, y: s.mdpPin.y } });

export function useHeldPins(segments: Segment[], solution: Solution, hold: (patch: Partial<ElectricalDesignConfig>) => void, say: (note: string) => void) {
  const key = JSON.stringify(segments.map((s) => [s.id, s.setback, s.edgeSetbacks ?? null])), before = useRef({ key, solution }), moved = useRef("");
  useEffect(() => {
    const was = before.current;
    before.current = { key, solution };
    // The same areas with another setback; a project being opened or an area being drawn is not that.
    const ids = (k: string) => (JSON.parse(k) as string[][]).map((x) => x[0]).join();
    if (was.key !== key && ids(was.key) === ids(key) && was.solution.inverterPins.length) hold({ heldPins: heldFrom(was.solution) });
  }, [key, solution]);
  const list = solution.movedPins?.join(", ") ?? "";
  useEffect(() => {
    if (list && list !== moved.current) say(`${list} dipindah: tempat lamanya sekarang tertutup modul atau penghalang. Periksa letaknya.`);
    moved.current = list;
  }, [list]);
}
