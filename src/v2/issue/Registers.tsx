import { useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { getCurrentUser } from "../../api";
import { useProjectRole } from "../account";
import { download } from "../download";
import { today, useRedlines, when } from "../SheetComments";
import { isOpen, type Numbered } from "../redline";
import { Screen, Section, Table, Title } from "../ui";
import type { StudioData } from "../useStudioData";
import { RFI_STATUS, commentsCsv, nextRfi, overdue, rfiBall, rfiCsv, rfiNo, rfiStatus, rfisOf, statusOf, type Rfi } from "./register";
import "./issue.css";

type Sheets = ReadonlyMap<string, string>;
export interface Ask { subject: string; question: string; sheet: string }

export function CommentRegister({ data, sheets, openSheet, switcher }: { data: StudioData; sheets: Sheets; openSheet: (id: string, comment: string) => void; switcher: ReactNode }) {
  const store = useRedlines(data), name = data.project?.name ?? "Proyek";
  const [state, setState] = useState("open"), [sheet, setSheet] = useState(""), [person, setPerson] = useState("");
  const no = (id: string) => sheets.get(id) ?? "Lembar lama";
  const people = [...new Set(store.all.flatMap((c) => [c.by, c.assignee ?? ""]).filter(Boolean))];
  const rows = store.all.filter((c) => (state === "all" || (state === "open" ? isOpen(c) : state === "late" ? overdue(c, today()) : !isOpen(c)))
    && (!sheet || c.sheet === sheet) && (!person || c.assignee === person || c.by === person));
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Saringan">
        {switcher}
        <label className="s2-field">Status<select className="s2-select" value={state} onChange={(e) => setState(e.target.value)}><option value="open">Terbuka</option><option value="late">Lewat batas</option><option value="closed">Selesai</option><option value="all">Semua</option></select></label>
        <label className="s2-field">Lembar<select className="s2-select" value={sheet} onChange={(e) => setSheet(e.target.value)}><option value="">Semua</option>{[...new Set(store.all.map((c) => c.sheet))].map((id) => <option key={id} value={id}>{no(id)}</option>)}</select></label>
        <label className="s2-field">Orang<select className="s2-select" value={person} onChange={(e) => setPerson(e.target.value)}><option value="">Semua</option>{people.map((p) => <option key={p}>{p}</option>)}</select></label>
      </aside>
      <Screen label="Daftar komentar">
        <Title sub={`${store.all.filter(isOpen).length} terbuka dari ${store.all.length} komentar.`} end={<button type="button" className="s2-btn" disabled={!rows.length} onClick={() => download(`Komentar ${name}.csv`, commentsCsv(rows, no))}><Download size={14} aria-hidden="true" />CSV</button>}>Komentar</Title>
        <Table<Numbered> label="Komentar" empty="Tidak ada komentar di saringan ini." rowKey={(c) => c.id} rows={rows} cols={[
          { head: "No", cell: (c) => c.n, width: "48px" },
          { head: "Lembar", cell: (c) => (sheets.has(c.sheet) ? <button type="button" className="s2-link" onClick={() => openSheet(c.sheet, c.id)}>{no(c.sheet)}</button> : no(c.sheet)) },
          { head: "Revisi", cell: (c) => c.rev || "Draf" },
          { head: "Komentar", cell: (c) => (sheets.has(c.sheet) ? <button type="button" className="s2-link iv-thread" aria-label={`Buka utas komentar ${c.n}`} onClick={() => openSheet(c.sheet, c.id)}>{c.text}{c.replies?.length ? ` (${c.replies.length} balasan)` : ""}</button> : c.text) },
          { head: "Oleh", cell: (c) => `${c.by}, ${when(c.at)}` },
          { head: "Ditugaskan", cell: (c) => <span className={overdue(c, today()) ? "s2-note is-error" : undefined}>{[c.assignee, c.due].filter(Boolean).join(", ") || "-"}</span> },
          { head: "Status", cell: (c) => `${statusOf(c)}${c.answer ? `: ${c.answer}` : ""}` },
        ]} />
        {store.removed.length > 0 && <details><summary className="s2-note">{store.removed.length} komentar dihapus</summary>{store.removed.map((c) => <p key={c.id} className="s2-note">{c.n}. {c.text} (dihapus {c.deleted!.by}, {when(c.deleted!.at)})</p>)}</details>}
      </Screen>
    </div>
  );
}

