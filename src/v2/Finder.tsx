// Search over every screen: type what you want to do, land on the control that does it.
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { findPlaces, pathOf, type Place } from "./places";
import type { ModuleId } from "./steps";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const said = (e: Element) => (e.textContent ?? "").trim().toLowerCase();
/** Finds something that starts with this text, waiting for the screen to be drawn. */
async function seek(css: string, text: string): Promise<HTMLElement | null> {
  const t = text.toLowerCase();
  for (let i = 0; i < 40; i++) {
    const all = [...document.querySelectorAll<HTMLElement>(css)].filter((e) => said(e).startsWith(t));
    const hit = all.find((e) => said(e) === t) ?? all[0];
    if (hit) return hit;
    await wait(100);
  }
  return null;
}
/** Opens the panel, brings the control into view and marks it for a moment. False when it is not on the screen now. */
export async function reveal(p: Place): Promise<boolean> {
  document.querySelectorAll(".s2-found").forEach((e) => e.classList.remove("s2-found"));
  for (const b of p.press ?? []) {
    const e = await seek(".s2-rail button, .s2-left button, .s2-toggle button, .gb-tabs button", b);
    if (!e) return false;
    e.click(); await wait(150);
  }
  if (!p.at) return true;
  const e = await seek("main h2, main h3, main summary, main button, main label, aside h2, aside summary, aside button, aside label, .s2-body h2, .s2-body summary, .s2-body button, .s2-body label", p.at);
  if (!e) return false;
  for (let d = e.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  const box = e.closest<HTMLElement>(".s2-section") ?? e;
  box.scrollIntoView({ block: "center" });
  box.classList.add("s2-found"); setTimeout(() => box.classList.remove("s2-found"), 1800);
  (e.matches("button, summary") ? e : box.querySelector<HTMLElement>("input, select, button, summary"))?.focus({ preventScroll: true });
  return true;
}

export function Finder({ active, inProject, go }: { active: ModuleId; inProject: boolean; go: (m: ModuleId) => void }) {
  const box = useRef<HTMLDialogElement>(null), list = useRef<HTMLUListElement>(null);
  const [text, setText] = useState(""), [at, setAt] = useState(0), [miss, setMiss] = useState<string | null>(null);
  const found = findPlaces(text, inProject), on = Math.min(at, found.length - 1);
  const open = () => { setText(""); setAt(0); setMiss(null); box.current?.showModal(); };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // On the roof the same keys open the drawing commands, as in CAD.
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k" || active === "layout") return;
      e.preventDefault(); open();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [active]);
  useEffect(() => { list.current?.children[on]?.scrollIntoView({ block: "nearest" }); }, [on]);
  useEffect(() => { if (!miss) return; const t = setTimeout(() => setMiss(null), 5000); return () => clearTimeout(t); }, [miss]);
  const pick = async (p: Place | undefined) => {
    if (!p) return;
    box.current?.close();
    if (p.to !== active) go(p.to);
    if ((p.at || p.press) && !(await reveal(p))) setMiss(`${p.label} belum tampil di layar ini. Biasanya karena layout masih kosong atau belum ada yang dipilih.`);
  };
  return (
    <>
      <button type="button" className="s2-find" onClick={open} aria-label="Cari fitur atau layar"><Search size={14} aria-hidden="true" /><span>Cari</span>{active !== "layout" && <kbd>Ctrl K</kbd>}</button>
      {miss && <p className="s2-find-miss" role="status">{miss}</p>}
      <dialog ref={box} className="s2-find-box" aria-label="Cari fitur atau layar" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, Math.min(found.length - 1, on + (e.key === "ArrowDown" ? 1 : -1)))); }
          else if (e.key === "Enter") { e.preventDefault(); void pick(found[on]); }
        }}>
        <div>
          <input className="s2-input" autoFocus value={text} placeholder="Cari: tangga, kop gambar, nomor string ..." aria-label="Cari" autoComplete="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setAt(0); }} />
          <ul ref={list}>{found.map((p, i) => <li key={`${p.to}${p.label}`}><button type="button" tabIndex={-1} className={i === on ? "is-on" : undefined} onClick={() => void pick(p)}><span>{p.label}</span><small>{pathOf(p)}</small></button></li>)}</ul>
          {!found.length && <p className="s2-note">Tidak ketemu. Coba kata lain, misalnya nama bendanya.</p>}
        </div>
      </dialog>
    </>
  );
}
