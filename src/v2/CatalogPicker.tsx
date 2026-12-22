import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { fileKind, missing, powerText, rank, searchComponents } from "../catalogSearch";
import type { HelioKind } from "../helioCatalog";
import { useCatalogVersion } from "../pvDatabase";

const SHOWN = 60;

/** Type to find a module or inverter among everything in the catalogue; arrow keys and Enter work too. */
export default function CatalogPicker({ kind, value, label, onPick, children }: {
  kind: HelioKind; /** Name of the current choice; empty when there is none. */ value: string; label: string; onPick: (id: string) => void;
  /** Extra choices under the list. */
  children?: ReactNode;
}) {
  const version = useCatalogVersion(), list = useId(), root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [remote, setRemote] = useState<{ hits: Set<string>; more: boolean; state: "busy" | "ok" | "error" }>({ hits: new Set(), more: false, state: "ok" });
  useEffect(() => {
    if (!open || !q.trim()) { setRemote({ hits: new Set(), more: false, state: "ok" }); return; }
    const ac = new AbortController();
    setRemote((r) => ({ ...r, state: "busy" }));
    const t = setTimeout(() => searchComponents(kind, q.trim(), ac.signal).then(
      (r) => { if (!ac.signal.aborted) setRemote({ ...r, state: "ok" }); },
      () => { if (!ac.signal.aborted) setRemote({ hits: new Set(), more: false, state: "error" }); }), 180);
    return () => { clearTimeout(t); ac.abort(); };
  }, [open, q, kind]);
  const all = useMemo(() => (open ? rank(kind, q, remote.hits) : []), [open, kind, q, remote.hits, version]);
  const rows = all.slice(0, SHOWN), on = Math.min(at, rows.length - 1);
  useEffect(() => { root.current?.querySelector(".is-on")?.scrollIntoView({ block: "nearest" }); }, [on]);
  const close = () => { setOpen(false); setQ(""); setAt(0); };
  const pick = (i: number) => { const c = rows[i]; if (c && !missing(kind, c)) { onPick(c.id); close(); } };
  return (
    <div ref={root} className="s2-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <label className="s2-search"><Search size={14} aria-hidden="true" />
        <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={list} aria-autocomplete="list" aria-activedescendant={open && on >= 0 ? `${list}-${on}` : undefined}
          value={open ? q : value} placeholder={open && value ? value : "Ketik merek, model, atau daya"} onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={(e) => { setOpen(true); setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); if (open) setAt(Math.min(on + 1, rows.length - 1)); else setOpen(true); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(on - 1, 0)); }
            else if (e.key === "Enter" && open) { e.preventDefault(); pick(on); }
            else if (e.key === "Escape" && open) { e.stopPropagation(); close(); }
          }} /></label>
      {open && <>
        <div className="s2-list" role="listbox" id={list} aria-label={label}>
          {rows.map((c, i) => {
            const gap = missing(kind, c);
            return (
              <button type="button" role="option" tabIndex={-1} key={c.id} id={`${list}-${i}`} aria-selected={i === on} aria-disabled={!!gap} className={i === on ? "is-on" : ""} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
                <span><b>{c.model}</b><i>{powerText(c)}</i></span><small>{c.manufacturer}, {fileKind(c)}{gap ? `. ${gap}` : ""}</small>
              </button>
            );
          })}
        </div>
        <p className="s2-note" role="status">
          {remote.state === "error" ? "Katalog lengkap tidak terjangkau. Yang tampil hanya daftar bawaan." : remote.state === "busy" ? "Mencari" : !rows.length ? "Tidak ada yang cocok. Unggah berkas PAN atau OND di Katalog."
            : all.length > SHOWN || remote.more ? "Masih ada yang lain. Ketik lebih lengkap." : q.trim() ? `${rows.length} ditemukan` : "Ketik untuk mencari di seluruh katalog."}
        </p>
        {children && <div onClick={close}>{children}</div>}
      </>}
    </div>
  );
}