export function RfiRegister({ data, sheets, ask, switcher }: { data: StudioData; sheets: Sheets; ask: Ask | null; switcher: ReactNode }) {
  const list = rfisOf(data.layout), me = getCurrentUser(), name = data.project?.name ?? "Proyek", canClose = useProjectRole() !== "viewer";
  const [form, setForm] = useState({ subject: ask?.subject ?? "", question: ask?.question ?? "", sheet: ask?.sheet ?? "", to: "", due: "", impact: "" });
  const [answers, setAnswers] = useState<Record<string, string>>({}), [note, setNote] = useState<string | null>(null);
  const no = (id: string) => sheets.get(id) ?? "Lembar lama";
  const save = async (f: (doc: any) => any) => { const ok = (await data.session?.patch(f)) ?? false; setNote(ok ? null : "Belum tersimpan. Periksa koneksi atau izin akun ini."); return ok; };
  const change = (id: string, p: Partial<Rfi>) => save((doc) => { const r = doc.rfis?.[id]; return r && !r.closedAt ? { ...doc, rfis: { ...doc.rfis, [id]: { ...r, ...p } } } : doc; });
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));
  const add = async () => {
    const ok = await save((doc) => ({ ...doc, rfis: { ...doc.rfis, [crypto.randomUUID()]: { ...form, subject: form.subject.trim(), question: form.question.trim(), to: form.to.trim(), no: nextRfi(Object.values(doc.rfis ?? {}) as Rfi[]), by: me.name, at: new Date().toISOString() } } }));
    if (ok) setForm({ subject: "", question: "", sheet: "", to: "", due: "", impact: "" });
  };
  const side = data.session && (
    <Section title="Pertanyaan baru">
      <form className="rl-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <label className="s2-field">Perihal<input className="s2-input" required maxLength={120} value={form.subject} onChange={(e) => set({ subject: e.target.value })} /></label>
        <label className="s2-field">Pertanyaan<textarea className="s2-input" required rows={4} maxLength={1000} value={form.question} onChange={(e) => set({ question: e.target.value })} /></label>
        <label className="s2-field">Lembar<select className="s2-select" value={form.sheet} onChange={(e) => set({ sheet: e.target.value })}><option value="">Tidak terkait lembar</option>{[...sheets].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        <label className="s2-field">Ditujukan ke<input className="s2-input" required maxLength={120} value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="s2-field">Batas jawab<input className="s2-input" type="date" value={form.due} onChange={(e) => set({ due: e.target.value })} /></label>
        <label className="s2-field">Dampak biaya atau jadwal<input className="s2-input" maxLength={200} value={form.impact} onChange={(e) => set({ impact: e.target.value })} /></label>
        <button type="submit" className="s2-btn is-primary is-wide" disabled={!form.subject.trim() || !form.question.trim() || !form.to.trim()}>Ajukan</button>
      </form>
    </Section>
  );
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Tampilan gambar">{switcher}</aside>
      <Screen label="Pertanyaan ke kantor" side={side || undefined}>
        <Title sub={`${list.filter((r) => rfiStatus(r) !== "closed").length} masih berjalan.`} end={<button type="button" className="s2-btn" disabled={!list.length} onClick={() => download(`Pertanyaan ${name}.csv`, rfiCsv(list, no))}><Download size={14} aria-hidden="true" />CSV</button>}>Pertanyaan ke kantor</Title>
        {note && <p className="s2-note is-error" role="alert">{note}</p>}
        {!list.length && <p className="s2-note">Belum ada pertanyaan. Pertanyaan dari lapangan atau dari komentar gambar muncul di sini dengan nomornya.</p>}
        <ul className="s2-checks">{[...list].reverse().map((r) => {
          const s = rfiStatus(r), ball = rfiBall(r), t = (answers[r.id] ?? "").trim(), late = s === "open" && !!r.due && r.due < today();
          return (
            <li key={r.id}>
              <b>{rfiNo(r.no)}, {r.subject}</b>
              <small>{RFI_STATUS[s]}{ball ? `, giliran ${ball}` : ""}{r.due ? `, batas ${r.due}` : ""}{late ? " (lewat)" : ""}{r.sheet ? `, lembar ${no(r.sheet)}` : ""}{r.impact ? `. Dampak: ${r.impact}` : ""}</small>
              <span>{r.question}</span><small>{r.by}, {when(r.at)}</small>
              {r.answer && <p className="rl-reply">{r.answer} <small>{r.answeredBy}, {when(r.answeredAt!)}</small></p>}
              {r.closedAt ? <small>Ditutup {r.closedBy}, {when(r.closedAt)}</small> : data.session && <div className="rl-form">
                <label className="s2-field">Jawaban<textarea className="s2-input" rows={2} maxLength={1000} value={answers[r.id] ?? ""} onChange={(e) => setAnswers((a) => ({ ...a, [r.id]: e.target.value }))} /></label>
                <div className="rl-acts">
                  <button type="button" className="s2-btn" disabled={!t} onClick={() => void change(r.id, { answer: t, answeredBy: me.name, answeredAt: new Date().toISOString() }).then((ok) => ok && setAnswers((a) => ({ ...a, [r.id]: "" })))}>Simpan jawaban</button>
                  {canClose && <button type="button" className="s2-btn" disabled={!r.answer} title={r.answer ? undefined : "Belum ada jawaban"} onClick={() => void change(r.id, { closedBy: me.name, closedAt: new Date().toISOString() })}>Tutup, jawaban resmi</button>}
                </div>
              </div>}
            </li>);
        })}</ul>
      </Screen>
    </div>
  );
}
