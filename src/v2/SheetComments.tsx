import { useEffect, useRef, useState, type PointerEvent } from "react";
import { MessageSquarePlus } from "lucide-react";
import { getCurrentUser } from "../api";
import { A3 } from "./cad/frame";
import { MAX_TEXT, OUTCOME, areaOf, cloudPath, numbered, redlinesOf, type Area, type Numbered, type Redline } from "./redline";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

/** Comments of the project and the ways to change them. */
export function useRedlines({ layout, session }: StudioData) {
  const all = numbered(redlinesOf((layout as any)?.redlines));
  const change = (id: string, next: (r: Redline | undefined) => Redline | undefined) => session?.patch((doc: any) => {
    const redlines = { ...doc.redlines }, r = next(redlines[id]);
    if (r) redlines[id] = r; else delete redlines[id];
    return { ...doc, redlines };
  }) ?? Promise.resolve(false);
  const who = () => ({ name: getCurrentUser().name, at: new Date().toISOString() });
  return {
    all, canWrite: !!session,
    add: (sheet: string, area: Area, text: string) => { const w = who(); return change(crypto.randomUUID(), () => ({ sheet, area, text, by: w.name, at: w.at })); },
    answer: (id: string, outcome: NonNullable<Redline["outcome"]>, answer: string) => { const w = who(); return change(id, (r) => r && { ...r, outcome, answer, answeredBy: w.name, answeredAt: w.at }); },
    reopen: (id: string) => change(id, (r) => { if (!r) return r; const { outcome: _o, answer: _a, answeredBy: _b, answeredAt: _c, ...open } = r; return open; }),
    remove: (id: string) => change(id, () => undefined),
  };
}
export type RedlineStore = ReturnType<typeof useRedlines>;

/** The marks over one sheet, in millimetres of paper. While `drawing`, a click places a pin and a drag draws a cloud. */
export function RedlineLayer({ items, draft, drawing, active, onArea, onPick }: { items: Numbered[]; draft: Area | null; drawing: boolean; active: string | null; onArea: (a: Area) => void; onPick: (id: string) => void }) {
  const svg = useRef<SVGSVGElement>(null), from = useRef<[number, number] | null>(null), [live, setLive] = useState<Area | null>(null);
  const at = (e: PointerEvent): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * A3.w, ((e.clientY - b.top) / b.height) * A3.h]; };
  const mark = (key: string, a: Area, label: string, cls: string, pick?: () => void) => (
    <g key={key} className={`rl-mark ${cls}`} onClick={pick}>
      {a.length === 4 && <path d={cloudPath(a)} />}
      <circle cx={a[0]} cy={a[1]} r={3.4} /><text x={a[0]} y={a[1] + 1.3}>{label}</text>
    </g>
  );
  return (
    <svg ref={svg} className={`rl-layer ${drawing ? "is-drawing" : ""}`} viewBox={`0 0 ${A3.w} ${A3.h}`} aria-label="Komentar pada lembar"
      onPointerDown={(e) => { if (!drawing || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); setLive(areaOf(from.current, from.current, A3)); }}
      onPointerMove={(e) => { if (from.current) setLive(areaOf(from.current, at(e), A3)); }}
      onPointerCancel={() => { from.current = null; setLive(null); }}
      onPointerUp={(e) => { if (!from.current) return; const a = areaOf(from.current, at(e), A3); from.current = null; setLive(null); onArea(a); }}>
      {items.map((r) => mark(r.id, r.area, String(r.n), `${r.outcome ? "is-closed" : ""} ${r.id === active ? "is-active" : ""}`, () => onPick(r.id)))}
      {(live ?? draft) && mark("draft", (live ?? draft)!, "+", "is-active")}
    </svg>
  );
}

