import { useEffect, useRef, useState } from "react";
import { findCommands, splitCommand, type Command } from "./commands";

/** Type a command by its CAD name or by its Indonesian one. */
export function CommandBox({ commands, initial = "", onClose }: { commands: Command[]; /** Already typed on the drawing. */ initial?: string; onClose: () => void }) {
  const [text, setText] = useState(initial), [at, setAt] = useState(0), [bad, setBad] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null), found = findCommands(commands, text), on = Math.min(at, found.length - 1);
  useEffect(() => { list.current?.children[on]?.scrollIntoView({ block: "nearest" }); }, [on]);
  const run = (c: Command | undefined, picked = false) => {
    if (!c) { setBad("Perintah itu tidak ada."); return; }
    const { rest } = splitCommand(text);
    if (c.takes && !rest && !c.bare) { setText(`${c.names[0]} `); setAt(0); if (picked || splitCommand(text).name === c.names[0]) setBad(`Lanjutkan dengan angkanya, misalnya ${c.names[0]} ${c.takes}`); return; }
    const why = c.run(rest);
    if (why) setBad(why); else onClose();
  };
  return (
    <div className="s2-command" role="dialog" aria-label="Perintah" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <input className="s2-input" autoFocus value={text} placeholder="Ketik perintah: rec, pl, di, m, co, e ..." aria-label="Perintah" autoComplete="off" spellCheck={false}
        onChange={(e) => { setText(e.target.value); setAt(0); setBad(null); }}
        onBlur={(e) => { if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) onClose(); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") { e.preventDefault(); onClose(); }
          else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, Math.min(found.length - 1, on + (e.key === "ArrowDown" ? 1 : -1)))); }
          else if (e.key === "Enter") { e.preventDefault(); run(found[on]); }
        }} />
      {bad && <p className="is-error" role="alert">{bad}</p>}
      <ul ref={list}>{found.map((c, i) => (
        <li key={c.label}><button type="button" tabIndex={-1} className={i === on ? "is-on" : ""} onPointerDown={(e) => e.preventDefault()} onClick={() => run(c, true)}><span>{c.label}</span><kbd>{c.names[0].toUpperCase()}{c.takes ? ` ${c.takes}` : ""}</kbd></button></li>
      ))}</ul>
    </div>
  );
}
