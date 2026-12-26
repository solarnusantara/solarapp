import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Camera, MessageSquarePlus } from "lucide-react";
import { getCurrentUser } from "../api";
import { useProjectRole } from "./account";
import { A3 } from "./cad/frame";
import { fileUrl } from "./files";
import { storePicture } from "./photos";
import { MAX_PHOTOS, MAX_TEXT, OUTCOME, sketchOf, areaOf, cloudPath, isOpen, numbered, redlinesOf, type Area, type Numbered, type Redline } from "./redline";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

export const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
export const today = () => new Date().toLocaleDateString("sv-SE");

/** Comments of the project and the ways to change them. Nothing is thrown away: every step is kept. */
export function useRedlines({ layout, session, project }: StudioData) {
  const [pen, setPen] = useState(false);
  const every = numbered(redlinesOf((layout as any)?.redlines)), me = getCurrentUser(), role = useProjectRole(), viewer = role === "viewer";
  const change = (id: string, next: (r: Redline | undefined) => Redline | undefined) => session?.patch((doc: any) => {
    const r = next(doc.redlines?.[id]);
    return r ? { ...doc, redlines: { ...doc.redlines, [id]: r } } : doc;
  }) ?? Promise.resolve(false);
  const who = () => ({ by: me.name, at: new Date().toISOString() });
  const logged = (r: Redline, text: string): Redline => ({ ...r, log: [...(r.log ?? []), { ...who(), text }] });
  return {
    /** Whether the next mark is a freehand stroke. */ pen, setPen,
    photoUrl: (id: string) => (project ? fileUrl(project.id, id) : ""),
    /** Stores a picture of the project; a comment then names it. */
    store: (file: File) => storePicture(project!.id, file),
    attach: (id: string, photo: string) => change(id, (r) => r && logged({ ...r, photos: [...(r.photos ?? []), photo].slice(0, MAX_PHOTOS) }, "Foto ditambahkan")),
    all: every.filter((r) => !r.deleted), removed: every.filter((r) => r.deleted), canWrite: !!session,
    /** A viewer may comment and reply; closing is for those who draw. */
    canClose: !!session && !viewer, canDelete: (r: Redline) => !!session && (r.by === me.name || role === "owner" || role === "admin"),
    add: (sheet: string, drawn: Area, text: string, bound?: { issue: string; rev: string } | null, photos: string[] = []) => {
      const w = who(), [x0, y0, x1, y1, ...ink] = drawn as number[], area = (ink.length ? [x0, y0, x1, y1] : drawn) as Area;
      return change(crypto.randomUUID(), () => ({ sheet, area, text, by: w.by, at: w.at, ...bound, ...(ink.length && { ink }), ...(photos.length && { photos }) }));
    },
    reply: (id: string, text: string) => change(id, (r) => r && { ...r, replies: [...(r.replies ?? []), { ...who(), text }] }),
    assign: (id: string, assignee: string, due: string) => change(id, (r) => { if (!r) return r; const { assignee: _a, due: _d, ...rest } = r; return logged({ ...rest, ...(assignee && { assignee }), ...(due && { due }) }, assignee || due ? `Ditugaskan ke ${assignee || "belum ada"}${due ? `, batas ${due}` : ""}` : "Penugasan dihapus"); }),
    answer: (id: string, outcome: NonNullable<Redline["outcome"]>, answer: string) => { const w = who(); return change(id, (r) => r && logged({ ...r, outcome, answer, answeredBy: w.by, answeredAt: w.at }, `${OUTCOME[outcome]}${answer ? `: ${answer}` : ""}`)); },
    reopen: (id: string) => change(id, (r) => { if (!r) return r; const { outcome: _o, answer: _a, answeredBy: _b, answeredAt: _c, ...open } = r; return logged(open, "Dibuka lagi"); }),
    remove: (id: string) => change(id, (r) => r && logged({ ...r, deleted: who() }, "Dihapus")),
  };
}
export type RedlineStore = ReturnType<typeof useRedlines>;