export function RedlinePanel({ store, sheet, sheets, draft, drawing, active, setDrawing, setDraft, setActive, openSheet }: {
  store: RedlineStore; sheet: string; sheets: ReadonlyMap<string, string>; draft: Area | null; drawing: boolean; active: string | null;
  setDrawing: (on: boolean) => void; setDraft: (a: Area | null) => void; setActive: (id: string | null) => void; openSheet: (id: string) => void;
}) {
  const [text, setText] = useState(""), [reply, setReply] = useState(""), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (draft) box.current?.focus(); }, [draft]);
  useEffect(() => { setReply(""); }, [active]);
  const run = async (work: Promise<boolean>, then?: () => void) => { setBusy(true); const ok = await work.catch(() => false); setBusy(false); setNote(ok ? null : "Belum tersimpan. Periksa koneksi atau izin akun ini, lalu coba lagi."); if (ok) then?.(); };
  const here = store.all.filter((r) => r.sheet === sheet), elsewhere = store.all.filter((r) => r.sheet !== sheet && !r.outcome);
  if (!store.canWrite && !store.all.length) return null;
  return (
    <Section title="Komentar pada gambar" end={here.length ? <span className="s2-note">{here.filter((r) => !r.outcome).length} terbuka</span> : undefined}>
      {store.canWrite && !draft && <button type="button" className="s2-btn is-wide" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}><MessageSquarePlus size={14} aria-hidden="true" />{drawing ? "Batal" : "Tandai dan beri komentar"}</button>}
      {drawing && !draft && <p className="s2-note" role="status">Klik satu titik, atau tarik kotak di sekitar bagian yang perlu diubah.</p>}
      {draft && <form className="rl-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void run(store.add(sheet, draft, text.trim()), () => { setText(""); setDraft(null); setDrawing(false); }); }}>
        <label className="s2-field">Yang perlu diubah<textarea ref={box} className="s2-input" rows={3} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button type="submit" className="s2-btn is-primary" disabled={busy || !text.trim()}>Simpan komentar</button> <button type="button" className="s2-link" onClick={() => { setDraft(null); setDrawing(false); }}>Batal</button>
      </form>}
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
      {here.map((r) => (
        <article key={r.id} className={`rl-item ${r.id === active ? "is-on" : ""}`}>
          <button type="button" onClick={() => setActive(r.id === active ? null : r.id)} aria-expanded={r.id === active}><b>{r.n}</b><span>{r.text}</span></button>
          <small>{[r.by, when(r.at)].filter(Boolean).join(", ")}{r.outcome ? `. ${OUTCOME[r.outcome]} oleh ${r.answeredBy}${r.answer ? `: ${r.answer}` : ""}` : ""}</small>
          {r.id === active && store.canWrite && (r.outcome
            ? <button type="button" className="s2-link" disabled={busy} onClick={() => void run(store.reopen(r.id))}>Buka lagi</button>
            : <><label className="s2-field">Jawaban<input className="s2-input" value={reply} maxLength={MAX_TEXT} onChange={(e) => setReply(e.target.value)} /></label>
              <div className="rl-acts"><button type="button" className="s2-btn is-primary" disabled={busy} onClick={() => void run(store.answer(r.id, "done", reply.trim()))}>Sudah diikuti</button>
                <button type="button" className="s2-btn" disabled={busy || !reply.trim()} title={reply.trim() ? undefined : "Tulis alasannya dulu"} onClick={() => void run(store.answer(r.id, "rejected", reply.trim()))}>Tidak diikuti</button>
                <button type="button" className="s2-link" disabled={busy} onClick={() => { if (window.confirm(`Hapus komentar ${r.n}?`)) void run(store.remove(r.id)); }}>Hapus</button></div></>)}
        </article>
      ))}
      {elsewhere.length > 0 && <p className="s2-note">Terbuka di lembar lain: {[...new Set(elsewhere.map((r) => r.sheet))].map((id) => sheets.has(id)
        ? <button key={id} type="button" className="s2-link" onClick={() => openSheet(id)}>{sheets.get(id)} </button>
        : <span key={id}>lembar yang sudah tidak ada ({elsewhere.filter((r) => r.sheet === id).map((r) => `${r.n}. ${r.text}`).join("; ")}) </span>)}</p>}
    </Section>
  );
}
