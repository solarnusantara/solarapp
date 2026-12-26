import { useMemo, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { getCurrentUser } from "../../api";
import { useBrand, useProjectRole } from "../account";
import { freeze } from "../asBuilt";
import { drawingSet, type DrawingSet } from "../cad/set";
import { num } from "../format";
import { fileUrl, putFile } from "../files";
import type { ModuleId } from "../steps";
import { projectStrings } from "../stringTest";
import { useRedlines } from "../SheetComments";
import type { StudioData } from "../useStudioData";
import { GATED, blockerLines, blockersOf, mayOverride, studyOf } from "./gate";
import { MissingList } from "./MissingList";
import { ISSUE_STATUS, cloudsOf, issuesOf, type IssueStatus } from "./model";
import { publish, withPublished, type Appendix } from "./publish";
import { codeFor, planIssue, reader } from "./store";
import "./issue.css";

export function projectReader(project: string) {
  return reader(async (file) => {
    const r = await fetch(fileUrl(project, file), { credentials: "same-origin" }).catch(() => null);
    if (!r?.ok || r.redirected) throw new Error("Lembar yang diterbitkan tidak terbaca dari server. Periksa koneksi, lalu coba lagi.");
    return r.text();
  });
}

export default function IssueForm({ data, go, set, openSheet, fixed, appendix, done }: {
  data: StudioData; go: (m: ModuleId) => void; set: DrawingSet; openSheet?: (id: string) => void;
  fixed?: IssueStatus; appendix?: Appendix; done?: (id: string) => void;
}) {
  const { layout, project, session, design } = data, owner = useBrand()?.name, user = getCurrentUser(), role = useProjectRole(), comments = useRedlines(data);
  const all = issuesOf(layout);
  const [status, setStatus] = useState<IssueStatus>(fixed ?? "review"), [code, setCode] = useState(""), [reason, setReason] = useState(""), [auto, setAuto] = useState(true);
  const [force, setForce] = useState(false), [why, setWhy] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const plan = useMemo(() => planIssue(set.sheets, all, status), [set, status, all.length]);
  const blockers = GATED.has(status) ? blockersOf(set, comments.all, design.solution?.validations ?? design.micro?.checks ?? [], studyOf(layout)) : null, lines = blockers ? blockerLines(blockers) : [];
  const stopped = lines.length > 0 && !(force && why.trim() && mayOverride(role)), next = codeFor(all, status, code);
  const nothing = !plan.changed.length && !appendix, taken = all.some((i) => i.code === next);
  const openNo = openSheet && ((no: string) => { const s = set.sheets.find((x) => x.no === no); if (s) openSheet(s.id); });
  // A greyed button says what it waits for.
  const waits = !session ? "Proyek ini belum bisa disimpan dari akun atau koneksi ini." : nothing ? "Ubah desain dulu, lalu terbitkan." : taken ? "Ganti kode revisi." : [!reason.trim() && "isi alasan terbit", stopped && "selesaikan yang menahan di atas"].filter(Boolean).join(" dan ");
  const running = useRef(false);

  const go_ = async () => {
    if (running.current || !session || !project || !layout) return;
    running.current = true; setBusy(true); setNote({ text: "Membekukan lembar" });
    try {
      let clouds: Record<string, unknown> | undefined;
      const issue = await publish({
        layout, read: projectReader(project.id), clouds: auto, frozen: freeze(design, layout, projectStrings(design, layout)),
        draw: (l) => { const s = drawingSet({ design, layout: l, project, energy: !!data.energy, owner }); clouds = (l as any).revClouds; return s; },
        draft: { status, code: next, by: user.name, reason: reason.trim(), ...(lines.length && { override: { by: user.name, at: new Date().toISOString(), reason: why.trim(), blockers: lines.slice(0, 60).map((x) => x.slice(0, 300)) } }) },
        put: (id, body) => putFile(project.id, id, body),
        ...(appendix && { appendix: { ...appendix, project: project.name, client: project.client_name || "", capacity: `${num(design.dcKwp, 2)} kWp DC, ${num(design.modules)} modul`, owner } }),
      });
      const fresh = Object.fromEntries(Object.entries(clouds ?? {}).filter(([id]) => !cloudsOf(layout).some((c) => c.id === id)));
      if (!(await session.patch((doc: any) => withPublished(doc, issue, fresh)))) throw new Error("Belum tersimpan. Periksa koneksi atau izin akun ini, lalu coba lagi.");
      setNote({ text: `Revisi ${issue.code} terbit.` }); setReason(""); setCode(""); setForce(false); setWhy(""); done?.(issue.id);
    } catch (e) { setNote({ text: (e as Error).message, bad: true }); }
    running.current = false; setBusy(false);
  };

  return (
    <form className="iv-form" onSubmit={(e) => { e.preventDefault(); void go_(); }}>
      {!fixed && <label className="s2-field">Terbit untuk
        <select className="s2-select" value={status} onChange={(e) => { setStatus(e.target.value as IssueStatus); setForce(false); }}>{(["review", "approval", "construction"] as const).map((s) => <option key={s} value={s}>{ISSUE_STATUS[s]}</option>)}</select></label>}
      <label className="s2-field">Kode revisi<input className="s2-input" value={code} maxLength={4} placeholder={codeFor(all, status, "")} onChange={(e) => setCode(e.target.value)} /></label>
      <label className="s2-field">Alasan terbit, tercetak di kop<input className="s2-input" value={reason} maxLength={120} required onChange={(e) => setReason(e.target.value)} /></label>
      {all.length > 0 && <label className="s2-check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Beri awan revisi di bagian yang berubah</label>}
      <p className="s2-note" role="status">{nothing ? `Tidak ada yang berubah sejak revisi ${all.at(-1)?.code}.` : `${num(plan.changed.length)} dari ${num(set.sheets.length)} lembar mendapat revisi ${next}.${plan.kept.size ? ` ${num(plan.kept.size)} lembar tidak berubah dan memakai revisi lamanya.` : ""}`}</p>
      {taken && <p className="s2-note is-error" role="alert">Revisi {next} sudah ada.</p>}
      {blockers && lines.length > 0 && <div className="iv-block">
        <b>{num(lines.length)} hal menahan terbit {ISSUE_STATUS[status].toLowerCase()}</b>
        <ul>{blockers.comments.map((c) => <li key={c.id}>Komentar {c.n} masih terbuka: {c.text}{openSheet && set.sheets.some((s) => s.id === c.sheet) && <> <button type="button" className="s2-link" onClick={() => openSheet(c.sheet)}>Buka</button></>}</li>)}
          {[...blockers.failed, ...blockers.blocked].map((t) => <li key={t}>{t}</li>)}</ul>
        <MissingList gaps={blockers.gaps} go={go} openNo={openNo} />
        {mayOverride(role) ? <>
          <label className="s2-check"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />Tetap terbitkan, atas tanggung jawab saya</label>
          {force && <label className="s2-field">Alasan tetap terbit, tersimpan di riwayat<textarea className="s2-input" rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} /></label>}
        </> : <p className="s2-note">Selesaikan dulu. Hanya pemilik atau admin yang bisa tetap menerbitkan.</p>}
      </div>}
      {blockers && (studyOf(layout) || blockers.later.length > 0) && <>
        <label className="s2-check"><input type="checkbox" checked={studyOf(layout)} disabled={!session} onChange={(e) => { const on = e.target.checked; void session?.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, studyInScope: on } })); }} />Kajian PLN termasuk lingkup pekerjaan ini</label>
        {blockers.later.length > 0 && <details><summary className="s2-note">{num(blockers.later.length)} hal hanya untuk permohonan ke PLN, tidak menahan</summary><MissingList gaps={blockers.later} go={go} openNo={openNo} /></details>}
      </>}
      <button type="submit" className="s2-btn is-primary" disabled={busy || !session || stopped || nothing || taken || !reason.trim()}><Lock size={14} aria-hidden="true" />{busy ? "Membekukan" : `Terbitkan revisi ${next}`}</button>
      {!busy && waits && <p className="s2-note">Belum bisa diterbitkan: {waits}{/[.]$/.test(waits) ? "" : "."}</p>}
      {note && <p className={`s2-note ${note.bad ? "is-error" : ""}`} role={note.bad ? "alert" : "status"}>{note.text}</p>}
    </form>
  );
}