/** The marks over one sheet, in millimetres of paper. While `drawing`, a click places a pin and a drag draws a cloud. */
export function RedlineLayer({ items, draft, drawing, active, onArea, onPick, pen }: { items: Numbered[]; draft: Area | null; drawing: boolean; active: string | null; onArea: (a: Area) => void; onPick: (id: string) => void; pen?: boolean }) {
  const svg = useRef<SVGSVGElement>(null), from = useRef<[number, number] | null>(null), [live, setLive] = useState<Area | null>(null);
  const at = (e: PointerEvent): [number, number] => { const b = svg.current!.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * A3.w, ((e.clientY - b.top) / b.height) * A3.h]; };
  const stroke = useRef<Array<[number, number]>>([]), [trail, setTrail] = useState<Array<[number, number]>>([]);
  const path = (v: number[]) => `M${Array.from({ length: v.length / 2 }, (_, i) => `${v[2 * i]} ${v[2 * i + 1]}`).join("L")}`;
  const mark = (key: string, a: Area, label: string, cls: string, pick?: () => void, ink?: number[]) => (
    <g key={key} className={`rl-mark ${cls}`} onClick={pick}>
      {ink ? <path d={path(ink)} /> : a.length === 4 && <path d={cloudPath(a)} />}
      <circle cx={a[0]} cy={a[1]} r={3.4} /><text x={a[0]} y={a[1] + 1.3}>{label}</text>
    </g>
  );
  return (
    <svg ref={svg} className={`rl-layer ${drawing ? "is-drawing" : ""}`} viewBox={`0 0 ${A3.w} ${A3.h}`} aria-label="Komentar pada lembar"
      onPointerDown={(e) => { if (!drawing || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); if (pen) { stroke.current = [at(e)]; setTrail(stroke.current); return; } from.current = at(e); setLive(areaOf(from.current, from.current, A3)); }}
      onPointerMove={(e) => { if (stroke.current.length) { stroke.current = [...stroke.current, at(e)]; setTrail(stroke.current); return; } if (from.current) setLive(areaOf(from.current, at(e), A3)); }}
      onPointerCancel={() => { from.current = null; stroke.current = []; setLive(null); setTrail([]); }}
      onPointerUp={(e) => { if (stroke.current.length) { const made = sketchOf([...stroke.current, at(e)], A3); stroke.current = []; setTrail([]); if (made) onArea(made as unknown as Area); return; } if (!from.current) return; const a = areaOf(from.current, at(e), A3); from.current = null; setLive(null); onArea(a); }}>
      {items.map((r) => mark(r.id, r.area, String(r.n), `${r.outcome ? "is-closed" : ""} ${r.id === active ? "is-active" : ""}`, () => onPick(r.id), r.ink))}
      {trail.length > 1 && <g className="rl-mark is-active"><path d={path(trail.flat())} /></g>}
      {(live ?? draft) && (() => { const d = (live ?? draft) as number[]; return d.length > 4 ? mark("draft", d.slice(0, 4) as Area, "+", "is-active", undefined, d.slice(4)) : mark("draft", d as Area, "+", "is-active"); })()}
    </svg>
  );
}

