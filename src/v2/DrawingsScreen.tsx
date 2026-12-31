import SimPackage from "./SimPackage";
import ComparePdf, { type Side } from "./ComparePdf";
import { useEffect, useMemo, useRef, useState } from "react";
import Revisions from "./issue/Revisions";
import { CommentRegister, RfiRegister, type Ask } from "./issue/Registers";
import { lastOf, issuesOf } from "./issue/model";
import { withComments } from "./issue/sheets";
import { sheetSig } from "./issue/store";
import "./issue/issue.css";
import "./gambar.css";
import { Download, GitCompare, Package, MapPin, PencilLine, Printer } from "lucide-react";
import KopForm from "./KopForm";
import OwnEditor, { OwnPanel } from "./OwnEditor";
import { SheetList } from "./SheetList";
import { useSetEdits } from "./setEdits";
import { PrintOptions } from "./PrintOptions";
import { PAPERS, paperOf, type PaperName } from "./cad/paper";
import { download } from "./download";
import { dxfToDwg } from "./dwg";
import { SCALES, type Plan } from "./drawings";
import Ents from "./cad/Ents";
import { toDxf } from "./cad/dxfOut";
import { Pen } from "./cad/pen";
import { proposePins, withPins } from "./cad/place";
import { drawPlan, planView } from "./cad/plan";
import { defaultOffReason } from "./cad/manage";
import { drawingSet, type CadSheet } from "./cad/set";
import { packSet } from "./cad/pack";
import { sheetsPdf } from "./cad/pdf";
import { extraFiles, fetchAttachment } from "./extraFiles";
import { RedlineLayer, RedlinePanel, useRedlines } from "./SheetComments";
import type { Area } from "./redline";
import { useBrand } from "./account";
import { num } from "./format";
import { printDocument } from "./print";
import { NumberField } from "./LayoutFrame";
import { groundingInputs, type GroundingInputs } from "./sheets";
import type { ModuleId } from "./steps";
import { Empty, Fold, NotSigned, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import { otherChosen, switchVariant } from "./roof/variants";
import { GapList } from "./SiteDataScreen";
import { Attachments, EquipmentOrigin, ListDownload, Notes, Places, SignEditor } from "./HandoverPanel";
import { SiteMapPanel } from "./SiteMapPanel";

/** On paper everything is black on white, on screen and in print alike. */
export const PAPER_CSS = `
.dw text{fill:#111;font-family:"DM Sans",Arial,sans-serif;font-size:3.2px}
.dw .f{fill:none;stroke:#111;stroke-width:.35}.dw .c{text-anchor:middle}.dw .b{font-weight:700}`;

export const SheetSvg = ({ sheet, colour }: { sheet: { no: string; title: string; ents: CadSheet["ents"]; paper?: PaperName }; colour?: boolean }) => {
  const { w, h } = PAPERS[sheet.paper ?? "A3"];
  return <svg className="dw" xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${sheet.no}, ${sheet.title}`}><rect width={w} height={h} fill="#fff" /><Ents ents={sheet.ents} colour={colour} /></svg>;
};
export const useDrawings = ({ design, layout, project, energy }: StudioData) => { const owner = useBrand()?.name; return useMemo(() => drawingSet({ design, layout, project, energy: !!energy, owner }), [design, layout, project, !!energy, owner]); };
export const printSheets = (title: string, svgs: string[], paper: PaperName = "A3") => {
  const { w, h } = PAPERS[paper];
  // A hair short of the page, or some browsers add an empty one.
  printDocument(title, `@page{size:${w}mm ${h}mm;margin:0}body{margin:0}section{width:${w}mm;height:${h - 0.5}mm;overflow:hidden;break-after:page}section:last-child{break-after:auto}svg.dw{display:block;width:${w}mm;height:${h}mm}${PAPER_CSS}`, svgs.map((s) => `<section>${s}</section>`).join(""));
};
export const saveDwg = async (s: CadSheet, name: string) => download(`${s.no} ${name}.dwg`, await dxfToDwg(toDxf(s.ents, s.view, undefined, s.paper)), "image/vnd.dwg");
export const saveDxf = (s: CadSheet, name: string) => download(`${s.no} ${name}.dxf`, toDxf(s.ents, s.view, undefined, s.paper), "application/dxf");

/** Fixes the proposed places of inverters and AC panel, so a change in the layout no longer moves them. */
export function AcceptPlaces({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const [note, setNote] = useState<string | null>(null), pins = useMemo(() => proposePins(data.design), [data.design]);
  if (!pins || !data.session) return null;
  const accept = async () => { const ok = await data.session!.patch((doc: any) => withPins(doc, pins)); setNote(ok ? null : "Belum tersimpan. Coba lagi."); };
  return (
    <Section title="Posisi inverter dan panel AC">
      <p className="s2-note">Ditempatkan otomatis di tepi array, di jalur kabel terpendek, dan ikut berubah bersama layout. Kunci setelah posisinya disetujui di lapangan.</p>
      <button type="button" className="s2-btn is-wide is-primary" onClick={() => void accept()}><MapPin size={14} aria-hidden="true" />Kunci posisi ini</button>
      <button type="button" className="s2-btn is-wide" onClick={() => go("layout")}>Geser sendiri di Layout</button>
      {note && <p className="s2-note" role="alert">{note}</p>}
    </Section>
  );
}

/** Older projects carry a cable size nobody picked. Shown only when it differs from the calculation. */
export function CableSize({ data }: { data: StudioData }) {
  const s = data.design.solution, [note, setNote] = useState<string | null>(null);
  if (!s || !data.session || s.acCable.id === s.acCableAuto.id) return null;
  const apply = async () => { const ok = await data.session!.patch((doc: any) => ({ ...doc, electricalConfig: { ...doc.electricalConfig, acCableId: "" } })); setNote(ok ? null : "Belum tersimpan. Coba lagi."); };
  return (
    <Section title="Ukuran kabel AC">
      <Row label="Tersimpan" value={`${num(s.acCable.sizeMm2)} mm²`} /><Row label="Hasil hitungan" value={`${num(s.acCableAuto.sizeMm2)} mm²`} />
      <button type="button" className="s2-btn is-wide is-primary" onClick={() => void apply()}>Pakai hasil hitungan</button>
      {note && <p className="s2-note" role="alert">{note}</p>}
    </Section>
  );
}

const VIEWS = { sheets: "Lembar", revisions: "Revisi", comments: "Komentar", rfi: "Pertanyaan" } as const;
/** More than this of what is missing would push the rest of the panel out of sight. */
const FEW = 4;

export const waitingSheets = (set: { sheets: CadSheet[] }) => set.sheets.filter((s) => s.missing.length).length;

/** The notice a sheet carries while an expert has not signed it; null when it carries none. */
export function expertNotice(sheet: { ents: CadSheet["ents"] }): string | null {
  const text = sheet.ents.map((e) => (e.k === "text" ? e.t : "")).join(" ").replace(/\s+/g, " ").toLowerCase();
  const found = [text.includes("belum disetujui ahli struktur") && "Belum disetujui ahli struktur", text.includes("belum diperiksa ahli") && "Belum diperiksa ahli"].filter(Boolean);
  return found.join(" · ") || null;
}

/** The sheets follow the variant on screen; say so when another one was picked for the drawings. */
function ChosenVariant({ data }: { data: StudioData }) {
  const other = otherChosen(data.layout as any);
  if (!other) return null;
  return <p className="s2-note is-warn" role="alert">Lembar ini dari {other.active.name}, padahal yang dipilih untuk gambar adalah {other.chosen.name}. <button type="button" className="s2-link" onClick={() => void data.session?.patch((doc) => switchVariant(doc, other.chosen.id))}>Tampilkan {other.chosen.name}</button></p>;
}

export default function DrawingsScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { layout, project, session } = data, set = useDrawings(data);
  const [pick, setPick] = useState("cover"), [item, setItem] = useState<string | null>(null), [kop, setKop] = useState(false);
  const stage = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  /** What is being made now, and what went wrong with the last file. */
  const [busy, setBusy] = useState<string | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const make = async (what: string, job: () => Promise<string | void>) => { setBusy(what); setWrong(null); try { setWrong((await job()) ?? null); } catch (e) { setWrong(e instanceof Error ? e.message : "Berkasnya gagal dibuat. Coba lagi."); } finally { setBusy(null); } };
  const [compare, setCompare] = useState<[Side, Side] | null>(null);
  const redlines = useRedlines(data), [drawing, setDrawing] = useState(false), [mark, setMark] = useState<Area | null>(null), [comment, setComment] = useState<string | null>(null);
  const open = (id: string) => { setPick(id); setDrawing(false); setMark(null); setComment(null); setItem(null); setKop(false); };
  const [view, setView] = useState<keyof typeof VIEWS>("sheets"), [ask, setAsk] = useState<Ask | null>(null), [marks, setMarks] = useState(false);
  // On a low screen the sheet has scrolled away by the time the button in the side panel is pressed.
  useEffect(() => { if (drawing) stage.current?.scrollIntoView({ block: "nearest" }); }, [drawing]);
  const show = (id: string, c: string | null = null) => { setView("sheets"); open(id); setComment(c); };
  const edits = useSetEdits(data), [done, setDone] = useState<string | null>(null), [every, setEvery] = useState(false), [inside, setInside] = useState<string | null>(null);
  // Colour is a choice of the person printing, kept on this computer; the choice of sheets lasts while the screen is open.
  const [colour, setColourNow] = useState(() => localStorage.getItem("gambar-warna") === "1"), setColour = (on: boolean) => { setColourNow(on); localStorage.setItem("gambar-warna", on ? "1" : "0"); };
  const [chosen, setChosen] = useState<Set<string> | null>(null), [writing, setWriting] = useState(false);
  if (!set) return (
    <Screen label="Gambar"><Title>Gambar</Title><Empty title="Belum ada yang bisa digambar" body="Lembar gambar dibuat dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} /></Screen>
  );
  const sheet = [...set.sheets, ...set.off].find((s) => s.id === pick) ?? set.sheets[0], name = project?.name ?? "Proyek", earth = groundingInputs(layout);
  const row = set.index.find((r) => r.id === sheet.id), own = !!row?.own, expert = expertNotice(sheet);
  // A composed sheet is always open for work; on the others writing is switched on.
  const editing = (own || writing) && edits.canWrite && !drawing && !comment && !row?.off;
  // The same thing missing on several sheets is listed once, at the first of them.
  const everyGap = [...new Map(set.sheets.flatMap((s) => s.missing.map((gap) => [gap.text, { sheet: s.id, gap }] as const)).reverse()).values()].reverse();
  const toPanel = () => { const at = panel.current?.querySelector<HTMLElement>("select, input, textarea, summary, button"); at?.scrollIntoView({ block: "nearest" }); at?.focus(); };
  const setEarth = (p: Partial<GroundingInputs>) => void session?.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, grounding: { ...doc.settings?.grounding, ...p } } }));
  const switcher = <div className="gb-tabs" role="group" aria-label="Tampilan">{(Object.keys(VIEWS) as Array<keyof typeof VIEWS>).map((v) => <button type="button" key={v} className={view === v ? "is-on" : undefined} aria-pressed={view === v} onClick={() => { setView(v); setAsk(null); }}>{VIEWS[v]}</button>)}</div>;
  const numbers = new Map(set.sheets.map((s) => [s.id, s.no]));
  if (view === "revisions") return <Revisions data={data} go={go} set={set} openSheet={show} switcher={switcher} />;
  if (view === "comments") return <CommentRegister data={data} sheets={numbers} openSheet={show} switcher={switcher} />;
  if (view === "rfi") return <RfiRegister data={data} sheets={numbers} ask={ask} switcher={switcher} />;
  // A comment on a drawing that is still exactly as issued stays with that revision.
  const last = lastOf(issuesOf(layout), sheet.id), bound = last && last.entry.sig === sheetSig(sheet) ? { issue: last.issue.id, rev: last.entry.rev } : null;
  // Every sheet keeps its own scale; zero gives it back to the program.
  const setScale = (n: number) => void session?.patch((doc: any) => { const { [sheet.id]: _, ...rest } = doc.settings?.sheetScales ?? {}; return { ...doc, settings: { ...doc.settings, sheetScales: n ? { ...rest, [sheet.id]: n } : rest } }; });
  const paper = paperOf((layout as any)?.paper), going = chosen ? set.sheets.filter((s) => chosen.has(s.id)) : set.sheets;
  /** What goes out: the sheets, with the comments drawn on them when asked. */
  const out = (list: CadSheet[]) => (marks ? (withComments(list, redlines.all) as CadSheet[]) : list);
  const print = async (list: CadSheet[]) => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    printSheets(`${list.length === 1 ? list[0].no : "Gambar"} ${name}`, out(list).map((s) => renderToStaticMarkup(<SheetSvg sheet={s} colour={colour} />)), paper);
  };
  const counts = new Map<string, number>();
  for (const r of redlines.all) if (!r.outcome) counts.set(r.sheet, (counts.get(r.sheet) ?? 0) + 1);
  const gaps = sheet.id === "cover" ? everyGap : sheet.missing.map((gap) => ({ sheet: sheet.id, gap }));
  const waiting = waitingSheets(set);
  const side = (
    <div className="gb-side">
      <div className="gb-waits">
        <h2 className={waiting ? "is-warn" : undefined}>{waiting ? `${waiting} dari ${set.sheets.length} lembar menunggu data` : `Tidak ada dari ${set.sheets.length} lembar yang menunggu data`}</h2>
        {gaps.length > 0 && <GapList title={`Belum ada di ${sheet.id === "cover" ? "set ini" : "lembar ini"}, ${gaps.length}`} gaps={(every ? gaps : gaps.slice(0, FEW)).map((g) => g.gap)} go={go} onHere={(g) => { const at = gaps.find((x) => x.gap === g)!.sheet; if (at === sheet.id) toPanel(); else open(at); }} />}
        {gaps.length > FEW && <button type="button" className="s2-link" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? "Lihat sedikit" : `Lihat semua, ${gaps.length}`}</button>}
      </div>
      <Section title="Unduh">
        <button type="button" className="s2-btn is-wide is-primary" disabled={!!busy || !going.length} onClick={() => void make("Membuat paket", async () => {
          setDone(null);
          const list = out(going), extra = await extraFiles(data.design, layout, (f) => fetchAttachment(project!.id, f)), { zip, failed } = await packSet(list, name, setBusy, { extra, colour });
          download(`Gambar ${name}.zip`, zip, "application/zip");
          const others = Object.keys(extra).length;
          setDone(`Paket selesai: ${list.length} lembar, PDF, DWG, DXF${others ? `, dan ${others} berkas pendukung` : ""}.`);
          if (failed.length) return `DWG lembar ${failed.join(", ")} gagal dibuat. DXF-nya ada di paket.`;
        })}><Package size={14} aria-hidden="true" />Paket lengkap: PDF, DWG, DXF</button>
        {redlines.all.length > 0 && <label className="s2-check"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />Sertakan komentar di berkas</label>}
        <div className="s2-files" role="group" aria-label={`Unduh lembar ${sheet.no}`}><span>Lembar ini</span>
          <button type="button" className="s2-btn" disabled={!!busy} onClick={() => void make("Membuat PDF", async () => download(`${sheet.no} ${name}.pdf`, await sheetsPdf(out([sheet]), `${sheet.no} ${name}`, { colour }), "application/pdf"))}>PDF</button>
          <button type="button" className="s2-btn" disabled={!!busy} onClick={() => void make("Membuat DWG", () => saveDwg(out([sheet])[0], name))}>DWG</button>
          <button type="button" className="s2-btn" onClick={() => saveDxf(out([sheet])[0], name)}>DXF</button>
          <button type="button" className="s2-btn" title="Cetak lembar ini" aria-label="Cetak lembar ini" onClick={() => void print([sheet])}><Printer size={14} aria-hidden="true" /></button>
        </div>
        <ListDownload data={data} sheet={sheet.id} />
        {busy && <p className="s2-note" role="status">{busy}...</p>}
        {done && !busy && <p className="s2-note gb-done" role="status">{done}</p>}
        {wrong && <p className="s2-note is-error" role="alert">{wrong}</p>}
      </Section>
      {editing && <OwnPanel data={data} set={set} id={sheet.id} edits={edits} selected={item} select={setItem} inside={inside} setInside={setInside} />}
      {set.proposed && sheet.missing.some((m) => m.to === "cad") && <AcceptPlaces data={data} go={go} />}
      {/^(sld|cable|earth)/.test(sheet.id) && <CableSize data={data} />}
      {sheet.id === "earth" && <Section title="Elektroda bumi">
        <NumberField label="Resistivitas tanah, hasil ukur" unit="Ω·m" digits={0} min={1} max={10000} value={earth.soilOhmM ?? NaN} onCommit={(v) => setEarth({ soilOhmM: v })} onClear={() => setEarth({ soilOhmM: null })} />
        <NumberField label="Panjang batang" unit="m" digits={1} min={0.5} max={60} value={earth.rodM ?? NaN} onCommit={(v) => setEarth({ rodM: v })} onClear={() => setEarth({ rodM: null })} />
        <NumberField label="Diameter batang" unit="mm" digits={1} min={5} max={100} value={earth.rodMm ?? NaN} onCommit={(v) => setEarth({ rodMm: v })} onClear={() => setEarth({ rodMm: null })} />
      </Section>}
      <div ref={panel} style={{ display: "contents" }}>
      {sheet.id === "site" && <SiteMapPanel data={data} draw={() => go("layout")} />}
      {/^(site|cable|earth|signs)/.test(sheet.id) && <Places data={data} set={set} />}
      {sheet.id.startsWith("notes") && <Notes data={data} />}
      {sheet.id.startsWith("signs") && <SignEditor data={data} />}
      {sheet.id.startsWith("equipment") && <EquipmentOrigin data={data} />}
      {sheet.id === "docs" && <Attachments data={data} />}
      </div>
      <Fold title="Unduhan dan cetak lain" state={`${chosen ? `${going.length} lembar terpilih` : "semua lembar"}, PDF ${paper}`}>
        <button type="button" className="s2-btn is-wide" disabled={!!busy || !going.length} onClick={() => void make("Membuat PDF", async () => download(`Gambar ${name}.pdf`, await sheetsPdf(out(going), `Gambar ${name}`, { colour, step: (n) => setBusy(`Membuat PDF, lembar ${n} dari ${going.length}`) }), "application/pdf"))}><Download size={14} aria-hidden="true" />{chosen ? `${going.length} lembar` : "Semua lembar"}, PDF {paper}</button>
        <button type="button" className="s2-btn is-wide" disabled={!!busy || !going.length} onClick={() => void print(going)}><Printer size={14} aria-hidden="true" />Cetak {chosen ? `${going.length} lembar` : "semua lembar"}</button>
        <p className="s2-note">Di DWG dan DXF, atap ada di Model dengan ukuran sebenarnya, kop dan tabel di tab Lembar. Modul berupa blok dan ukuran berupa dimensi, jadi bisa langsung diedit.</p>
        <SimPackage data={data} go={go} />
      </Fold>
      <PrintOptions data={data} set={set} edits={edits} colour={colour} setColour={setColour} chosen={chosen} setChosen={setChosen} />
      {!own && <Fold title="Isi lembar" state={`${num(data.design.modules)} modul, ${sheet.scale ? `1:${num(sheet.scale)}` : "tanpa skala"}`}>
        <Row label="Modul" value={num(data.design.modules)} />
        <Row label="Ukuran array" value={`${num(set.plan.box.w / 1000, 2)} × ${num(set.plan.box.h / 1000, 2)} m`} />
        {sheet.fit && session ? <label className="s2-field"><span>Skala di {paper}</span><select className="s2-select" value={sheet.scale === sheet.fit ? "" : String(sheet.scale)} onChange={(e) => setScale(Number(e.target.value))}>
          <option value="">{`Otomatis, 1:${num(sheet.fit)}`}</option>{SCALES.filter((n) => n > sheet.fit! && n <= sheet.fit! * 10).map((n) => <option key={n} value={n}>{`1:${num(n)}`}</option>)}</select></label>
          : <Row label={`Skala di ${paper}`} value={sheet.scale ? `1:${num(sheet.scale)}` : "Tanpa skala"} />}
      </Fold>}
      <Fold title="Kop gambar" state="logo, nama, revisi">
        <button type="button" className="s2-btn is-wide" aria-pressed={kop} onClick={() => setKop(!kop)}>{kop ? "Kembali ke lembar" : "Logo, perusahaan, pemeriksa"}</button>
        <button type="button" className="s2-link" onClick={() => go("report")}>Nama pembuat, revisi dan status</button>
      </Fold>
      <RedlinePanel store={redlines} sheet={sheet.id} sheets={new Map(set.sheets.map((s) => [s.id, s.no]))} draft={mark} drawing={drawing} active={comment} setDrawing={setDrawing} setDraft={setMark} setActive={setComment} openSheet={open} bound={bound} ask={(c) => { setAsk({ subject: c.text.slice(0, 80), question: c.text, sheet: c.sheet }); setView("rfi"); }} />
      <Fold title="Bandingkan" state={`lembar ${sheet.no} dengan PDF`}>
        <label className="s2-btn is-wide"><GitCompare size={14} aria-hidden="true" />Bandingkan dengan PDF
          <input type="file" accept="application/pdf,.pdf" multiple className="s2-sr" onChange={(e) => {
            const [first, second] = [...(e.target.files ?? [])].map((f): Side => ({ name: f.name, data: async () => f }));
            e.target.value = "";
            const ours: Side = { name: `Lembar ${sheet.no}`, data: () => sheetsPdf(out([sheet]), sheet.no) };
            if (first) setCompare(second ? [first, second] : [ours, first]);
          }} />
        </label>
        <p className="s2-note">Pilih satu PDF untuk dibandingkan dengan lembar {sheet.no}, atau dua PDF untuk dibandingkan satu sama lain.</p>
      </Fold>
    </div>
  );
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Lembar">
        {switcher}
        <SheetList data={data} set={set} edits={edits} pick={sheet.id} open={open} comments={counts} />
      </aside>
      {compare && <ComparePdf a={compare[0]} b={compare[1]} onClose={() => setCompare(null)} />}
      <Screen label="Gambar" side={side}>
        {kop ? <><Title sub="Dipakai di semua lembar proyek ini.">Kop gambar</Title><style>{PAPER_CSS}</style><KopForm data={data} /></> : <>
          <Title end={<div className="gb-end">{expert && <NotSigned>{expert}</NotSigned>}{!own && !row?.off && edits.canWrite && <button type="button" className="s2-btn" aria-pressed={writing} onClick={() => { setWriting(!writing); setItem(null); setDrawing(false); setComment(null); }}><PencilLine size={14} aria-hidden="true" />{writing ? "Selesai menulis" : "Tulis di lembar"}</button>}</div>} sub={row?.off ? (defaultOffReason(sheet.id) && !own ? `Disembunyikan secara bawaan agar tidak terjadi salah konstruksi. Butuh datasheet material terkait: ${defaultOffReason(sheet.id)}.` : "Disembunyikan dari set: tidak ikut diunduh atau diterbitkan.") : own ? "Disusun sendiri. Isi tampilan atap mengikuti desain." : "Digambar dari desain. Ubah layout, semua lembar ikut berubah."}>{sheet.no}, {sheet.title}</Title>
          {!own && defaultOffReason(sheet.id) && (
            <p className="s2-note is-warn" role="note">
              <strong>Disclaimer gambar detail:</strong> Lembar ini digambar secara skematik tanpa menggantikan datasheet resmi. Untuk menerbitkan gambar kerja tanpa risiko kesalahan lapangan, diperlukan: {defaultOffReason(sheet.id)}. Perhitungan listrik/beban mengacu pada standar publik (IEC 62548, IEC 60364, IEC 60947, SNI 0225:2020/PUIL, SNI 1727:2020), bukan spesifikasi material pabrikan.
            </p>
          )}
          <ChosenVariant data={data} />
          <style>{PAPER_CSS}</style>
          <div ref={stage} className="rl-stage">{editing ? <OwnEditor own={own} colour={colour} key={sheet.id} data={data} set={set} sheet={sheet} edits={edits} selected={item} select={setItem} inside={inside} setInside={setInside} /> : <div key={sheet.id} data-sheet={sheet.id} className="s2-paper"><SheetSvg sheet={sheet} colour={colour} /></div>}
            {!editing && <RedlineLayer items={redlines.all.filter((r) => r.sheet === sheet.id)} draft={mark} drawing={drawing && !mark} active={comment} onArea={setMark} onPick={setComment} store={redlines} />}</div>
        </>}
      </Screen>
    </div>
  );
}

/** The roof plan alone, for the report and the proposal slides. */
export function PlanDrawing({ plan, scale, area, north = 0 }: { plan: Plan; scale: number; area: { x: number; y: number; w: number; h: number }; north?: number }) {
  const ents = useMemo(() => { const p = new Pen(planView(plan, "load", area, scale)); drawPlan(p, plan, "load", { north, plain: true }); return p.ents; }, [plan, scale, area.x, area.y, area.w, area.h, north]);
  return <Ents ents={ents} />;
}
