import { useMemo, useRef, useState } from "react";
import IssueForm from "./issue/IssueForm";
import { useDrawings } from "./DrawingsScreen";
import { issuesOf } from "./issue/model";
import { Camera, Lock, Printer, X } from "lucide-react";
import { asBuiltOf, changesOf, freeze, lockAsBuilt, reasonFor, reasonsFrom, reasonsOf, roofDiffs, sameChanges, sitePhotosOf, unlessLocked, type Change, type Frozen, type Mod } from "./asBuilt";
import { fileUrl } from "./files";
import { useRedlines, when } from "./SheetComments";
import { num } from "./format";
import { storePicture } from "./photos";
import { esc, printDocument } from "./print";
import { reportMeta } from "./report";
import type { ModuleId } from "./steps";
import { projectStrings } from "./stringTest";
import { Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";

const MAX_REASON = 500;
const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? "-" : d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }); };

/** Colours also differ in line and fill, so the drawing reads on a black and white print. */
const CSS = `.ab-map{display:block;width:100%;max-height:60vh;background:#fff;border-radius:6px}.ab-map path{vector-effect:non-scaling-stroke;stroke-width:1}.ab-roof{fill:none;stroke:#111}.ab-same{fill:#e5e7eb;stroke:#9ca3af}.ab-gone{fill:none;stroke:#be123c;stroke-dasharray:3 2}.ab-moved{fill:#fcd34d;stroke:#92400e}.ab-added{fill:#166534;stroke:#052e16}`;
const turned = ({ x, y, w, h, rot }: Mod) => {
  const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180), cx = x + w / 2, cy = y + h / 2;
  return `M${[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const a = (i * w) / 2, b = (j * h) / 2; return `${Math.round(cx + a * c - b * s)} ${Math.round(cy + a * s + b * c)}`; }).join("L")}Z`;
};
function DiffMap({ was, now }: { was: Frozen; now: Frozen }) {
  const { roofs, box } = useMemo(() => {
    const list = roofDiffs(was, now).filter((r) => r.same.length + r.moved.length + r.gone.length + r.added.length);
    const xy = list.flatMap((r) => [...(r.was?.outline ?? []), ...(r.now?.outline ?? [])]), at = (k: number) => xy.filter((_, i) => i % 2 === k);
    const edge = (k: number) => at(k).reduce<[number, number]>(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]), [x0, x1] = edge(0), [y0, y1] = edge(1);
    return { roofs: list, box: xy.length ? [x0 - 500, y0 - 500, x1 - x0 + 1000, y1 - y0 + 1000] : null };
  }, [was, now]);
  if (!box) return null;
  const outline = (o?: number[]) => (o?.length ? `M${Array.from({ length: o.length / 2 }, (_, i) => `${o[2 * i]} ${o[2 * i + 1]}`).join("L")}Z` : "");
  const all = (f: (r: (typeof roofs)[number]) => Mod[]) => roofs.flatMap(f).map(turned).join("");
  return (
    <svg className="ab-map" viewBox={box.join(" ")} role="img" aria-label="Perbandingan letak modul">
      <path className="ab-roof" d={roofs.map((r) => outline((r.now ?? r.was)?.outline)).join("")} />
      <path className="ab-same" d={all((r) => r.same)} /><path className="ab-moved" d={all((r) => r.moved.map(([, m]) => m))} />
      <path className="ab-added" d={all((r) => r.added)} /><path className="ab-gone" d={all((r) => [...r.gone, ...r.moved.map(([m]) => m)])} />
    </svg>
  );
}
const LEGEND = "Abu-abu tetap, kuning digeser, hijau ditambah, garis putus merah letak lama atau dihapus.";

