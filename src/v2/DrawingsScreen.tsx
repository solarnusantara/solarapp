import SimPackage from "./SimPackage";
import { useMemo, useRef, useState } from "react";
import Revisions from "./issue/Revisions";
import { CommentRegister, RfiRegister, type Ask } from "./issue/Registers";
import { lastOf, issuesOf } from "./issue/model";
import { withComments } from "./issue/sheets";
import { sheetSig } from "./issue/store";
import "./issue/issue.css";
import "./gambar.css";
import { Download, Package, MapPin, Printer } from "lucide-react";
import KopForm from "./KopForm";
import OwnEditor, { OwnPanel } from "./OwnEditor";
import { SheetList } from "./SheetList";
import { useSetEdits } from "./setEdits";
import { download } from "./download";
import { dxfToDwg } from "./dwg";
import { SCALES, type Plan } from "./drawings";
import Ents from "./cad/Ents";
import { A3 } from "./cad/frame";
import { toDxf } from "./cad/dxfOut";
import { Pen } from "./cad/pen";
import { proposePins, withPins } from "./cad/place";
import { drawPlan, planView } from "./cad/plan";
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
import { Empty, Row, Screen, Section, Title } from "./ui";
import type { StudioData } from "./useStudioData";
import { GapList } from "./SiteDataScreen";
import { Attachments, EquipmentOrigin, ListDownload, Notes, Places, SignEditor } from "./HandoverPanel";

/** On paper everything is black on white, on screen and in print alike. */
export const PAPER_CSS = `
.dw text{fill:#111;font-family:"DM Sans",Arial,sans-serif;font-size:3.2px}
.dw .f{fill:none;stroke:#111;stroke-width:.35}.dw .c{text-anchor:middle}.dw .b{font-weight:700}`;

