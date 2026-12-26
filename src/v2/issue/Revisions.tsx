import type { RowChange } from "./tableDiff";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, GitCompare, Plus } from "lucide-react";
import { getCurrentUser } from "../../api";
import { changesOf, freeze, type Change } from "../asBuilt";
import Ents from "../cad/Ents";
import { PAPERS, type PaperName } from "../cad/paper";
import type { DrawingSet } from "../cad/set";
import { GROUPS, groupOf } from "../cad/manage";
import { download } from "../download";
import { PAPER_CSS, saveDwg, saveDxf } from "../DrawingsScreen";
import { sheetsPdf } from "../cad/pdf";
import { num } from "../format";
import { esc, printDocument } from "../print";
import { RedlineLayer, RedlinePanel, useRedlines, when } from "../SheetComments";
import type { Area } from "../redline";
import type { ModuleId } from "../steps";
import { projectStrings } from "../stringTest";
import { Empty, Screen, Section, Title, Table } from "../ui";
import type { StudioData } from "../useStudioData";
import IssueForm, { projectReader } from "./IssueForm";
import { cloudEnts, changedBoxes } from "./marks";
import { ISSUE_STATUS, cloudsOf, dayOf, issuesOf, lastOf, standing, type Issue } from "./model";
import { transmittalZip, transmittalsOf, trNo, type Transmittal } from "./register";
import { commentsOn, overlay, rowsPage, stamped, withComments, type Shown } from "./sheets";
import { sheetSig, type Reader } from "./store";

const STANDING = { berlaku: "berlaku", sebagian: "sebagian digantikan", digantikan: "digantikan" } as const;
const svg = (ents: Shown["ents"], paper?: PaperName) => {
  const { w, h } = PAPERS[paper ?? "A3"];
  return <svg className="dw" xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} role="img"><rect width={w} height={h} fill="#fff" /><Ents ents={ents} /></svg>;
};
const pdf = async (title: string, sheets: Shown[]) => download(`${title}.pdf`, await sheetsPdf(sheets, title), "application/pdf");

function useLoad<T>(load: (() => Promise<T>) | null, key: string): { value: T | null; error: string | null } {
  const [state, setState] = useState<{ key: string; value: T | null; error: string | null }>({ key: "", value: null, error: null });
  useEffect(() => {
    if (!load) return;
    let live = true;
    load().then((value) => live && setState({ key, value, error: null }), (e: Error) => live && setState({ key, value: null, error: e.message }));
    return () => { live = false; };
  }, [key]);
  return state.key === key ? state : { value: null, error: null };
}

export default function Revisions({ data, go, set, openSheet, switcher }: { data: StudioData; go: (m: ModuleId) => void; set: DrawingSet; openSheet: (id: string) => void; switcher: ReactNode }) {
  const all = issuesOf(data.layout), [picked, setPicked] = useState<string>(""), [compare, setCompare] = useState(false);
  const read = useMemo(() => projectReader(data.project!.id), [data.project?.id]);
  const issue = all.find((i) => i.id === picked) ?? null;
  const left = (
    <aside className="s2-left" aria-label="Revisi">
      {switcher}
      <div className="s2-list">
        <button type="button" className={!issue ? "is-on" : undefined} aria-current={!issue || undefined} onClick={() => { setPicked(""); setCompare(false); }}><span><b><Plus size={14} aria-hidden="true" /> Terbitkan revisi</b></span><small>Bekukan gambar yang sekarang</small></button>
        {[...all].reverse().map((i) => (
          <button type="button" key={i.id} className={i === issue ? "is-on" : undefined} aria-current={i === issue || undefined} onClick={() => setPicked(i.id)}>
            <span><b>Revisi {i.code}</b><i>{dayOf(i.at)}</i></span><small>{ISSUE_STATUS[i.status]}, {STANDING[standing(all, i)]}</small>
          </button>))}
      </div>
    </aside>
  );
  return (
    <div className="s2-with-left">
      {left}
      {!issue ? (
        <Screen label="Terbitkan revisi">
          <Title sub="Lembar dibekukan persis seperti sekarang. Perubahan desain sesudahnya tidak mengubah revisi yang sudah terbit.">Terbitkan revisi</Title>
          <IssueForm data={data} go={go} set={set} openSheet={openSheet} done={setPicked} />
        </Screen>
      ) : compare ? <Compare key={issue.id} data={data} set={set} read={read} all={all} from={issue} back={() => setCompare(false)} />
        : <IssueView key={issue.id} data={data} read={read} all={all} issue={issue} index={set.index} compare={() => setCompare(true)} />}
    </div>
  );
}

