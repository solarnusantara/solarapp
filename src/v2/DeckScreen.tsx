import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pencil, Printer } from "lucide-react";
import * as api from "../api";
import type { EconomicsData } from "../api";
import { designLines, mergeBoq, type BoqItem } from "./boq";
import { useBattery } from "./batteryStore";
import { pvSaving, usedOf } from "./pvSaving";
import { calculatorOf } from "./calculator";
import { DeckViewContext, SlideView, elementsOf } from "./DeckElements";
import { EditBar, Handles, elementAt } from "./DeckEditor";
import { designOnly, mergeEdit, staleEdits, type DeckEdit } from "./deckEdits";
import { FIXED, DECK_CSS, deckSlides } from "./DeckPages";
import { useAccount, useBrand } from "./account";
import { assumptionsFrom } from "./economics";
import { useTariff } from "./useTariff";
import { SOURCE, boqCost, deckFacts, deckFlow, deckGaps, deckMeta, projectValue, type DeckMeta, type FlowState } from "./deck";
import { planOf } from "./drawings";
import { fileUrl, putFile } from "./files";
import { num, rupiah } from "./format";
import { groundParts, sectionOf } from "./ground";
import { NumberField } from "./LayoutFrame";
import { mountingInputs } from "./mounting";
import { slotLabel, storePicture } from "./photos";
import { picturesOf } from "./pictures";
import { printDocument } from "./print";
import { reportMeta } from "./report";
import { hasSiteMap } from "./reportPages";
import { sizeSystems, sizingInputs, topologyOf } from "./sizing";
import { satelliteUrl } from "../GoogleMapsModal";
import { isStarter } from "./quickStart";
import type { ModuleId } from "./steps";
import { readBoq, readEconomics } from "./stored";
import { surveyOf } from "./survey";
import { Empty, Screen, Section, Status, Title, type Tone } from "./ui";
import type { StudioData } from "./useStudioData";
import { useBatteryPrint } from "./BatterySections";
import { whenRead } from "./whenRead";

interface Stored { id: string; economics: EconomicsData | null; boq: BoqItem[]; bills: api.PowerCalculatorData | null }
const FLOW: Record<FlowState, [Tone, string]> = { done: ["ok", "Terisi"], open: ["warn", "Belum"], skip: ["muted", "Dilewati"] };
type TextKey = "title" | "place" | "grid" | "tariff" | "mounting" | "contactName" | "contactPhone" | "contactEmail";

const SLIDE_W = 1440, SLIDE_H = 810, GAP = 24;

/** What to do when there is no proposal yet: never ask for something the project already has. */
export function deckMissing(modules: number, located: boolean): { title: string; body: string; to: "layout" | "location" | "energy"; button: string } {
  if (modules && located) return { title: "Energi belum ada", body: "Proposal butuh energi tahunan. Tab Energi menunjukkan apa yang masih kurang.", to: "energy", button: "Buka Energi" };
  const body = "Cukup titik lokasi dan modul di layout. ID pelanggan PLN tidak wajib.";
  return { title: "Proposal belum bisa dibuat", body, to: modules ? "location" : "layout", button: modules ? "Isi lokasi" : "Buka Layout" };
}