export default function AsBuiltScreen({ data, go, person }: { data: StudioData; go: (m: ModuleId) => void; person: string }) {
  const { design, layout, session, project } = data, saved = asBuiltOf(layout), locked = saved?.locked ?? null, reasons = locked?.reasons ?? reasonsOf(layout), photos = Object.entries(locked?.photos ?? sitePhotosOf(layout));
  const now = useMemo(() => freeze(design, layout, projectStrings(design, layout)), [design, layout]);
  const changes = useMemo(() => (saved ? changesOf(saved.base, now) : []), [saved, now]);
  const [picked, setPicked] = useState<string[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null), map = useRef<HTMLDivElement>(null);
  const set = useDrawings(data), issued = issuesOf(layout);
  const meta = reportMeta(layout), name = project?.name ?? "Proyek";
  const act = async (work: () => Promise<boolean | undefined>, then?: () => void) => {
    setBusy(true); setNote(null);
    try { if (await work()) then?.(); else setNote("Belum tersimpan. Periksa koneksi atau izin akun ini, lalu coba lagi."); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  const patch = async (f: (doc: any) => any) => session?.patch(unlessLocked(f)) ?? false;
  const comments = useRedlines(data);
  const stamp = () => ({ by: person, at: new Date().toISOString() });
  // Replacing the baseline or reopening keeps what was there.
  const past = saved ? [...((saved as any).past ?? []), { base: saved.base, rev: saved.rev, by: saved.by, at: saved.at, done: saved.done ?? null, reasons }].slice(-5) : [];
  const issue = () => void act(() => patch((doc) => { const { asBuiltReasons: _r, asBuiltPhotos: _p, ...rest } = doc; return { ...rest, asBuilt: { base: now, rev: issued.filter((i) => i.status === "construction").at(-1)?.code ?? (meta.rev || "0"), ...stamp(), past } }; }), () => setPicked([]));

  if (!saved) return (
    <Screen label="As-built"><Title>As-built</Title>
      {design.modules ? <Empty title="Desain konstruksi belum dibekukan"
        body={<>Bekukan desain ini saat gambarnya terbit untuk konstruksi. Setelah pemasangan, ubah Layout dan Listrik sesuai kondisi di lapangan. Semua bedanya muncul di sini untuk diberi alasan dan foto. Desainnya sendiri tetap bisa diubah.{note && <><br /><span role="alert">{note}</span></>}</>}
        action={<button type="button" className="s2-btn is-primary" disabled={busy || !session} onClick={issue}><Lock size={14} aria-hidden="true" />Bekukan desain ini, revisi {meta.rev || "0"}</button>} />
        : <Empty title="Belum ada desain" body="As-built membandingkan pemasangan dengan desain. Mulai dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} />}
    </Screen>
  );

  const done = saved.done ?? null, drifted = !!done && !sameChanges(done.changes, changes), shown = done ? done.changes : changes;
  // What was written on the drawings, with the pictures taken for it.
  const notes = comments.all, sheetNo = (id: string) => set?.index.find((r) => r.id === id)?.no ?? "lembar lama";
  const history = [...((saved as any).past ?? []).map((p: any) => ({ at: p.at, text: `Pembanding revisi ${p.rev} dibekukan ${day(p.at)} oleh ${p.by}, lalu diganti` })), ...((saved as any).reopened ?? []).map((p: any) => ({ at: p.opened.at, text: `Diselesaikan ${day(p.at)} oleh ${p.by}, dibuka lagi ${day(p.opened.at)} oleh ${p.opened.by}` }))].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const missing = changes.filter((c) => !reasonFor(c, reasons)), chosen = changes.filter((c) => picked.includes(c.key));
  const photosOf = (c: Change) => photos.filter(([, p]) => p.key === c.key);
  const give = (words: string, note?: string) => void act(() => patch((doc) => ({ ...doc, asBuiltReasons: { ...doc.asBuiltReasons, ...reasonsFrom(chosen, words, stamp(), note) } })), () => { setText(""); setPicked([]); });
  const saveReason = () => give(text.trim());
  /** Pictures taken with the field comment a change is explained by. */
  const fromNote = (c: Change) => { const id = reasonFor(c, reasons)?.note; return id ? notes.find((n) => n.id === id) : undefined; };
  const addPhoto = (c: Change, file: File) => void act(async () => { const id = await storePicture(project!.id, file); return patch((doc) => ({ ...doc, asBuiltPhotos: { ...doc.asBuiltPhotos, [id]: { key: c.key, ...stamp() } } })); });
  const dropPhoto = (id: string) => void act(() => patch((doc) => { const { [id]: _old, ...rest } = doc.asBuiltPhotos ?? {}; return { ...doc, asBuiltPhotos: rest }; }));
  const print = () => printDocument(`As-built ${name}`, `@page{size:A4;margin:14mm}body{margin:0;font:9pt/1.4 Arial,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:17pt;margin:0 0 1mm}h2{font-size:11pt;margin:6mm 0 2mm}table{width:100%;border-collapse:collapse}th,td{padding:1.4mm;border-bottom:.2mm solid #ccc;text-align:left;vertical-align:top}tr,figure{break-inside:avoid}.g{display:grid;grid-template-columns:1fr 1fr;gap:4mm}figure{margin:0}img{width:100%;max-height:75mm;object-fit:contain}.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8mm;margin-top:26mm}.sign div{border-top:.2mm solid #111;padding-top:1mm}${CSS}.ab-map{max-height:110mm}`,
    `<h1>Laporan as-built</h1><div>${esc(name)}</div><p>Dibandingkan dengan desain konstruksi revisi ${esc(saved.rev)}, dibekukan ${esc(day(saved.at))} oleh ${esc(saved.by)}. ${done ? `Diselesaikan ${esc(day(done.at))} oleh ${esc(done.by)}.` : "<b>Belum diselesaikan.</b>"}</p>
    ${drifted ? "" : `${map.current?.innerHTML ?? ""}<p>${LEGEND}</p>`}
    <h2>${shown.length ? `${num(shown.length)} perubahan` : "Terpasang sesuai desain, tanpa perubahan"}</h2>${shown.length ? `<table><thead><tr><th>Bagian</th><th>Perubahan</th><th>Alasan</th></tr></thead><tbody>${shown.map((c) => { const r = reasonFor(c, reasons); return `<tr><td><b>${esc(c.subject)}</b></td><td>${esc(c.detail)}</td><td>${r ? `${esc(r.text)}<br><small>${esc(r.by)}, ${esc(day(r.at))}</small>` : "Belum ada alasan"}</td></tr>`; }).join("")}</tbody></table>` : ""}
    ${shown.some((c) => photosOf(c).length || fromNote(c)?.photos?.length) ? `<h2>Foto</h2><div class="g">${shown.flatMap((c) => [...(fromNote(c)?.photos ?? []).map((p) => [p] as const), ...photosOf(c)].map(([id]) => `<figure><img src="${esc(fileUrl(project!.id, id))}"><figcaption>${esc(c.subject)}</figcaption></figure>`)).join("")}</div>` : ""}
    ${notes.length ? `<h2>Catatan lapangan pada gambar</h2><table><thead><tr><th>Lembar</th><th>Catatan</th><th>Oleh</th></tr></thead><tbody>${notes.map((r) => `<tr><td>${r.n}. ${esc(sheetNo(r.sheet))}</td><td>${esc(r.text)}${(r.photos ?? []).map((p) => `<br><img style="width:60mm" src="${esc(fileUrl(project!.id, p))}">`).join("")}</td><td>${esc(r.by)}, ${esc(day(r.at))}</td></tr>`).join("")}</tbody></table>` : ""}
    <div class="sign"><div>Dipasang oleh</div><div>Diperiksa oleh</div><div>Disetujui oleh</div></div>`);

  const side = (
    <>
      <Section title="Pembanding">
        <Row label="Revisi" value={saved.rev} /><Row label="Dibekukan" value={day(saved.at)} /><Row label="Oleh" value={saved.by} />
        {!done && !locked && <button type="button" className="s2-btn is-wide" disabled={busy || !session} onClick={() => { if (confirm("Ganti pembanding dengan desain sekarang? Pembanding lama disimpan di riwayat; alasan dan foto mulai dari kosong.")) issue(); }}>Bekukan ulang dari desain sekarang</button>}
      </Section>
      {!done && changes.length > 0 && <Section title="Beri alasan">
        <p className="s2-note">{chosen.length ? `Untuk ${num(chosen.length)} perubahan yang dicentang.` : "Centang satu atau beberapa perubahan dulu."}</p>
        <label className="s2-field">Alasan<textarea className="s2-input" rows={3} maxLength={MAX_REASON} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <button type="button" className="s2-btn is-wide is-primary" disabled={busy || !chosen.length || !text.trim()} onClick={saveReason}>Simpan alasan</button>
      </Section>}
      {done && !drifted && set && <Section title="Gambar as-built">
        <p className="s2-note">Semua lembar dibekukan dengan cap As-built, ditambah daftar perubahan ini. Lihat hasilnya di Gambar, Revisi.</p>
        <IssueForm data={data} go={go} set={set} fixed="asbuilt" appendix={{ title: "Daftar perubahan terpasang", rows: done.changes.map((c) => ({ subject: c.subject, detail: c.detail, reason: ((r) => (r ? `${r.text} (${r.by}, ${day(r.at)})` : ""))(reasonFor(c, reasons)) })) }} />
      </Section>}
      <Section title="Selesai">
        {done ? <>
          <Row label="Diselesaikan" value={day(done.at)} /><Row label="Oleh" value={done.by} />
          {locked ? <p className="s2-note"><b>Dikunci</b> {day(locked.at)} oleh {locked.by}. Tidak bisa dibuka lagi di studio.</p> : <>
            <button type="button" className="s2-btn is-wide" disabled={busy || !session} onClick={() => void act(() => patch((doc) => ({ ...doc, asBuilt: { ...doc.asBuilt, done: null, reopened: [...(doc.asBuilt.reopened ?? []), { ...doc.asBuilt.done, opened: stamp() }] } })))}>Buka lagi</button>
            <button type="button" className="s2-btn is-wide" disabled={busy || !session || drifted} title={drifted ? "Desain berubah sejak diselesaikan. Buka lagi dulu." : undefined} onClick={() => { if (confirm("Kunci as-built ini? Sesudah dikunci, pembanding, alasan, dan foto tidak bisa diubah atau dibuka lagi.")) void act(() => patch((doc) => lockAsBuilt(doc, stamp()))); }}><Lock size={14} aria-hidden="true" />Kunci permanen</button>
          </>}
        </> : <>
          <p className="s2-note">{missing.length ? `${num(missing.length)} perubahan belum punya alasan.` : "Semua perubahan sudah punya alasan."}</p>
          <button type="button" className="s2-btn is-wide is-primary" disabled={busy || !session || missing.length > 0} onClick={() => void act(() => patch((doc) => ({ ...doc, asBuilt: { ...doc.asBuilt, done: { ...stamp(), changes } } })), () => setPicked([]))}>Selesaikan as-built</button>
        </>}
        {history.length > 0 && <details><summary className="s2-note">Riwayat, {history.length}</summary>{history.map((h, i) => <p key={i} className="s2-note">{h.text}</p>)}</details>}
        <button type="button" className="s2-btn is-wide" onClick={print}><Printer size={14} aria-hidden="true" />Laporan as-built, PDF</button>
        {note && <p className="s2-note is-error" role="alert">{note}</p>}
      </Section>
    </>
  );
  return (
    <Screen label="As-built" side={side}>
      <Title sub={shown.length ? `${num(shown.length)} perubahan dari desain konstruksi revisi ${saved.rev}.` : `Sama dengan desain konstruksi revisi ${saved.rev}. Ubah Layout atau Listrik sesuai pemasangan, bedanya muncul di sini.`}>As-built</Title>
      {drifted && <p className="s2-note is-warn" role="alert">Desain berubah lagi setelah as-built diselesaikan. Daftar di bawah adalah yang diselesaikan.{locked ? " Catatan yang dikunci tidak ikut berubah." : " Buka lagi untuk memperbaruinya."}</p>}
      <style>{CSS}</style>
      <div ref={map}><DiffMap was={saved.base} now={now} /></div>
      <p className="s2-note">{LEGEND}</p>
      <div className="ab-list">{shown.map((c) => { const r = reasonFor(c, reasons); return (
        <div key={c.key} className="ab-item" data-change={c.key}>
          <label>{!done && <input type="checkbox" className="s2-check" checked={picked.includes(c.key)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.key] : p.filter((k) => k !== c.key)))} />}<span><b>{c.subject}</b><br />{c.detail}</span></label>
          <p className={`s2-note ${r ? "" : "is-warn"}`}>{r ? `${r.text} (${r.by}, ${day(r.at)})${fromNote(c) ? `, dari catatan lapangan ${fromNote(c)!.n}` : ""}` : reasons[c.key] ? `Perubahannya sudah berbeda dari alasan sebelumnya: ${reasons[c.key].text}` : "Belum ada alasan"}</p>
          <div className="ab-photos">
            {fromNote(c)?.photos?.map((p) => <a key={p} href={fileUrl(project!.id, p)} target="_blank" rel="noreferrer"><img src={fileUrl(project!.id, p)} alt={`Foto catatan ${fromNote(c)!.n}`} /></a>)}
            {photosOf(c).map(([id]) => <figure key={id}><a href={fileUrl(project!.id, id)} target="_blank" rel="noreferrer"><img src={fileUrl(project!.id, id)} alt={`Foto ${c.subject}`} /></a>{!done && <button type="button" aria-label="Hapus foto" disabled={busy} onClick={() => dropPhoto(id)}><X size={12} aria-hidden="true" /></button>}</figure>)}
            {!done && session && project && <label className="s2-btn"><Camera size={14} aria-hidden="true" />Foto<input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) addPhoto(c, f); }} /></label>}
          </div>
        </div>); })}</div>
      {notes.length > 0 && <Section title="Catatan lapangan dari gambar">
        {notes.map((r) => <div key={r.id} className="ab-item">
          <p className="s2-note"><b>{r.n}. {sheetNo(r.sheet)}</b> {r.text} <small>{r.by}, {when(r.at)}</small></p>
          {!!r.photos?.length && <div className="ab-photos">{r.photos.map((p) => <a key={p} href={fileUrl(project!.id, p)} target="_blank" rel="noreferrer"><img src={fileUrl(project!.id, p)} alt={`Foto catatan ${r.n}`} /></a>)}</div>}
          {!done && changes.length > 0 && <button type="button" className="s2-btn" disabled={busy || !session || !chosen.length} onClick={() => give(r.text, r.id)}>{chosen.length ? `Pakai sebagai alasan ${num(chosen.length)} perubahan` : "Centang perubahan untuk memakai catatan ini"}</button>}
        </div>)}
        <button type="button" className="s2-btn" onClick={() => go("cad")}>Tandai di Gambar</button>
      </Section>}
    </Screen>
  );
}
