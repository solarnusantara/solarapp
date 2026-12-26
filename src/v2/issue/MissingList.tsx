// What still lacks before a set can be issued: grouped by the screen that fills it, each with what needs it.
import { ArrowRight } from "lucide-react";
import { reveal } from "../reveal";
import { GROUPS } from "../siteData";
import { STEPS, type ModuleId } from "../steps";
import type { SheetGap } from "./gate";

const screenOf = (g: SheetGap): ModuleId => (g.key ? "site" : g.to!);
const nameOf = (id: ModuleId) => STEPS.flatMap((s) => s.tabs).find((t) => t.id === id)?.label ?? id;
export function neededFor(g: SheetGap): string {
  const pln = g.sheets.includes("GN-002"), rest = g.sheets.filter((n) => n !== "GN-002");
  return [rest.length && `lembar ${rest.slice(0, 4).join(", ")}${rest.length > 4 ? ` dan ${rest.length - 4} lagi` : ""}`, pln && "permohonan ke PLN"].filter(Boolean).join(" dan ");
}

export function MissingList({ gaps, go, openNo }: { gaps: SheetGap[]; go: (m: ModuleId) => void; /** Shows the sheet with this number; a gap settled on the drawing is filled there. */ openNo?: (no: string) => void }) {
  const groups = new Map<ModuleId, SheetGap[]>();
  for (const g of gaps) groups.get(screenOf(g))?.push(g) ?? groups.set(screenOf(g), [g]);
  const open = (g: SheetGap) => {
    if (screenOf(g) === "cad" && openNo) return openNo(g.sheets[0]);
    go(screenOf(g));
    const field = g.key && GROUPS.flatMap((x) => x.fields).find((f) => f.key === g.key);
    if (field) void reveal({ at: field.label });
  };
  return <>{[...groups].map(([screen, list]) => (
    <div key={screen} className="iv-missing">
      <b>{nameOf(screen)}</b>
      {list.map((g) => (
        <button key={g.text} type="button" className="s2-gap" onClick={() => open(g)}><span>{g.text}<small>Untuk {neededFor(g)}</small></span><ArrowRight size={14} aria-hidden="true" /></button>
      ))}
    </div>))}</>;
}