export default function DeckScreen({ data, projects, go }: { data: StudioData; projects: api.Project[]; go: (m: ModuleId) => void }) {
  const { project, design: d, forReport: e, layout, session } = data, id = project?.id ?? null, brand = useBrand(), account = useAccount();
  const [stored, setStored] = useState<Stored | "failed" | null>(null);
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0.5);
  const sheets = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The picked element as it is on the page now; read after every draw, because its look comes from the page. */
  const [shownPick, setShownPick] = useState<{ el: HTMLElement | null; look: string }>({ el: null, look: "" });
  useLayoutEffect(() => {
    const el = editing && !typing ? elementAt(sheets.current, picked) : null, look = el?.style.cssText ?? "";
    if (el !== shownPick.el || look !== shownPick.look) setShownPick({ el, look });
  });
  /** What an element's change was before each step, newest last. */
  const past = useRef<Array<Array<[string, DeckEdit | null]>>>([]);
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => { setPicked(null); setTyping(null); setEditing(false); past.current = []; }, [id]);
  useEffect(() => {
    if (!editing) return;
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [editing]);
  useEffect(() => {
    if (!id) return;
    setStored(null);
    return whenRead(Promise.all([readEconomics(id), readBoq(id), api.fetchProjectCalculator(id)]), ([economics, boq, bills]) => setStored({ id, economics, boq, bills }), () => setStored("failed"));
  }, [id, tick]);
  const plan = useMemo(() => planOf(d, layout), [d, layout]);
  const lines = useMemo(() => designLines(d, layout), [d, layout]);
  const shown = !!(e && (d.solution || d.micro) && plan && project && layout);
  useEffect(() => {
    const el = stage.current?.parentElement;
    if (!el) return;
    const o = new ResizeObserver(() => { const c = getComputedStyle(el); setZoom(Math.min(1, (el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / (SLIDE_W + 2))); });
    o.observe(el);
    return () => o.disconnect();
  }, [shown]);

  const battery = useBatteryPrint(data), study = useBattery(data).result, tariff = useTariff(data.project, data.layout, data.engineResult);
  const missing = deckMissing(d.modules, !!d.coords);
  if (!e || !(d.solution || d.micro) || !plan || !project || !layout) return (
    <Screen label="Proposal"><Title>Proposal indikatif</Title>
      {data.energyStatus === "loading" ? <Empty title="Menyiapkan proposal" body="Menunggu energi dari simulasi." />
        : data.energyStatus === "error" ? <Empty title="Energi belum ada" body="Simulasi tidak selesai. Proposal tidak dibuat dengan angka kosong." action={<button type="button" className="s2-btn" onClick={data.retry}>Coba lagi</button>} />
        : <Empty title={missing.title} body={missing.body} action={<button type="button" className="s2-btn is-primary" onClick={() => go(missing.to)}>{missing.button}</button>} />}
    </Screen>
  );

  const read = stored && stored !== "failed" && stored.id === id ? stored : null;
  const deck = deckMeta(layout), report = reportMeta(layout), survey = surveyOf(layout);
  const bills = read?.bills ? calculatorOf(read.bills, project) : null;
  const boq = read && boqCost(mergeBoq(lines, read.boq)), value = projectValue(deck, boq, read?.economics?.capexIdr ?? null);
  const saving = read ? pvSaving({ annualKwh: e.p50Kwh, ...usedOf(data.selfUse, e, data.load), typed: assumptionsFrom(read.economics).tariffIdr, pln: tariff.pln, battery: study }) : null;
  const starter = isStarter(layout), facts = deckFacts({ project, design: d, energy: e, report, deck, saving, usedShare: data.selfUse?.share ?? (saving?.state === "ok" && saving.share < 1 ? saving.share : null), tariffGroup: bills?.tariffGroup ?? "", supply: survey.supply ?? "", starter });

  const view = picturesOf(layout).find((p) => p.kind === "view" && p.modules === d.modules), viewSrc = view ? fileUrl(project.id, view.id) : null;
  // Without a cropped map picture the coordinates are enough for a plain one.
  const mapped = hasSiteMap(layout), satellite = mapped ? layout.backgroundImage! : d.coords ? satelliteUrl(d.coords, 120, 120).url : null;
  const sites = [...(survey.photos ?? []).map((p) => ({ id: p.id, label: `Foto survey, ${slotLabel(p.slot).toLowerCase()}`, src: fileUrl(project.id, p.id) as string | null })), ...(satellite ? [{ id: "map", label: mapped ? "Citra satelit dengan modul" : "Citra satelit", src: mapped ? null : satellite }] : []), ...(viewSrc ? [{ id: "view", label: "Gambar 3D", src: viewSrc }] : [])];
  // A photo of the surroundings or the roof shows the site; pictures of a panel or a cable route do not.
  const wide = survey.photos?.find((p) => p.slot === "around") ?? survey.photos?.find((p) => p.slot === "roof");
  const site = sites.find((x) => x.id === deck.picture) ?? sites.find((x) => x.id === wide?.id) ?? sites.find((x) => x.id === "map" || x.id === "view");
  const part = d.ground ? groundParts(layout, d).reduce((p, q) => (q.slopeM > p.slopeM ? q : p)) : null, section = part && sectionOf(part, mountingInputs(layout));

  const slides = deckSlides({ brand, facts, deck, docNo: report.no, layout, ground: d.ground, modules: d.modules, dcKwp: d.dcKwp, satellite, site: site?.src ?? null, view: viewSrc, plan, section, valueIdr: value?.idr ?? null, battery });
  const kept = slides.filter((s) => FIXED.has(s.key) || !deck.hidden.includes(s.key));
  // A string the inverter cannot take must not reach a client as a finished design.
  const unsafe = (d.solution?.validations ?? d.micro!.checks).filter((v) => v.status === "fail");
  const gaps = read ? deckGaps({ facts, deck, report, value, section: !!section, ground: d.ground, sitePicture: !!site || !!satellite, starter, unsafe }) : [];
  if (saving && saving.state !== "ok") gaps.push({ id: "tariff", text: `Hemat tidak ditulis: ${saving.why}.`, to: study.state === "none" ? "economics" : "battery" });
  if (battery && !battery.ready) gaps.push({ id: "battery", text: "Hasil baterai belum mutakhir, jadi angkanya tidak ditulis.", to: "battery" });
  if (battery && value?.source === "capex") gaps.push({ id: "battery-value", text: "Nilai proyek dari capex PLTS di Ekonomi, belum termasuk baterai.", to: "economics" });
  const flow = deckFlow({ billsKwp: bills ? sizeSystems(bills, sizingInputs(layout)).systems?.[topologyOf(project.connection_type)].kwp ?? null : null, plnId: bills?.plnId ?? "", modules: d.modules, dcKwp: d.dcKwp, energyMwh: e.p50Kwh / 1000, boq, value });

  // The solver falls back to another inverter when the chosen one is not in the catalogue; that must not reach a client.
  const c = d.config, lost = !!c && !!d.solution && ((c.inverterId !== "" && d.solution.inverter.id !== c.inverterId) || (!!c.secondaryInverterId && d.solution.secondaryInverter?.id !== c.secondaryInverterId));

  const store = async (key: "deck" | "report", p: object) => {
    const ok = session?.doc ? await session.patch((doc: any) => ({ ...doc, settings: { ...doc.settings, [key]: { ...doc.settings?.[key], ...p } } })) : false;
    setNote(ok ? "Tersimpan" : session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  const save = (p: Partial<Omit<DeckMeta, "edits">>) => void store("deck", p);
  const input = (label: string, now: string, hint: string, commit: (v: string) => void) => (
    <label className="s2-field"><span>{label}</span><input key={now} className="s2-input" maxLength={120} defaultValue={now} placeholder={hint} onBlur={(x) => { const v = x.target.value.trim(); if (v !== now) commit(v); }} onKeyDown={(x) => x.key === "Enter" && x.currentTarget.blur()} /></label>
  );
  const field = (k: TextKey, label: string, hint = "") => input(label, deck[k], hint, (v) => save({ [k]: v }));
  // ---- changes on the slides
  const elements = elementsOf(slides), stale = staleEdits(deck.edits, elements), autoText = (key: string) => elements.get(key)?.text;
  const write = async (list: Array<[string, DeckEdit | null]>, keep = true) => {
    if (keep) past.current.push(list.map(([k]) => [k, deck.edits[k] ?? null]));
    const ok = session?.doc ? await session.patch((doc: any) => {
      const next = { ...doc.deckEdits };
      for (const [k, e] of list) { if (e) next[k] = e; else delete next[k]; }
      return { ...doc, deckEdits: next };
    }) : false;
    setNote(ok ? "Tersimpan" : session?.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.");
  };
  const change = (key: string, e: DeckEdit) => void write([[key, mergeEdit(deck.edits[key], e, autoText(key))]]);
  const reset = (key: string) => { if (!elements.has(key)) setPicked(null); void write([[key, null]]); };
  const undo = () => { const last = past.current.pop(); if (last) void write(last, false); };
  /** New elements go on the slide that fills most of the window. */
  const slideInView = () => {
    const middle = window.innerHeight / 2, all = [...(sheets.current?.querySelectorAll<HTMLElement>("[data-slide]") ?? [])];
    const far = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - middle); };
    return all.sort((a, b) => far(a) - far(b))[0]?.dataset.slide ?? "cover";
  };
  const addNew = (e: DeckEdit) => { const key = `${picked?.split("/")[0] ?? slideInView()}/add-${crypto.randomUUID().slice(0, 8)}`; void write([[key, e]]); setPicked(key); return key; };
  const upload = async (file: File, asNew: boolean) => {
    const key = picked;
    setBusy(true);
    try { const src = await storePicture(project.id, file); if (asNew) addNew({ kind: "pic", src }); else if (key) change(key, { src }); }
    catch (x) { setNote((x as Error).message); }
    setBusy(false);
  };
  const copyFrom = async (from: string) => {
    setBusy(true);
    try {
      const theirs = deckMeta(await api.fetchProjectLayout(from)), take = designOnly(theirs.edits, elements), list = Object.entries(take);
      if (!list.length && !theirs.hidden.length) { setNote("Proyek itu belum punya perubahan tampilan."); return; }
      // Files belong to a project, so pictures are copied along; a link would break for people without access to the other one.
      const copied = new Map<string, string>();
      for (const src of new Set(list.flatMap(([, e]) => (e.src ? [e.src] : [])))) {
        const r = await fetch(fileUrl(from, src), { credentials: "same-origin" });
        if (!r.ok) throw new Error("Gambar dari proyek itu tidak terbaca. Tidak ada yang diubah.");
        const mine = `photo-${crypto.randomUUID()}`; await putFile(project.id, mine, await r.blob()); copied.set(src, mine);
      }
      await write(list.map(([k, e]) => [k, e.src ? { ...e, src: copied.get(e.src)! } : e]));
      await store("deck", { hidden: theirs.hidden, brandClass: theirs.brandClass });
      setNote(`${num(list.length)} perubahan tampilan disalin. Harga, klien dan angka tetap milik proyek ini.`);
    } catch (x) { setNote((x as Error).message); } finally { setBusy(false); }
  };
  const target = shownPick.el;
  keys.current = (x) => {
    if (typing || (x.target as HTMLElement).closest?.("input,textarea,select")) return;
    if ((x.ctrlKey || x.metaKey) && x.key.toLowerCase() === "z") { x.preventDefault(); undo(); return; }
    if (!picked || !target) return;
    const step = x.shiftKey ? 10 : 1, move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, number[]>)[x.key];
    if (move) { x.preventDefault(); change(picked, { x: parseFloat(target.style.left) + move[0], y: parseFloat(target.style.top) + move[1] }); }
    else if (x.key === "Delete" || x.key === "Backspace") { x.preventDefault(); if (deck.edits[picked]?.kind) reset(picked); else change(picked, { hidden: true }); setPicked(null); }
    else if (x.key === "Enter" && target.dataset.kind === "text") { x.preventDefault(); setTyping(picked); }
    else if (x.key === "Escape") setPicked(null);
  };
  const keyOf = (t: EventTarget) => (t as HTMLElement).closest<HTMLElement>("[data-e]")?.dataset.e ?? null;
  const view1 = { edits: deck.edits, fileSrc: (f: string) => fileUrl(project.id, f), editing: typing, done: (key: string, text: string) => { setTyping(null); const now = deck.edits[key]?.text ?? autoText(key); if (text !== now) change(key, { text }); } };
  const print = () => printDocument(["Proposal", project.name].join(" "), `@page{size:1440px 810px;margin:0}body{margin:0}.dk{break-after:page}.dk:last-child{break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}${DECK_CSS}`, sheets.current?.innerHTML ?? "");
  const side = (
    <>
      <button type="button" className="s2-btn is-primary is-wide" disabled={!read || lost || unsafe.length > 0 || (!!brand && !account)} onClick={print}><Printer size={14} aria-hidden="true" />{lost ? "Inverter belum terbaca" : unsafe.length ? "Listrik belum lolos" : read ? `Simpan PDF, ${kept.length} halaman` : stored === "failed" ? "Data belum terbaca" : "Menyiapkan"}</button>
      {brand && account && (!account.org || !account.org.logo) && <p className="s2-note is-warn">Pengirim di proposal: {brand.name}{account.org ? ", tanpa logo" : ""}. {account.org && !account.canManage ? "Admin perusahaan bisa melengkapinya." : <button type="button" className="s2-link" onClick={() => go("settings")}>Lengkapi data perusahaan</button>}</p>}
      {stored === "failed" && <p className="s2-note is-error">Harga atau ekonomi belum terbaca. <button type="button" className="s2-link" onClick={() => setTick((n) => n + 1)}>Coba lagi</button></p>}
      {lost && <p className="s2-note is-error">Inverter yang dipilih tidak ada di katalog, jadi angka di halaman ini memakai inverter lain. Muat ulang, atau pilih lagi di <button type="button" className="s2-link" onClick={() => go("string")}>Listrik</button>.</p>}
      {unsafe.length > 0 && <p className="s2-note is-error">{unsafe[0].label}: {unsafe[0].detail} PDF bisa disimpan setelah ini diperbaiki di <button type="button" className="s2-link" onClick={() => go("string")}>String</button>.</p>}
      <p className="s2-note" role="status">{note ?? "Pilih \"Simpan sebagai PDF\" di jendela cetak."}</p>
      {read && <Section title="Alur indikatif"><ul className="s2-checks">{flow.map((f) => <li key={f.label}><span className="s2-deck-step"><button type="button" className="s2-link" onClick={() => go(f.to)}>{f.label}</button><Status tone={FLOW[f.state][0]}>{FLOW[f.state][1]}</Status></span><small>{f.note}</small></li>)}</ul></Section>}
      <Section title="Nilai proyek">
        <NumberField label="Harga jual sebelum PPN" unit="Rp" digits={0} min={0} value={deck.value ?? NaN} onCommit={(v) => save({ value: v })} onClear={() => save({ value: null })} />
        <NumberField label="Margin kotor dari harga jual" unit="%" digits={1} min={0} max={95} value={deck.marginPct ?? NaN} onCommit={(v) => save({ marginPct: v })} onClear={() => save({ marginPct: null })} />
        <p className="s2-note">{value ? `Dipakai ${rupiah(value.idr)}, ${SOURCE[value.source]}.` : "Belum ada harga."} Kosongkan harga jual untuk memakai BoQ dan margin. {boq?.open ? `BoQ masih punya ${num(boq.open)} item tanpa harga atau jumlah.` : ""}</p>
      </Section>
      <button type="button" className="s2-btn is-wide" aria-pressed={editing} onClick={() => { setEditing(!editing); setPicked(null); setTyping(null); }}><Pencil size={14} aria-hidden="true" />{editing ? "Selesai mengubah" : "Ubah teks dan gambar"}</button>
      {stale.length > 0 && <Section title="Teks manual sudah lama"><p className="s2-note is-warn">Data proyek berubah setelah teks ini diketik.</p><ul className="s2-checks">{stale.map((k) => <li key={k}><span className="s2-deck-step"><small>{elements.get(k)!.title}: {elements.get(k)!.text!.replace(/\*\*/g, "").trim().slice(0, 60)}</small><button type="button" className="s2-link" onClick={() => reset(k)}>Pakai yang baru</button></span></li>)}</ul></Section>}
      {gaps.length > 0 && <Section title="Belum lengkap"><ul className="s2-checks">{gaps.map((g) => <li key={g.id}><small>{g.text} {g.to && <button type="button" className="s2-link" onClick={() => go(g.to!)}>Buka</button>}</small></li>)}</ul></Section>}
      <Section title="Isi proposal">
        {input("Nomor dokumen", report.no, "", (v) => void store("report", { no: v }))}
        {field("title", "Judul sampul", facts.title)}{field("place", "Lokasi", project.city ?? "")}{field("grid", "Sambungan PLN", facts.electrical[0][1])}{field("tariff", "Golongan tarif", facts.tariff)}{field("mounting", "Jenis mounting", d.ground ? "Ground Mount" : "Rooftop Mount")}
        {sites.length > 1 && <label className="s2-field"><span>Gambar lokasi</span><select className="s2-select" value={site?.id} onChange={(x) => save({ picture: x.target.value })}>{sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
        <div className="s2-checks"><label><input type="checkbox" checked={deck.brandClass} onChange={(x) => save({ brandClass: x.target.checked })} />Tulis Tier 1 dan Big 10 Brand</label></div>
      </Section>
      <Section title="Kontak">{field("contactName", "Nama")}{field("contactPhone", "Telepon")}{field("contactEmail", "Email")}<p className="s2-note">Isi untuk menimpa nama, telepon, atau email pengirim default khusus pada proposal ini.</p></Section>
      <Section title="Tampilan">
        {projects.length > 1 && <label className="s2-field"><span>Salin tampilan dari proyek lain</span><select className="s2-select" value="" disabled={busy} onChange={(x) => x.target.value && void copyFrom(x.target.value)}><option value="">{busy ? "Menyalin" : "Pilih proyek"}</option>{projects.filter((p) => p.id !== project.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        {Object.keys(deck.edits).length > 0 && <ul className="s2-checks">{Object.entries(deck.edits).map(([k, x]) => <li key={k}><span className="s2-deck-step"><small>{slides.find((s) => k.startsWith(`${s.key}/`))?.title ?? "Halaman lain"}: {elements.get(k)?.name ?? (x.kind === "pic" ? "Gambar tambahan" : x.kind ? "Teks tambahan" : "Bagian yang sudah tidak ada")}{x.hidden ? ", disembunyikan" : ""}</small><button type="button" className="s2-link" onClick={() => reset(k)}>{x.kind ? "Hapus" : "Kembalikan"}</button></span></li>)}</ul>}
      </Section>
      <Section title="Halaman"><div className="s2-checks">{slides.filter((s) => !FIXED.has(s.key)).map((s) => <label key={s.key}><input type="checkbox" checked={!deck.hidden.includes(s.key)} onChange={(x) => save({ hidden: x.target.checked ? deck.hidden.filter((h) => h !== s.key) : [...deck.hidden, s.key] })} />{s.title}</label>)}</div></Section>
    </>
  );
  return (
    <Screen label="Proposal" side={side}>
      <Title sub="Halaman proyek diisi dari Layout, Energi, BoQ dan Ekonomi. Halaman lain adalah profil perusahaan.">Proposal indikatif</Title>
      <style>{DECK_CSS}</style>
      {editing && <EditBar target={target} edit={picked ? deck.edits[picked] : undefined} busy={busy} canUndo={past.current.length > 0}
        pictures={(survey.photos ?? []).map((p) => ({ id: p.id, label: `${slotLabel(p.slot)}, ${p.name}` }))}
        change={(x) => picked && change(picked, x)} reset={() => picked && reset(picked)} hide={() => { if (picked) change(picked, { hidden: true }); setPicked(null); }}
        upload={(f, asNew) => void upload(f, asNew)} add={() => setTyping(addNew({ kind: "text", text: "Teks baru" }))} undo={undo} type={() => setTyping(picked)} />}
      <div className="s2-report"><div ref={stage} className={editing ? "s2-deck-stage is-editing" : "s2-deck-stage"} style={{ width: SLIDE_W * zoom, height: (kept.length * (SLIDE_H + GAP) - GAP) * zoom }}
        onClick={(x) => { if (editing && !typing && sheets.current?.contains(x.target as Node)) setPicked(keyOf(x.target)); }}
        onDoubleClick={() => { if (editing && target?.dataset.kind === "text") setTyping(picked); }}>
        <DeckViewContext.Provider value={view1}><div ref={sheets} style={{ width: SLIDE_W, display: "grid", gap: GAP, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
          {kept.map((s, i) => <section className="dk" key={s.key} data-slide={s.key} aria-label={`Halaman ${i + 1}, ${s.title}`}><SlideView slide={s.key}>{s.body}</SlideView></section>)}
        </div></DeckViewContext.Provider>
        {editing && picked && !typing && <Handles stage={stage} sheets={sheets} selected={picked} stamp={`${zoom} ${JSON.stringify(deck.edits[picked] ?? null)} ${kept.length}`} onPlace={change} />}
      </div></div>
    </Screen>
  );
}