export function RedlinePanel({ store, sheet, sheets, draft, drawing, active, setDrawing, setDraft, setActive, openSheet, bound, ask }: {
  store: RedlineStore; sheet: string; sheets: ReadonlyMap<string, string>; draft: Area | null; drawing: boolean; active: string | null;
  setDrawing: (on: boolean) => void; setDraft: (a: Area | null) => void; setActive: (id: string | null) => void; openSheet: (id: string) => void;
  /** The issued revision on screen, so a new comment stays with it. */ bound?: { issue: string; rev: string } | null;
  /** Turns a comment into a question to the office. */ ask?: (c: Numbered) => void;
}) {
  const [files, setFiles] = useState<File[]>([]), [text, setText] = useState(""), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (draft) box.current?.focus(); }, [draft]);
  const run = async (work: Promise<boolean>, then?: () => void) => { setBusy(true); const ok = await work.catch(() => false); setBusy(false); setNote(ok ? null : "Belum tersimpan. Periksa koneksi atau izin akun ini, lalu coba lagi."); if (ok) then?.(); };
  const here = store.all.filter((r) => r.sheet === sheet), elsewhere = store.all.filter((r) => r.sheet !== sheet && isOpen(r));
  if (!store.canWrite && !store.all.length) return null;
  const names = [...new Set(store.all.flatMap((r) => [r.by, r.assignee ?? ""]).filter(Boolean))];
  return (
    <Section title="Komentar pada gambar" end={here.length ? <span className="s2-note">{here.filter(isOpen).length} terbuka</span> : undefined}>
      {store.canWrite && !draft && <button type="button" className="s2-btn is-wide" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}><MessageSquarePlus size={14} aria-hidden="true" />{drawing ? "Batal" : "Tandai dan beri komentar"}</button>}
      {drawing && !draft && <>
        <div className="gb-tabs" role="group" aria-label="Cara menandai">{([false, true] as const).map((v) => <button type="button" key={String(v)} className={store.pen === v ? "is-on" : undefined} aria-pressed={store.pen === v} onClick={() => store.setPen(v)}>{v ? "Coretan bebas" : "Titik atau kotak"}</button>)}</div>
        <p className="s2-note" role="status">{store.pen ? "Gores langsung di lembar dengan jari atau tetikus." : "Klik satu titik, atau tarik kotak di sekitar bagian yang perlu diubah."}</p>
      </>}
      {draft && <form className="rl-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void run((async () => store.add(sheet, draft, text.trim(), bound, await Promise.all(files.map(store.store))))(), () => { setText(""); setFiles([]); setDraft(null); setDrawing(false); }); }}>
        <label className="s2-field">Yang perlu diubah<textarea ref={box} className="s2-input" rows={3} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="s2-btn"><Camera size={14} aria-hidden="true" />{files.length ? `${files.length} foto dipilih` : "Foto lapangan"}<input type="file" accept="image/*" multiple hidden onChange={(e) => setFiles([...(e.target.files ?? [])].slice(0, MAX_PHOTOS))} /></label>
        <button type="submit" className="s2-btn is-primary" disabled={busy || !text.trim()}>Simpan komentar</button> <button type="button" className="s2-link" onClick={() => { setDraft(null); setDrawing(false); }}>Batal</button>
      </form>}
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
      <datalist id="rl-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      {here.map((r) => <Comment key={r.id} r={r} on={r.id === active} busy={busy} store={store} toggle={() => setActive(r.id === active ? null : r.id)} run={run} ask={ask} />)}
      {elsewhere.length > 0 && <p className="s2-note">Terbuka di lembar lain: {[...new Set(elsewhere.map((r) => r.sheet))].map((id) => sheets.has(id)
        ? <button key={id} type="button" className="s2-link" onClick={() => openSheet(id)}>{sheets.get(id)} </button>
        : <span key={id}>lembar yang sudah tidak ada ({elsewhere.filter((r) => r.sheet === id).map((r) => `${r.n}. ${r.text}`).join("; ")}) </span>)}</p>}
    </Section>
  );
}

