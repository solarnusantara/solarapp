// The "?" window with every key and command.
import { useEffect, useRef, useState } from "react";
import { Keyboard, X } from "lucide-react";
import { cadLetters, setCadLetters } from "./draw/typing";
import { findKeys } from "./shortcuts";

export function KeyList() {
  const box = useRef<HTMLDialogElement>(null), [text, setText] = useState(""), found = findKeys(text), [cad, setCad] = useState(cadLetters);
  const open = () => { if (box.current?.open) return; setText(""); box.current?.showModal(); };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]") || (e.target as HTMLElement).closest?.("input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault(); open();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  return (
    <>
      <button type="button" className="s2-icon s2-keys-open" onClick={open} aria-label="Semua shortcut" title="Semua shortcut (?)"><Keyboard size={16} aria-hidden="true" /></button>
      <dialog ref={box} className="s2-find-box s2-keys" aria-label="Semua shortcut" onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <header><input className="s2-input" autoFocus value={text} placeholder="Cari: offset, ukur, TR ..." aria-label="Cari shortcut" autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} />
            <button type="button" className="s2-icon" aria-label="Tutup" onClick={() => box.current?.close()}><X size={16} /></button></header>
          <p className="s2-note">Perintah diketik langsung di Layout, seperti di AutoCAD. Contoh: TR lalu Enter. Selama panel Gambar terbuka, M, H, F, R, P dan W juga dibaca sebagai perintah.</p>
          <label className="s2-keys-cad"><input type="checkbox" checked={cad} onChange={(e) => { setCadLetters(e.target.checked); setCad(e.target.checked); }} />Selalu baca huruf sebagai perintah AutoCAD</label>
          <div className="s2-keys-list">{found.map((s) => <section key={s.title}><h3>{s.title}</h3><dl>{s.rows.map((r) => <div key={r.keys + r.what}><dt><kbd>{r.keys}</kbd></dt><dd>{r.what}</dd></div>)}</dl></section>)}</div>
          {!found.length && <p className="s2-note">Tidak ketemu. Coba kata lain, misalnya nama bendanya.</p>}
        </div>
      </dialog>
    </>
  );
}
