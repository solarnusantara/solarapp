// The tool rail: one button per kind of tool. The arrow holds its siblings, and the button keeps the one used last.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export interface RailTool { label: string; key?: string; icon: ReactNode; on: boolean; go: () => void }
export interface RailGroup { name: string; tools: RailTool[] }

export function Rail({ groups }: { groups: RailGroup[] }) {
  const [open, setOpen] = useState<string | null>(null), [last, setLast] = useState<Record<string, string>>({}), box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".s2-rail-group.is-open")) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key !== "Escape") return; e.stopPropagation(); setOpen(null); box.current?.querySelector<HTMLElement>(".is-open .s2-rail-more")?.focus(); };
    document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const use = (g: RailGroup, t: RailTool) => { setLast((v) => ({ ...v, [g.name]: t.label })); setOpen(null); t.go(); };
  return (
    <nav className="s2-rail" aria-label="Alat gambar" ref={box}>
      {groups.map((g) => {
        // A shortcut can start a sibling too, so what is running goes before what was clicked.
        const main = g.tools.find((t) => t.on) ?? g.tools.find((t) => t.label === last[g.name]) ?? g.tools[0];
        return (
          <div key={g.name} className={`s2-rail-group ${open === g.name ? "is-open" : ""}`}>
            <button type="button" title={main.key ? `${main.label} (${main.key})` : undefined} aria-pressed={main.on} onClick={() => use(g, main)}>{main.icon}<span>{main.label}</span></button>
            {g.tools.length > 1 && <>
              <button type="button" className="s2-rail-more" aria-label={`${g.name}: alat lain`} title={g.tools.map((t) => t.label).join(", ")} aria-expanded={open === g.name} onClick={() => setOpen(open === g.name ? null : g.name)}><ChevronRight size={12} aria-hidden="true" /></button>
              <div className="s2-rail-fly">{g.tools.map((t) => <button type="button" key={t.label} aria-pressed={t.on} onClick={() => use(g, t)}>{t.icon}<span>{t.label}</span>{t.key && <kbd>{t.key}</kbd>}</button>)}</div>
            </>}
          </div>
        );
      })}
    </nav>
  );
}