function IssueView({ data, read, all, issue, compare, index }: { data: StudioData; read: Reader; all: Issue[]; issue: Issue; compare: () => void; index: DrawingSet["index"] }) {
  const known = new Map(index.map((r) => [r.id, r.group])), groupFor = (s: Issue["sheets"][number]) => known.get(s.id) ?? groupOf(s.no);
  const name = data.project?.name ?? "Proyek", comments = useRedlines(data);
  const [sheet, setSheet] = useState(issue.sheets[0].id), [marks, setMarks] = useState(false), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false), [mark, setMark] = useState<Area | null>(null), [comment, setComment] = useState<string | null>(null);
  const at = issue.sheets.find((s) => s.id === sheet) ?? issue.sheets[0];
  const { value: frozen, error } = useLoad(async () => (await read.sheet(issue, at.id))!, `${issue.id}/${at.id}`);
  const shown = frozen && stamped({ ...frozen, id: at.id }, all, issue), mine = commentsOn(all, issue, comments.all);
  const work = async (f: () => Promise<unknown>) => { setBusy(true); setNote(null); try { await f(); } catch (e) { setNote((e as Error).message); } setBusy(false); };
  const everySheet = async () => (await read.all(issue)).map((s) => stamped(s, all, issue) as Shown);
  const out = (sheets: Shown[]) => (marks ? withComments(sheets, mine) : sheets);
  const cad = (s: typeof shown) => ({ ...s!, scale: s!.scale, missing: [] });
  const side = (
    <>
      <Section title="Unduh">
        <label className="s2-check"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />Sertakan komentar dan daftarnya</label>
        <button type="button" className="s2-btn is-wide is-primary" disabled={busy} onClick={() => void work(async () => pdf(`Gambar ${name} revisi ${issue.code}`, out(await everySheet())))}><Download size={14} aria-hidden="true" />{busy ? "Menyiapkan" : "Semua lembar, PDF"}</button>
        <button type="button" className="s2-btn is-wide" disabled={busy || !shown} onClick={() => void work(() => pdf(`${at.no} ${name} revisi ${at.rev}`, out([shown!])))}><Download size={14} aria-hidden="true" />Lembar ini, PDF</button>
        <button type="button" className="s2-btn is-wide" disabled={!shown} onClick={() => saveDxf(cad(shown && out([shown])[0] as typeof shown), `${name} rev ${at.rev}`)}><Download size={14} aria-hidden="true" />Lembar ini, DXF</button>
        <button type="button" className="s2-btn is-wide" disabled={busy || !shown} onClick={() => void work(() => saveDwg(cad(shown && out([shown])[0] as typeof shown), `${name} rev ${at.rev}`))}><Download size={14} aria-hidden="true" />Lembar ini, DWG</button>
        <button type="button" className="s2-btn is-wide" onClick={compare}><GitCompare size={14} aria-hidden="true" />Bandingkan</button>
        {(note || error) && <p className="s2-note is-error" role="alert">{note || error}</p>}
      </Section>
      <RedlinePanel store={{ ...comments, all: mine }} sheet={at.id} sheets={new Map(issue.sheets.map((s) => [s.id, s.no]))} draft={mark} drawing={drawing} active={comment} setDrawing={setDrawing} setDraft={setMark} setActive={setComment} openSheet={setSheet} bound={{ issue: issue.id, rev: issue.code }} />
      <Transmittals data={data} read={read} issue={issue} />
    </>
  );
  return (
    <Screen label={`Revisi ${issue.code}`} side={side}>
      <Title sub={`${ISSUE_STATUS[issue.status]}. ${when(issue.at)} oleh ${issue.by}. ${issue.reason}`}>Revisi {issue.code}</Title>
      {issue.override && <p className="s2-note is-warn">Diterbitkan walau masih ada {num(issue.override.blockers.length)} hal terbuka, atas keputusan {issue.override.by}: {issue.override.reason}</p>}
      {GROUPS.map(([g, label]) => {
        const mine = issue.sheets.filter((s) => groupFor(s) === g);
        return mine.length > 0 && <details key={g} className="iv-group" open={mine.some((s) => s.id === at.id) || issue.sheets.length <= 12}>
          <summary>{label}, {mine.length}</summary>
          <div className="s2-chips iv-sheets">{mine.map((s) => <button type="button" key={s.id} className={s.id === at.id ? "is-on" : undefined} aria-pressed={s.id === at.id} onClick={() => { setSheet(s.id); setMark(null); setComment(null); }}>{s.no}<small>rev {s.rev}</small></button>)}</div>
        </details>;
      })}
      <style>{PAPER_CSS}</style>
      {shown ? <div className="rl-stage"><div className="s2-paper">{svg(shown.ents, shown.paper)}</div>
        <RedlineLayer items={mine.filter((c) => c.sheet === at.id)} draft={mark} drawing={drawing && !mark} active={comment} onArea={setMark} onPick={setComment} pen={comments.pen} /></div>
        : <p className="s2-note" role="status">{error ?? "Membuka lembar"}</p>}
    </Screen>
  );
}