function Comment({ r, on, busy, store, toggle, run, ask }: { r: Numbered; on: boolean; busy: boolean; store: RedlineStore; toggle: () => void; run: (w: Promise<boolean>, then?: () => void) => void; ask?: (c: Numbered) => void }) {
  const [reply, setReply] = useState(""), [who, setWho] = useState(r.assignee ?? ""), [due, setDue] = useState(r.due ?? "");
  useEffect(() => { setWho(r.assignee ?? ""); setDue(r.due ?? ""); }, [r.assignee, r.due]);
  const late = isOpen(r) && !!r.due && r.due < today(), t = reply.trim();
  return (
    <article className={`rl-item ${on ? "is-on" : ""}`}>
      <button type="button" onClick={toggle} aria-expanded={on}><b>{r.n}</b><span>{r.text}</span></button>
      <small>{[r.by, when(r.at), r.rev ? `revisi ${r.rev}` : "draf"].filter(Boolean).join(", ")}{r.outcome ? `. ${OUTCOME[r.outcome]} oleh ${r.answeredBy}${r.answer ? `: ${r.answer}` : ""}` : ""}</small>
      {(r.assignee || r.due) && <small className={late ? "s2-note is-error" : undefined}>Ditugaskan ke {r.assignee || "belum ada"}{r.due ? `, batas ${r.due}` : ""}{late ? ", lewat batas" : ""}</small>}
      {!!r.photos?.length && <div className="ab-photos">{r.photos.map((p) => <a key={p} href={store.photoUrl(p)} target="_blank" rel="noreferrer"><img src={store.photoUrl(p)} alt={`Foto komentar ${r.n}`} /></a>)}</div>}
      {r.replies?.map((x, i) => <p key={i} className="rl-reply"><b>{x.by}</b> {x.text} <small>{when(x.at)}</small></p>)}
      {on && store.canWrite && <>
        <label className="s2-field">{r.outcome ? "Balasan" : "Balasan atau jawaban"}<input className="s2-input" value={reply} maxLength={MAX_TEXT} onChange={(e) => setReply(e.target.value)} /></label>
        <div className="rl-acts">
          <button type="button" className="s2-btn" disabled={busy || !t} onClick={() => run(store.reply(r.id, t), () => setReply(""))}>Kirim balasan</button>
          {(r.photos?.length ?? 0) < MAX_PHOTOS && <label className="s2-btn"><Camera size={14} aria-hidden="true" />Foto<input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run((async () => store.attach(r.id, await store.store(f)))()); }} /></label>}
          {store.canClose && (r.outcome
            ? <button type="button" className="s2-btn" disabled={busy} onClick={() => run(store.reopen(r.id))}>Buka lagi</button>
            : <><button type="button" className="s2-btn is-primary" disabled={busy} onClick={() => run(store.answer(r.id, "done", t), () => setReply(""))}>Sudah diikuti</button>
              <button type="button" className="s2-btn" disabled={busy || !t} title={t ? undefined : "Tulis alasannya dulu"} onClick={() => run(store.answer(r.id, "rejected", t), () => setReply(""))}>Tidak diikuti</button></>)}
        </div>
        {!r.outcome && <div className="rl-assign">
          <label className="s2-field">Ditugaskan ke<input className="s2-input" list="rl-names" value={who} maxLength={120} onChange={(e) => setWho(e.target.value)} /></label>
          <label className="s2-field">Batas<input className="s2-input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <button type="button" className="s2-btn" disabled={busy || (who.trim() === (r.assignee ?? "") && due === (r.due ?? ""))} onClick={() => run(store.assign(r.id, who.trim(), due))}>Simpan tugas</button>
        </div>}
        <div className="rl-acts">
          {ask && <button type="button" className="s2-link" onClick={() => ask(r)}>Jadikan pertanyaan ke kantor</button>}
          {store.canDelete(r) && <button type="button" className="s2-link" disabled={busy} onClick={() => { if (window.confirm(`Hapus komentar ${r.n}? Riwayatnya tetap disimpan.`)) run(store.remove(r.id)); }}>Hapus</button>}
        </div>
        {!!r.log?.length && <details><summary className="s2-note">Riwayat</summary>{r.log.map((x, i) => <p key={i} className="s2-note">{when(x.at)}, {x.by}: {x.text}</p>)}</details>}
      </>}
    </article>
  );
}