export const SheetSvg = ({ sheet }: { sheet: CadSheet }) => (
  <svg className="dw" xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${A3.w} ${A3.h}`} role="img" aria-label={`${sheet.no}, ${sheet.title}`}><rect width={A3.w} height={A3.h} fill="#fff" /><Ents ents={sheet.ents} /></svg>
);
export const useDrawings = ({ design, layout, project, energy }: StudioData) => { const owner = useBrand()?.name; return useMemo(() => drawingSet({ design, layout, project, energy: !!energy, owner }), [design, layout, project, !!energy, owner]); };
export const printSheets = (title: string, svgs: string[]) => printDocument(title, `@page{size:A3 landscape;margin:0}body{margin:0}section{width:420mm;height:296.5mm;overflow:hidden;break-after:page}section:last-child{break-after:auto}svg.dw{display:block;width:420mm;height:297mm}${PAPER_CSS}`, svgs.map((s) => `<section>${s}</section>`).join(""));
export const saveDwg = async (s: CadSheet, name: string) => download(`${s.no} ${name}.dwg`, await dxfToDwg(toDxf(s.ents, s.view)), "image/vnd.dwg");
export const saveDxf = (s: CadSheet, name: string) => download(`${s.no} ${name}.dxf`, toDxf(s.ents, s.view), "application/dxf");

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

export default function DrawingsScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { layout, project, session } = data, set = useDrawings(data);
  const [pick, setPick] = useState("cover"), [item, setItem] = useState<string | null>(null), [kop, setKop] = useState(false);
  const stage = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  /** What is being made now, and what went wrong with the last file. */
  const [busy, setBusy] = useState<string | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const make = async (what: string, job: () => Promise<string | void>) => { setBusy(what); setWrong(null); try { setWrong((await job()) ?? null); } catch (e) { setWrong(e instanceof Error ? e.message : "Berkasnya gagal dibuat. Coba lagi."); } finally { setBusy(null); } };
  const redlines = useRedlines(data), [drawing, setDrawing] = useState(false), [mark, setMark] = useState<Area | null>(null), [comment, setComment] = useState<string | null>(null);
  const open = (id: string) => { setPick(id); setDrawing(false); setMark(null); setComment(null); setItem(null); setKop(false); };
  const [view, setView] = useState<keyof typeof VIEWS>("sheets"), [ask, setAsk] = useState<Ask | null>(null), [marks, setMarks] = useState(false);
  const show = (id: string, c: string | null = null) => { setView("sheets"); open(id); setComment(c); };
  const edits = useSetEdits(data), [done, setDone] = useState<string | null>(null), [every, setEvery] = useState(false), [inside, setInside] = useState<string | null>(null);
  if (!set) return (
    <Screen label="Gambar"><Title>Gambar</Title><Empty title="Belum ada yang bisa digambar" body="Lembar gambar dibuat dari modul di layout." action={<button type="button" className="s2-btn is-primary" onClick={() => go("layout")}>Buka Layout</button>} /></Screen>
  );
  const sheet = [...set.sheets, ...set.off].find((s) => s.id === pick) ?? set.sheets[0], name = project?.name ?? "Proyek", earth = groundingInputs(layout);
  const row = set.index.find((r) => r.id === sheet.id), own = !!row?.own;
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
  /** What goes out: the sheets, with the comments drawn on them when asked. */
  const out = (list: CadSheet[]) => (marks ? (withComments(list, redlines.all) as CadSheet[]) : list);
  const print = async () => printSheets(`${sheet.no} ${name}`, marks || own ? await import("react-dom/server").then(({ renderToStaticMarkup }) => out([sheet]).map((s) => renderToStaticMarkup(<SheetSvg sheet={s} />))) : [...(stage.current?.querySelectorAll<HTMLElement>("[data-sheet]") ?? [])].map((s) => s.innerHTML));
  const counts = new Map<string, number>();
  for (const r of redlines.all) if (!r.outcome) counts.set(r.sheet, (counts.get(r.sheet) ?? 0) + 1);
  const side = (
    <>
      <Section title="Unduh">
        {redlines.all.length > 0 && <label className="s2-check"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />Sertakan komentar di berkas</label>}
        <button type="button" className="s2-btn is-wide is-primary" disabled={!!busy} onClick={() => void make("Membuat paket", async () => {
          setDone(null);
          const list = out(set.sheets), extra = await extraFiles(data.design, layout, (f) => fetchAttachment(project!.id, f)), { zip, failed } = await packSet(list, name, setBusy, { extra });
          download(`Gambar ${name}.zip`, zip, "application/zip");
          const others = Object.keys(extra).length;
          setDone(`Paket selesai: ${list.length} lembar, PDF, DWG, DXF${others ? `, dan ${others} berkas pendukung` : ""}.`);
          if (failed.length) return `DWG lembar ${failed.join(", ")} gagal dibuat. DXF-nya ada di paket.`;
        })}><Package size={14} aria-hidden="true" />Paket lengkap: PDF, DWG, DXF</button>
        <button type="button" className="s2-btn is-wide" disabled={!!busy} onClick={() => void make("Membuat PDF", async () => download(`Gambar ${name}.pdf`, await sheetsPdf(out(set.sheets), `Gambar ${name}`, { step: (n) => setBusy(`Membuat PDF, lembar ${n} dari ${set.sheets.length}`) }), "application/pdf"))}><Download size={14} aria-hidden="true" />Semua lembar, PDF A3</button>
        <div className="s2-files" role="group" aria-label={`Unduh lembar ${sheet.no}`}><span>Lembar ini</span>
          <button type="button" className="s2-btn" disabled={!!busy} onClick={() => void make("Membuat PDF", async () => download(`${sheet.no} ${name}.pdf`, await sheetsPdf(out([sheet]), `${sheet.no} ${name}`), "application/pdf"))}>PDF</button>
          <button type="button" className="s2-btn" disabled={!!busy} onClick={() => void make("Membuat DWG", () => saveDwg(out([sheet])[0], name))}>DWG</button>
          <button type="button" className="s2-btn" onClick={() => saveDxf(out([sheet])[0], name)}>DXF</button>
          <button type="button" className="s2-btn" title="Cetak lembar ini" aria-label="Cetak lembar ini" onClick={() => void print()}><Printer size={14} aria-hidden="true" /></button>
        </div>
        <ListDownload data={data} sheet={sheet.id} />
        {busy && <p className="s2-note" role="status">{busy}...</p>}
        {done && !busy && <p className="s2-note gb-done" role="status">{done}</p>}
        {wrong && <p className="s2-note is-error" role="alert">{wrong}</p>}
        <p className="s2-note">Di DWG dan DXF, atap ada di Model dengan ukuran sebenarnya, kop dan tabel di tab Lembar. Modul berupa blok dan ukuran berupa dimensi, jadi bisa langsung diedit.</p>
      </Section>
      {own && <OwnPanel data={data} set={set} id={sheet.id} edits={edits} selected={item} select={setItem} inside={inside} setInside={setInside} />}
      <RedlinePanel store={redlines} sheet={sheet.id} sheets={new Map(set.sheets.map((s) => [s.id, s.no]))} draft={mark} drawing={drawing} active={comment} setDrawing={setDrawing} setDraft={setMark} setActive={setComment} openSheet={open} bound={bound} ask={(c) => { setAsk({ subject: c.text.slice(0, 80), question: c.text, sheet: c.sheet }); setView("rfi"); }} />
      <SimPackage data={data} go={go} />
      {set.proposed && sheet.missing.some((m) => m.to === "cad") && <AcceptPlaces data={data} go={go} />}
      {/^(sld|cable|earth)/.test(sheet.id) && <CableSize data={data} />}
      {!own && <Section title="Isi lembar">
        <Row label="Modul" value={num(data.design.modules)} />
        <Row label="Ukuran array" value={`${num(set.plan.box.w / 1000, 2)} × ${num(set.plan.box.h / 1000, 2)} m`} />
        {sheet.fit && session ? <label className="s2-field"><span>Skala di A3</span><select className="s2-select" value={sheet.scale === sheet.fit ? "" : String(sheet.scale)} onChange={(e) => setScale(Number(e.target.value))}>
          <option value="">{`Otomatis, 1:${num(sheet.fit)}`}</option>{SCALES.filter((n) => n > sheet.fit! && n <= sheet.fit! * 10).map((n) => <option key={n} value={n}>{`1:${num(n)}`}</option>)}</select></label>
          : <Row label="Skala di A3" value={sheet.scale ? `1:${num(sheet.scale)}` : "Tanpa skala"} />}
      </Section>}
      <Section title="Kop gambar">
        <button type="button" className="s2-btn is-wide" aria-pressed={kop} onClick={() => setKop(!kop)}>{kop ? "Kembali ke lembar" : "Logo, perusahaan, pemeriksa"}</button>
        <button type="button" className="s2-link" onClick={() => go("report")}>Nama pembuat, revisi dan status</button>
      </Section>
      {sheet.id === "earth" && <Section title="Elektroda bumi">
        <NumberField label="Resistivitas tanah, hasil ukur" unit="Ω·m" digits={0} min={1} max={10000} value={earth.soilOhmM ?? NaN} onCommit={(v) => setEarth({ soilOhmM: v })} onClear={() => setEarth({ soilOhmM: null })} />
        <NumberField label="Panjang batang" unit="m" digits={1} min={0.5} max={60} value={earth.rodM ?? NaN} onCommit={(v) => setEarth({ rodM: v })} onClear={() => setEarth({ rodM: null })} />
        <NumberField label="Diameter batang" unit="mm" digits={1} min={5} max={100} value={earth.rodMm ?? NaN} onCommit={(v) => setEarth({ rodMm: v })} onClear={() => setEarth({ rodMm: null })} />
      </Section>}
      <div ref={panel} style={{ display: "contents" }}>
      {/^(site|cable|earth|signs)/.test(sheet.id) && <Places data={data} set={set} />}
      {sheet.id.startsWith("notes") && <Notes data={data} />}
      {sheet.id.startsWith("signs") && <SignEditor data={data} />}
      {sheet.id.startsWith("equipment") && <EquipmentOrigin data={data} />}
      {sheet.id === "docs" && <Attachments data={data} />}
      </div>
      <GapList gaps={sheet.missing} go={go} onHere={() => toPanel()} />
      {sheet.id === "cover" && <><GapList title="Semua yang belum ada" gaps={(every ? everyGap : everyGap.slice(0, FEW)).map((g) => g.gap)} go={go} onHere={(g) => open(everyGap.find((x) => x.gap === g)!.sheet)} />
        {everyGap.length > FEW && <button type="button" className="s2-link" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? "Lihat sedikit" : `Lihat semua, ${everyGap.length}`}</button>}</>}
    </>
  );
  return (
    <div className="s2-with-left">
      <aside className="s2-left" aria-label="Lembar">
        {switcher}
        <SheetList data={data} set={set} edits={edits} pick={sheet.id} open={open} comments={counts} />
      </aside>
      <Screen label="Gambar" side={side}>
        {kop ? <><Title sub="Dipakai di semua lembar proyek ini.">Kop gambar</Title><style>{PAPER_CSS}</style><KopForm data={data} /></> : <>
          <Title sub={row?.off ? "Disembunyikan dari set: tidak ikut diunduh atau diterbitkan." : own ? "Disusun sendiri. Isi tampilan atap mengikuti desain." : "Digambar dari desain. Ubah layout, semua lembar ikut berubah."}>{sheet.no}, {sheet.title}</Title>
          <style>{PAPER_CSS}</style>
          <div ref={stage} className="rl-stage">{own && !drawing && !comment && !row?.off ? <OwnEditor key={sheet.id} data={data} set={set} sheet={sheet} edits={edits} selected={item} select={setItem} inside={inside} setInside={setInside} /> : <div key={sheet.id} data-sheet={sheet.id} className="s2-paper"><SheetSvg sheet={sheet} /></div>}
            {!(own && !drawing && !comment && !row?.off) && <RedlineLayer items={redlines.all.filter((r) => r.sheet === sheet.id)} draft={mark} drawing={drawing && !mark} active={comment} onArea={setMark} onPick={setComment} />}</div>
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