const NOW = "now";
function Compare({ data, set, read, all, from, back }: { data: StudioData; set: DrawingSet; read: Reader; all: Issue[]; from: Issue; back: () => void }) {
  const [a, setA] = useState(from.id), [b, setB] = useState<string>(NOW);
  const was = all.find((i) => i.id === a) ?? from, now = b === NOW ? null : all.find((i) => i.id === b) ?? null;
  // Fingerprints are enough to say which sheets differ, without opening a single file.
  const sheets = useMemo(() => {
    const left = new Map(was.sheets.map((s) => [s.id, s])), right = new Map((now ? now.sheets : set.sheets.map((s) => ({ id: s.id, no: s.no, title: s.title, sig: sheetSig(s) }))).map((s) => [s.id, s]));
    return [...new Set([...right.keys(), ...left.keys()])].filter((id) => now || !id.startsWith("asbuilt")).flatMap((id) => {
      const x = left.get(id), y = right.get(id);
      return x && y ? (x.sig === y.sig ? [] : [{ id, no: y.no, what: "berubah" }]) : [{ id, no: (x ?? y)!.no, what: x ? "dihapus" : "baru" }];
    });
  }, [was, now, set]);
  const [sheet, setSheet] = useState(""), at = sheets.find((s) => s.id === sheet) ?? sheets[0];
  const { value: pair, error } = useLoad(at ? async () => {
    const old = await read.sheet(was, at.id), cur = now ? await read.sheet(now, at.id) : set.sheets.find((s) => s.id === at.id) ?? null;
    return { old: old && { ...old, id: at.id }, cur: cur && { ...cur, id: at.id } };
  } : null, `${a}/${b}/${at?.id}/${set.sheets.length}`);
  const diff = useMemo(() => (pair ? overlay(pair.old, pair.cur) : null), [pair]);
  const boxes = useMemo(() => (diff ? changedBoxes([...diff.removed, ...diff.added]) : []), [diff]);
  const { value: words } = useLoad<Change[]>(async () => {
    const x = await read.frozen(was), y = now ? await read.frozen(now) : freeze(data.design, data.layout, projectStrings(data.design, data.layout));
    return x && y ? changesOf(x, y) : [];
  }, `${a}/${b}/${set.sheets.length}`);
  // Clouds can be put on the drawing that will become the next revision.
  const latest = all[all.length - 1], canCloud = !now && !!data.session && !!at && at.what === "berubah" && at.id !== "cover" && lastOf(all, at.id)?.entry.sig === was.sheets.find((s) => s.id === at.id)?.sig;
  const accepted = at ? cloudsOf(data.layout).filter((c) => c.sheet === at.id && c.on === latest.id) : [];
  const cloud = () => void data.session!.patch((doc: any) => {
    const revClouds = { ...doc.revClouds }, when_ = new Date().toISOString(), by = getCurrentUser().name;
    for (const [id, c] of Object.entries<any>(revClouds)) if (c.sheet === at!.id && c.on === latest.id) delete revClouds[id];
    if (!accepted.length) for (const box of boxes) revClouds[crypto.randomUUID()] = { sheet: at!.id, box, on: latest.id, by, at: when_ };
    return { ...doc, revClouds };
  });
  const name = (i: Issue) => `Revisi ${i.code}, ${dayOf(i.at)}`;
  const paper = (pair?.cur ?? pair?.old)?.paper, page = PAPERS[paper ?? "A3"];
  const ents = diff ? [...diff.same, ...diff.removed, ...diff.added] : [];
  const side = (
    <>
      <Section title="Bandingkan">
        <label className="s2-field">Lama<select className="s2-select" value={a} onChange={(e) => setA(e.target.value)}>{all.map((i) => <option key={i.id} value={i.id}>{name(i)}</option>)}</select></label>
        <label className="s2-field">Baru<select className="s2-select" value={b} onChange={(e) => setB(e.target.value)}><option value={NOW}>Desain sekarang</option>{all.map((i) => <option key={i.id} value={i.id}>{name(i)}</option>)}</select></label>
        <button type="button" className="s2-btn is-wide" disabled={!pair} onClick={() => void pdf(`Banding ${at.no}`, [{ id: at.id, no: at.no, title: at.no, ents: [...ents, ...boxes.flatMap((x) => cloudEnts(x, now?.code ?? "?"))], view: (pair!.cur ?? pair!.old)!.view, body: 0, paper }, ...rowsPage(at.no, diff!.rows ?? [])])}><Download size={14} aria-hidden="true" />Cetak tumpukan ini, PDF</button>
        <button type="button" className="s2-btn is-wide" disabled={!pair} onClick={() => saveDxf({ ...(pair!.cur ?? pair!.old)!, ents, missing: [] }, "banding")}><Download size={14} aria-hidden="true" />Tumpukan ini, DXF</button>
        <button type="button" className="s2-btn is-wide" onClick={back}>Kembali ke revisi</button>
      </Section>
      {canCloud && (boxes.length > 0 || accepted.length > 0) && <Section title="Awan revisi">
        <p className="s2-note">{accepted.length ? `${num(accepted.length)} awan terpasang di lembar ini.` : `${num(boxes.length)} bagian berubah. Pasang awannya di lembar ini.`}</p>
        <button type="button" className={`s2-btn is-wide ${accepted.length ? "" : "is-primary"}`} onClick={cloud}>{accepted.length ? "Lepas awan" : "Pasang awan di lembar"}</button>
      </Section>}
      <Section title="Yang berubah">
        {words ? words.length ? <ul className="s2-checks">{words.map((c) => <li key={c.key}><b>{c.subject}</b><small>{c.detail}</small></li>)}</ul> : <p className="s2-note">Tidak ada perubahan data desain.</p> : <p className="s2-note">Membaca</p>}
      </Section>
    </>
  );
  return (
    <Screen label="Bandingkan revisi" side={side}>
      <Title sub={`Revisi ${was.code} dibanding ${now ? `revisi ${now.code}` : "desain sekarang"}. ${sheets.length ? `${num(sheets.length)} lembar berbeda.` : "Semua lembar sama."}`}>Bandingkan</Title>
      {!at ? <Empty title="Tidak ada bedanya" body="Semua lembar sama persis." /> : <>
        <div className="s2-chips iv-sheets">{sheets.map((s) => <button type="button" key={s.id} className={s.id === at.id ? "is-on" : undefined} aria-pressed={s.id === at.id} onClick={() => setSheet(s.id)}>{s.no}<small>{s.what}</small></button>)}</div>
        <p className="s2-note">{diff?.rows ? <><span className="iv-key"><i />Biru: baris baru atau berubah</span><span>Isi yang lama ada di daftar di bawah lembar.</span></> : <><span className="iv-key is-old"><i />Garis putus jingga: dulu ada</span><span className="iv-key"><i />Garis biru: sekarang</span><span>Abu-abu: tetap</span></>}</p>
        <style>{PAPER_CSS}</style>
        {diff ? <div className="s2-paper"><svg className="dw" viewBox={`0 0 ${page.w} ${page.h}`} role="img" aria-label={`Perbandingan ${at.no}`}><rect width={page.w} height={page.h} fill="#fff" /><g className="iv-same"><Ents ents={diff.same} /></g><Ents ents={diff.removed} /><Ents ents={diff.added} /></svg></div>
          : <p className="s2-note" role="status">{error ?? "Menumpuk lembar"}</p>}
        {diff?.rows && <Table<RowChange> label="Baris yang berubah" empty="Tidak ada baris yang berubah." rows={diff.rows} rowKey={(_, i) => String(i)} cols={[
          { head: "Tabel", width: "18%", cell: (r) => r.table }, { head: "Dulu", cell: (r) => r.was ?? "-" }, { head: "Sekarang", cell: (r) => r.now ?? "-" }]} />}
      </>}
    </Screen>
  );
}

const PURPOSES = ["Untuk ditinjau", "Untuk persetujuan", "Untuk dilaksanakan", "Untuk arsip"];
function Transmittals({ data, read, issue }: { data: StudioData; read: Reader; issue: Issue }) {
  const every = transmittalsOf(data.layout), list = every.filter((t) => t.issue === issue.id), name = data.project?.name ?? "Proyek";
  const [to, setTo] = useState(""), [attn, setAttn] = useState(""), [purpose, setPurpose] = useState(PURPOSES[0]), [text, setText] = useState(""), [only, setOnly] = useState(false), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const add = async () => {
    const sheets = issue.sheets.filter((s) => !only || s.changed).map(({ id, no, title, rev }) => ({ id, no, title, rev }));
    const ok = await data.session!.patch((doc: any) => {
      const no = Object.values<any>(doc.transmittals ?? {}).reduce((m, t) => Math.max(m, t.no ?? 0), 0) + 1;
      return { ...doc, transmittals: { ...doc.transmittals, [crypto.randomUUID()]: { no, to: to.trim(), attn: attn.trim(), purpose, note: text.trim(), by: getCurrentUser().name, at: new Date().toISOString(), issue: issue.id, code: issue.code, sheets } satisfies Transmittal } };
    });
    setNote(ok ? null : "Belum tersimpan. Coba lagi.");
    if (ok) { setTo(""); setAttn(""); setText(""); }
  };
  const letter = (t: Transmittal) => printDocument(`${trNo(t.no)} ${name}`, "@page{size:A4;margin:14mm}body{margin:0;font:9pt/1.4 Arial,sans-serif;color:#111}h1{font-size:16pt;margin:0 0 1mm}table{width:100%;border-collapse:collapse;margin-top:5mm}th,td{padding:1.4mm;border-bottom:.2mm solid #ccc;text-align:left}tr{break-inside:avoid}.sign{display:grid;grid-template-columns:1fr 1fr;gap:12mm;margin-top:26mm}.sign div{border-top:.2mm solid #111;padding-top:1mm}",
    `<h1>Tanda terima gambar ${esc(trNo(t.no))}</h1><div>${esc(name)}</div><p>Kepada: <b>${esc(t.to)}</b>${t.attn ? `, u.p. ${esc(t.attn)}` : ""}<br>Keperluan: ${esc(t.purpose)}. Revisi ${esc(t.code)}. Tanggal ${esc(dayOf(t.at))}.</p>${t.note ? `<p>${esc(t.note)}</p>` : ""}
    <table><thead><tr><th>Nomor gambar</th><th>Judul</th><th>Revisi</th></tr></thead><tbody>${t.sheets.map((s) => `<tr><td>${esc(s.no)}</td><td>${esc(s.title)}</td><td>${esc(s.rev)}</td></tr>`).join("")}</tbody></table><div class="sign"><div>Dikirim oleh ${esc(t.by)}</div><div>Diterima oleh, tanggal</div></div>`);
  const zip = async (t: Transmittal) => {
    setBusy(true); setNote(null);
    try { const r = await transmittalZip(t, await read.all(issue), name); download(`${trNo(t.no)} ${name}.zip`, r.zip, "application/zip"); if (r.failed.length) setNote(`DWG lembar ${r.failed.join(", ")} gagal dibuat. DXF-nya ada di paket.`); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  return (
    <Section title="Pengiriman gambar">
      {list.map((t) => <div key={t.id} className="rl-item"><b>{trNo(t.no)}, {t.to}</b><small>{t.purpose}, {t.sheets.length} lembar, {dayOf(t.at)} oleh {t.by}</small>
        <div className="rl-acts"><button type="button" className="s2-btn" onClick={() => letter(t)}>Surat, PDF</button><button type="button" className="s2-btn" disabled={busy} onClick={() => void zip(t)}>{busy ? "Menyiapkan" : "Berkas, ZIP"}</button></div></div>)}
      {data.session && <form className="rl-form" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <label className="s2-field">Dikirim ke<input className="s2-input" required maxLength={120} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <label className="s2-field">Untuk perhatian<input className="s2-input" maxLength={120} value={attn} onChange={(e) => setAttn(e.target.value)} /></label>
        <label className="s2-field">Keperluan<select className="s2-select" value={purpose} onChange={(e) => setPurpose(e.target.value)}>{PURPOSES.map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="s2-field">Catatan<input className="s2-input" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="s2-check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Hanya lembar yang berubah</label>
        <button type="submit" className="s2-btn is-wide" disabled={!to.trim()}>Catat pengiriman</button>
      </form>}
      {note && <p className="s2-note is-error" role="alert">{note}</p>}
    </Section>
  );
}
