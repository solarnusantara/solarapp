// The set of drawings of a project. Which sheets there are, how many, and at what scale follows from the design.
import { IEC_AC_CABLES, acFactors } from "../../electricalEngine";
import type { Project } from "../../api";
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { KIT_LAYER, fitScale, planOf, type Plan } from "../drawings";
import { LINE_KINDS } from "../roofKit";
import { layingText, inverterRows, peSizeMm2, protection, serviceCable, mainRouteM } from "../electrical";
import { num } from "../format";
import { variantsOf } from "../roof/variants";
import { findings } from "../roof/rules";
import { spanNote } from "../roof/span";
import { groundParts, sectionOf, sectionShapes, takeoffOf } from "../ground";
import { longestSpan, mountingInputs } from "../mounting";
import { reportMeta } from "../report";
import { loadOf } from "../load";
import { siteGaps, type Gap } from "../siteData";
import { cableTable, groundingTable, loadTable, tableTable, type SheetTable } from "../sheets";
import { banner } from "../roof/banner";
import { deadLoad, loadWarnings } from "../roof/deadLoad";
import { zoneLines } from "../roof/zoneCheck";
import { bookOf, sigOf } from "../issue/model";
import { cloudEnts } from "../issue/marks";
import { areaOf, placeOf } from "./clientKop";
import { A3, FRAME, STRIP_X, TITLE, usePaper, frame, legend, north, notes, panes, scaleBar, table, tableH, heading, type Sign, ROW } from "./frame";
import { Pen, type Ent, type View } from "./pen";
import { planFit, split } from "./planFit";
import { STANDARDS, SYSTEM_TESTS, calculations, designBasis, stringTests, utilityDocuments } from "./documents";
import { unplaced } from "./place";
import { cableList, trayLegs } from "./cables";
import { spacingCheck } from "./spacing";
import { microSheets } from "./microSheets";
import { dcPeakV } from "../electrical";
import { lightning } from "../lightning";
import { joinList, joinText } from "../joins";
import { moreSheets } from "./more";
import { detail, drawPlan, planView, type PlanKind } from "./plan";
import { mountingSheets } from "./mountingSheets";
import { PER_OVERVIEW, PER_SHEET, drawOverview, drawSld, symbols } from "./sld";
import { PER_THREE_LINE, drawThreeLine } from "./threeLine";
import { stringPlan, stringsText, unequal, type StringPlan } from "./strings";
import { numberingNote, routeNote } from "../stringOpts";
import { TRAFO_KVA } from "../../pv/acPanels";
import { around } from "../../pv/turned";
import { kopOf } from "./kop";
import { arrange, groupOf, numbersFor, reword, sheetSetOf, type Group } from "./manage";
import { PAPERS, paperOf, resize, type PaperName } from "./paper";
import { drawOwn, itemsOf, ownGroup, ownNo, ownSheetsOf, ownView } from "./own";

export interface CadSheet { /** Left out means A3. */ paper?: PaperName; id: string; no: string; title: string; ents: Ent[]; view: View; scale: number | null; /** The largest scale at which it fits, when it has one to choose. */ fit?: number; /** How many of `ents` are the drawing itself; clouds and title block follow. */ body: number; /** Fingerprint where the drawing lists revisions, which must not count as a change. */ sig?: string; /** What is not on it yet, each with where it comes from. */ missing: Gap[]; /** Before it was fitted into a client's frame: what the drafter writes on and moves. */ unfitted?: { ents: Ent[]; view: View } }
/** One line of the set as the drafter arranges it, left out ones included. `def` is what the program would call it. */
export interface IndexRow { id: string; group: Group; no: string; title: string; def: { no: string; title: string }; off: boolean; own: boolean }
export interface DrawingSet { sheets: CadSheet[]; /** Left out by the drafter: drawn so they can be looked at, never printed or issued. */ off: CadSheet[]; index: IndexRow[]; /** Sheets that cannot be drawn, and why. */ blocked: Array<{ no: string; title: string; why: string }>; plan: Plan; proposed: boolean; strings: StringPlan | null }
const kitSigns = (kit: Plan["kit"]): Sign[] => (Object.keys(KIT_LAYER) as Array<keyof typeof KIT_LAYER>).filter((k) => kit.some((l) => l.kind === k)).map((k) => ({ l: KIT_LAYER[k], t: LINE_KINDS[k].label }));
const PLAN = "Gambar tata letak", SCHEME = "Diagram rangkaian";
/** Below this a string number on a module cannot be read. */
const LEGIBLE_MM = 2.4;

/** Sheets whose own scales are written in the drawing: they are laid out again for a larger paper, never just enlarged. */
const RELAID = new Set(["Detail", "Potongan"]);

export function drawingSet(given: Given): DrawingSet | null {
  const paper = paperOf((given.layout as any)?.paper);
  usePaper(paper === "A4" ? "A3" : paper);
  try {
    const set = compose(given, paper);
    if (!set || paper === "A3") return set;
    // A4 is the finished A3 sheet made smaller, frame and all; the other sizes are already laid out.
    const sized = (s: CadSheet): CadSheet => (paper === "A4" ? { ...s, ...resize(s.ents, s.view, PAPERS.A4.w / A3.w, { x: 0, y: 0 }, undefined, true), ...(s.unfitted && { unfitted: resize(s.unfitted.ents, s.unfitted.view, PAPERS.A4.w / A3.w, { x: 0, y: 0 }, undefined, true) }), scale: s.scale && s.scale * (A3.w / PAPERS.A4.w), sig: s.sig && `${s.sig}-A4`, paper } : { ...s, paper });
    return { ...set, sheets: set.sheets.map(sized), off: set.off.map(sized) };
  } finally { usePaper("A3"); }
}

type Given = { design: StudioDesign; layout: SavedLayout | null; project: Project | null; /** Whether there is an energy result to hand in. */ energy?: boolean; /** See `TitleData.owner`. */ owner?: string };

function compose(given: Given, paper: PaperName): DrawingSet | null {
  const { layout, project, design: d } = given, proposed = unplaced(d), plan = planOf(d, layout);
  if (!plan) return null;
  const s = d.solution, rows = inverterRows(d), prot = rows.map((_, i) => protection(d, rows, i)!), inputs = mountingInputs(layout), meta = reportMeta(layout), turn = Number((layout?.site as any)?.rotationDeg) || 0;
  const strings = s ? stringPlan(plan.modules, rows, s.chosenModulesPerString, s.manualStrings, d.panels.map((p) => p.id), d.stringOpts) : null;
  if (strings && s?.optimiser?.per) strings.per = s.optimiser.per;
  const date = (meta.date ? new Date(meta.date) : new Date()).toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
  const placeNote = proposed ? ["Posisi inverter dan ACDB adalah usulan otomatis, belum dikonfirmasi."] : [], placeGap: Gap[] = proposed ? [{ text: "Konfirmasi posisi inverter dan panel AC", to: "cad" }] : [];
  const many = (s?.acPanels.length ?? 1) > 1, gap = siteGaps({ ...d.site, lvmdpM: d.site.lvmdpM ?? mainRouteM(d) ?? undefined }, { many }), service = many || !rows.length ? null : serviceCable(d, rows, prot[0].incomerA);

  // What the solver checks, and what only shows once every module has its string.
  const odd = strings ? unequal(strings.strings) : [], mixed = strings?.strings.filter((x) => x.mixed) ?? [];
  const names = (l: Array<{ name: string }>) => l.slice(0, 6).map((x) => x.name).join(", ") + (l.length > 6 ? ` dan ${l.length - 6} lain` : "");
  const checks: Array<{ id: string; label: string; status: string; detail: string }> = [...(s?.validations ?? d.micro?.checks ?? []),
    ...(strings ? [
      { id: "spare", label: "Semua modul masuk string", status: strings.spare.length ? "warn" : "pass", detail: strings.spare.length ? `${strings.spare.length} modul belum tersambung ke string` : `${num(d.modules)} modul` },
      { id: "parallel", label: "String paralel sama panjang", status: odd.length ? "warn" : "pass", detail: odd.length ? `String ${names(odd)} lebih pendek dari pasangannya di MPPT yang sama` : "Per MPPT" },
      { id: "mixed", label: "Satu string, satu arah", status: mixed.length ? "warn" : "pass", detail: mixed.length ? `String ${names(mixed)} memakai modul dari dua arah` : "Tidak ada string yang melintasi bidang" }] : []),
    ...spacingCheck(d, plan.inverters)];
  checks.push(...findings(layout, plan.supports).map((f) => ({ id: `rule-${f.code}`, label: "Jalur dan jarak tepi", status: "warn", detail: f.text })));
  checks.push(...[...loadWarnings(deadLoad(d, layout)), ...zoneLines(d, layout)].map((detail, i) => ({ id: `roof-load-${i}`, label: "Beban dan angin di atap", status: "fail", detail })));
  const feeder = checks.filter((v) => (v.id === "ac-cable" || v.id === "vdrop") && v.status !== "pass").map((v) => `${v.label}: ${v.detail}`.replace(/\.?$/, "."));

  type Draft = Omit<CadSheet, "ents" | "view" | "body" | "sig"> & { type: string; pen: Pen; extra?: (p: Pen, all: Draft[]) => void; group?: Group; own?: boolean; renamed?: boolean; scaleText?: string };
  const build = () => {
  let drafts: Draft[] = [];
  const blocked: DrawingSet["blocked"] = [];

  /** A plan with its table below, strip beside, and scale chosen for the room that is left. */
  const planSheet = (o: { id: string; no: string; title: string; kind: PlanKind; table?: SheetTable | null; signs: Sign[]; notes: string[]; missing: Gap[]; strip?: (p: Pen, y: number) => number; only?: Plan }) => {
    const src = o.only ?? plan, tables = o.table ? split({ ...o.table, rows: o.table.rows.map((r) => r.map((c) => (c === "-" ? "belum ada" : c))) }) : [undefined];
    const { bottom, own, view } = planFit(src, o.kind, tables[0], Number((layout?.settings as any)?.sheetScales?.[o.id])), p = new Pen(view);
    drawPlan(p, src, o.kind, { north: turn, strings });
    panes(p, bottom);
    scaleBar(p, FRAME.x0 + 6, bottom - 4, view.scale);
    north(p, FRAME.x1 - 13, 27, turn);
    if (tables[0]) table(p, FRAME.x0 + 4, bottom + 2, 202, tables[0]);
    let y = legend(p, 14, o.signs);
    y = Math.max(y, 40);
    if (o.strip) y = o.strip(p, y);
    y = notes(p, y, "Catatan", ["Ukuran dalam mm, kecuali disebut lain. Jangan mengukur dari kertas.", ...o.notes]);
    if (o.missing.length) notes(p, y, "Data yang belum ada", o.missing.map((m) => m.text));
    drafts.push({ id: o.id, no: o.no, title: o.title, type: PLAN, scale: view.scale, fit: own.scale, missing: o.missing, pen: p });
    tables.slice(1).forEach((t, i) => { const q = new Pen(); table(q, FRAME.x0 + 4, FRAME.y0 + 4, 382, t!); drafts.push({ id: `${o.id}-${i + 2}`, no: `${o.no}-${i + 2}`, title: `${o.title}, tabel lanjutan`, type: "Tabel", scale: null, missing: [], pen: q }); });
  };

  let addThreeLine = () => {};
  let routePlans: (o: Parameters<typeof planSheet>[0]) => void = planSheet;
  const slope = plan.blocks.some((b) => b.tilt), outlined = plan.blocks.some((b) => b.outline.length > 2), rail = d.ground ? "gording" : "rel";
  const base: Sign[] = [...(outlined ? [{ l: "SEGMEN", t: "Tepi area atap atau segmen" } as Sign] : []), { l: "PV_MODUL", as: "box", t: "Modul surya" }];
  const hard = plan.keepouts.some((k) => !k.path), paths = plan.keepouts.some((k) => k.path);
  const around2: Sign[] = [...(hard ? [{ l: "PENGHALANG", as: "cross", t: "Penghalang" } as Sign] : []), ...(paths ? [{ l: "JALUR_JALAN", as: "box", t: "Jalur jalan" } as Sign] : [])];
  const flat = layout?.segments?.some((x) => x.slopeNorth === undefined && Number(x.tilt) > 3 && x.visible !== false) && !d.ground;

  // GN-002, a list of what still has to be handed in, not only of what was drawn.
  const basisOf = s ?? (d.micro && d.config && { tMinC: d.config.tMinC, tMaxCellC: d.config.tMaxCellC, acFactors: acFactors(IEC_AC_CABLES[0], d.config, 1), inverter: { acVoltage: d.micro.vac ? `${num(d.micro.vac)} V per cabang` : "" } as never });
  if (basisOf) {
    const p = new Pen(), a = utilityDocuments(d.dcKwp ?? 0, { energy: !!given.energy, load: !!loadOf(layout), site: d.site });
    table(p, 24, table(p, 24, 14, 170, STANDARDS) + 4, 170, designBasis(d, basisOf as never));
    // The regulation is about roofs; a plant on the ground follows its own procedure.
    if (!d.ground) { const y = table(p, 202, 14, 204, a); p.lines(202, y + 4, 200, "Daftar menurut Permen ESDM 2/2024, Lampiran II, kelas kapasitas dari daya DC. PLTS atap wajib punya SLO atau pernyataan pemenuhan SLO menurut Pasal 24 dan 25."); }
    drafts.push({ id: "basis", no: "GN-002", title: d.ground ? "Dasar desain" : "Dasar desain dan dokumen PLN", type: "Daftar", scale: null, missing: d.ground ? [] : a.gaps, pen: p });
  }

  // PV-001
  planSheet({
    id: "layout", no: "PV-001", title: "Tata letak modul", kind: "layout",
    table: { title: "Blok modul", widths: [0.07, 0.09, 0.12, 0.12, 0.13, 0.23, 0.11, 0.13], head: ["Blok", "Modul", "kWp", "Kemiringan", "Azimut", "Ukuran modul (mm)", "Celah (mm)", "Tepi bebas (mm)"], notes: [],
      rows: [...plan.blocks.map((b) => [b.name, num(b.modules), num(b.kwp, 2), b.tilt === null ? "belum diisi" : `${num(b.tilt, 1)}°`, b.azimuth === null ? "belum diisi" : `${num(b.azimuth, 0)}°`, `${Math.round(b.moduleW)} × ${Math.round(b.moduleH)}`, num(b.gap, 0), b.setbackRange ? `${num(b.setbackRange[0])} sampai ${num(b.setbackRange[1])}` : num(b.setback, 0)]), ["Total", num(d.modules), num(d.dcKwp, 2), "", "", "", "", ""]] },
    signs: [...(plan.site ? [{ l: "BATAS_AREA", t: "Batas area" } as Sign] : []), ...base, ...(plan.off?.length ? [{ l: "MODUL_MATI", as: "cross", t: "Modul dimatikan, tidak dihitung" } as Sign] : []), ...around2, ...kitSigns(plan.kit), ...(slope ? [{ l: "PV_BLOK", t: "Huruf blok, panah ke arah turun lereng" } as Sign] : [])],
    notes: [
      ...(plan.kit.some((l) => l.proposed) ? ["Jalur tali pengaman, pipa dan tray adalah usulan otomatis, belum dicek dengan atap."] : []),
      d.ground ? "Meja digambar sebesar ukuran datasheet. Lebar meja di tanah dan jarak bebasnya ada di tabel potongan." : flat ? "Blok lama digambar sebesar ukuran datasheet, belum dipendekkan oleh kemiringan." : "Denah adalah proyeksi datar. Modul di bidang miring tampak lebih pendek dari ukuran datasheetnya.",
      ...(plan.off?.length ? [`${num(plan.off.length)} modul diarsir dimatikan: tidak masuk jumlah, string, maupun daftar material.`] : []),
      ...findings(layout, plan.supports).map((f) => `PERIKSA: ${f.text}`),
      ...(d.coords ? [`Titik proyek ${num(d.coords.lat, 6)}, ${num(d.coords.lng, 6)} (WGS 84).`] : []),
      `Modul ${d.module ? `${d.module.manufacturer} ${d.module.model}` : `${num(d.moduleWatts)} Wp`}.`,
      ...(plan.away ? [`${plan.away} penghalang atau jalur jalan lebih dari 5 m di luar array tidak digambar.`] : []),
    ],
    missing: [...(d.coords ? [] : [{ text: "Lokasi proyek", to: "location" as const }]), ...(d.moduleChosen ? [] : [{ text: "Tipe modul pasti, sekarang dicocokkan dari daya dan ukuran", to: "components" as const }]), ...(outlined ? [] : [{ text: "Garis tepi atap", to: "layout" as const }])],
    strip: (p, y) => (plan.blocks[0] ? detail(p, y, plan.blocks[0], { rails: null, title: `Detail modul blok ${plan.blocks[0].name}` }) : y),
  });

  // PV-002: one sheet while the numbers can be read, otherwise one for every block.
  if (s && strings) {
    const wiring: SheetTable = {
      title: "String per inverter", widths: [0.1, 0.24, 0.13, 0.1, 0.43], head: ["Inverter", "String × modul", "kWp", "Tegangan", "MPPT: nomor string"], notes: [],
      rows: rows.map((r) => { const mine = strings.strings.filter((x) => x.inverter === r.index); return [r.label, stringsText(mine), num((mine.reduce((a, x) => a + x.at.length, 0) * d.moduleWatts) / 1000, 2), `${num(dcPeakV(s), 0)} V`, r.mppt.map((m) => { const on = mine.filter((x) => x.mppt === m.mppt).map((x) => (d.stringOpts?.naming ? x.name : x.seq)); return `${m.mppt}: ${on.length > 1 ? `${on[0]}${d.stringOpts?.naming ? " sampai " : "-"}${on.at(-1)}` : on[0]}`; }).join("; ")]; }),
    };
    const common = {
      kind: "string" as const, table: wiring,
      signs: [...base, { l: "STRING", t: "Urutan modul dalam satu string" }, { l: "STRING", as: "dot", t: "Ujung plus" }, { l: "STRING", as: "ring", t: "Ujung minus" }, ...(s.optimiser?.per ? [{ l: "STRING", as: "box", t: "Optimiser" } as Sign] : []), ...(strings.spare.length ? [{ l: "SISA_MODUL", as: "cross", t: "Modul belum masuk string" } as Sign] : [])] as Sign[],
      notes: [
        numberingNote(d.stringOpts),
        s.optimiser ? `Tegangan adalah batas DC inverter; tegangan string diatur optimiser. ${s.optimiser.per ? `Satu optimiser tiap ${s.optimiser.per} modul berurutan dari ujung plus, kotak kecil di denah adalah optimisernya.` : "Jumlah modul per optimiser belum diisi."}` : `Tegangan adalah Voc string terpanjang pada ${num(s.tMinC)} °C.`, routeNote(d.stringOpts),
        ...(strings.spare.length ? [`${strings.spare.length} modul belum tersambung ke string. Kurangi modulnya atau ubah jumlah modul per string.`] : []),
        ...(odd.length ? [`String ${names(odd)} lebih pendek dari pasangan paralelnya di MPPT yang sama. Pindahkan ke MPPT sendiri.`] : []),
        ...(mixed.length ? [`String ${names(mixed)} memakai modul dari bidang dengan arah berbeda. Arusnya mengikuti bidang yang paling gelap.`] : []), ...placeNote,
      ],
      missing: [...placeGap, ...(d.inverterChosen ? [] : [{ text: "Pilihan inverter, sekarang saran otomatis", to: "string" as const }])],
    };
    const smallest = Math.min(...plan.modules.map((m) => Math.min(m.w, m.h))), whole = fitScale(plan.view, { w: 257, h: 180 });
    if (smallest / whole >= LEGIBLE_MM || plan.blocks.length < 2) planSheet({ id: "string", no: "PV-002", title: "Rencana string", ...common });
    else plan.blocks.forEach((b, i) => {
      const box = around([b, ...b.outline.map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))]);
      planSheet({ id: `string-${b.name}`, no: `PV-002-${b.name}`, title: `Rencana string blok ${b.name}`, ...common, table: i ? null : wiring, only: partOf(plan, i, box) });
    });
  }

  // PV-003
  const kinds = [...new Set(plan.blocks.map((b) => b.railDown))], count = (v: number | null) => (v === null ? "belum ada" : num(v));
  const parts = d.ground ? groundParts(layout, d) : [];
  planSheet({
    id: "mounting", no: "PV-003", title: d.ground ? "Rencana gording dan tiang" : "Rencana rel", kind: "mounting",
    table: mountTable(d, layout, plan, count),
    signs: [...base, { l: "REL", t: d.ground ? "Gording" : "Rel" }, ...(plan.purlins.length ? [{ l: "FONDASI", t: "Gording atap" } as Sign] : []), ...(plan.splices.length ? [{ l: "REL", as: "tick", t: `Sambungan ${rail}, batang ${num(inputs.railStockM, 1)} m` } as Sign] : []), ...(plan.supports.length ? [{ l: "DUDUKAN", as: "ring", t: `Dudukan, jarak terpanjang ${num(longestSpan(takeoffOf(d.ground, d.roofPanels, inputs)) / 1000, 2)} m` } as Sign] : []), ...(plan.posts.length ? [{ l: "TIANG", as: "ring", t: "Tiang" } as Sign] : [])],
    notes: [
      inputs.railOffsetMm ? `Dua ${rail} per baris, ${num(inputs.railOffsetMm)} mm dari ujung modul.` : `Dua ${rail} per baris pada seperempat sisi modul.`,
      ...(inputs.clampMinMm != null && inputs.clampMaxMm != null ? [`Zona clamp manual modul ${num(inputs.clampMinMm)} sampai ${num(inputs.clampMaxMm)} mm dari ujung.`] : ["Zona clamp yang diizinkan ada di manual modul."]),
      ...takeoffOf(d.ground, d.roofPanels, inputs).issues.map((x) => x.text),
      ...[spanNote(layout)].filter((x): x is string => !!x),
      ...(!d.ground && kinds.includes(true) ? ["Rel searah lereng memotong gording atap, jadi dudukan bisa jatuh di tiap gording."] : []),
      ...(!d.ground && kinds.includes(false) ? ["Rel melintang lereng sejajar gording atap. Beban satu rel jatuh ke satu gording, jadi letak gording harus dicek dulu."] : []),
      ...(d.ground ? (d.site.frame ? [`Profil rangka: ${d.site.frame}.`] : []) : gap.purlin.length ? [] : [`Gording atap ${d.site.purlinDir!.toLowerCase()}, tiap ${num(d.site.purlinPitchMm)} mm, yang pertama ${num(d.site.purlinFirstMm)} mm dari tepi.`]),
      "Jarak dudukan dan pengencang ditetapkan ahli struktur.",
    ],
    missing: d.ground ? [...(plan.posts.length ? [] : [{ text: "Jarak dan jumlah tiang, dari ahli struktur", to: "mounting" as const }]), ...gap.frame] : [...(inputs.supportSpacingM ? [] : [{ text: "Jarak dudukan atap, dari ahli struktur", to: "mounting" as const }]), ...gap.purlin],
    strip: (p, y) => { const b = plan.blocks[0]; return b ? detail(p, y, b, { rails: d.ground ? "x" : b.moduleW <= b.moduleH ? "x" : "y", title: `Detail ${rail} blok ${b.name}`, offset: inputs.railOffsetMm }) : y; },
  });

  if (d.ground) {
    const first = parts.reduce<(typeof parts)[number] | null>((a, q) => (!a || q.slopeM > a.slopeM ? q : a), null), section = first && sectionOf(first, inputs);
    if (!section) blocked.push({ no: "PV-004", title: "Potongan meja", why: "Isi jarak bebas ke tanah di Struktur dan mounting" });
    else {
      const { shapes, labels, box: b } = sectionShapes(section), t = tableTable(d, layout), bottom = Math.min(TITLE.y, FRAME.y1 - tableH(t) - 4), area = { w: STRIP_X - 40, h: bottom - FRAME.y0 - 20 };
      const scale = fitScale({ x: 0, y: 0, w: (b.x1 - b.x0) * 1000, h: (b.y1 - b.y0) * 1000 }, area), p = new Pen({ scale, px: FRAME.x0 + 8 + (area.w - ((b.x1 - b.x0) * 1000) / scale) / 2, py: FRAME.y0 + 8 + (area.h - ((b.y1 - b.y0) * 1000) / scale) / 2, mx: b.x0 * 1000, my: -b.y1 * 1000 });
      for (const q of shapes) p.mLine(q.layer === "MODUL" ? "PV_MODUL" : q.layer, q.points.map(([x, y]) => ({ x: x * 1000, y: -y * 1000 })));
      for (const l of labels) p.text(p.X(l.x * 1000) + (l.side ?? 0) * 1.5, p.Y(-l.y * 1000) + 1, l.text, { h: 2.5, a: l.side ? (l.side < 0 ? "e" : undefined) : "m" });
      panes(p, bottom); scaleBar(p, FRAME.x0 + 6, bottom - 4, scale); table(p, FRAME.x0 + 4, bottom + 2, 202, t);
      const missing = [...gap.foundation, ...gap.frame], y = legend(p, 14, [{ l: "TANAH", t: "Muka tanah" }, { l: "PV_MODUL", t: "Modul surya" }, { l: "RANGKA", t: "Gording, rafter dan tiang, skema" }, { l: "FONDASI", t: "Fondasi, skema" }]);
      const end = notes(p, y, "Catatan", [...t.notes, ...(d.site.foundation ? [`Fondasi: ${d.site.foundation}.`] : [])]);
      if (missing.length) notes(p, end, "Data yang belum ada", missing.map((m) => m.text));
      drafts.push({ id: "section", no: "PV-004", title: "Potongan meja", type: "Potongan", scale, missing, pen: p });
    }
  }

  drafts.push(...mountingSheets(d, layout, plan));

  // EL-001, five inverters a sheet. More than one AC panel: an overview first, then every panel by itself.
  if (s && strings && rows.length) {
    const kvaOf = (amps: number, vac: number) => TRAFO_KVA.find((k) => k >= (Math.sqrt(3) * vac * amps) / 1000) ?? null;
    const missing = [...gap.short, ...gap.supply, ...gap.dc, ...placeGap];
    const arrayData = (p: Pen, y: number) => table(p, STRIP_X, y, 102, { title: "Data array", widths: [0.52, 0.48], head: ["Hal", "Nilai"], rows: [
      ["Tipe modul", s.moduleSpec.model], ["Jumlah modul", num(d.modules)], ["Jumlah string", num(strings.strings.length)], ["Modul per string", num(s.chosenModulesPerString)],
      ...(s.optimiser ? [["Optimiser", s.optimiser.units === null ? "belum ada" : `${num(s.optimiser.units)} unit`], ["Tegangan string", "diatur optimiser"]] : [[`Voc string, ${num(s.tMinC)} °C`, `${num(s.stringVocColdV, 1)} V`], ["Vmp string, STC", `${num(s.stringVmpNomV, 1)} V`], ["Isc string, STC", `${num(s.moduleSpec.isc, 2)} A`]]), ["Batas DC inverter", `${num(s.inverter.maxDcVoltageV)} V`], ["Rasio DC/AC", num(s.dcAcRatio, 2)]] }) + 4;
    const panels = s.acPanels.map((q) => ({ ...q, kva: kvaOf(q.amps, rows[q.units[0]].vac) }));
    if (many) for (let page = 0; page < Math.ceil(panels.length / PER_OVERVIEW); page++) {
      const p = new Pen(), part = panels.slice(page * PER_OVERVIEW, (page + 1) * PER_OVERVIEW);
      drawOverview(p, { rows, prot, panels, page });
      panes(p, TITLE.y);
      table(p, FRAME.x0 + 4, TITLE.y + 2, 202, { title: "Panel AC dan trafo", widths: [0.14, 0.36, 0.16, 0.16, 0.18], head: ["Panel", "Inverter", "Arus", "Incomer", "Trafo"], rows: part.map((q, i) => [`ACDB-${page * PER_OVERVIEW + i + 1}`, spans(q.units.map((u) => u + 1)), `${num(q.amps, 0)} A`, v0(prot[q.units[0]].incomerA, "A"), v0(q.kva, "kVA")]) });
      let y = symbols(p, STRIP_X, heading(p, 14, "Simbol"), !!s.optimiser);
      if (!page) y = arrayData(p, y);
      y = notes(p, y, "Catatan", ["Inverter dibagi ke panel AC menurut letaknya, sampai incomer paling besar 4.000 A.", "Trafo diambil dari deret IEC 60076-1, sama atau di atas jumlah daya semu inverter.", "Garis putus-putus adalah usulan sampai syarat sambung PLN ada."]);
      if (!page && missing.length) notes(p, y, "Data yang belum ada", missing.map((m) => m.text));
      drafts.push({ id: page ? `sld-${page + 1}` : "sld", no: page ? `EL-001-${page + 1}` : "EL-001", title: "Diagram satu garis sistem", type: SCHEME, scale: null, missing: page ? [] : missing, pen: p });
    }
    panels.forEach((q, k) => {
      const mine = many ? rows.filter((r) => r.panel === k) : rows, base = many ? `EL-001-P${k + 1}` : "EL-001";
      for (let page = 0; page < Math.ceil(mine.length / PER_SHEET); page++) {
        const p = new Pen(), first = !page && !k;
        drawSld(p, { joins: joinList(d, rows), rows: mine, prot, solution: s, strings, page, site: d.site, service, ...(many ? { of: { no: k + 1, count: panels.length, kva: q.kva } } : {}) });
        panes(p, TITLE.y);
        table(p, FRAME.x0 + 4, TITLE.y + 2, 202, { title: "Jadwal kabel", widths: [0.08, 0.2, 0.3, 0.1, 0.1, 0.1, 0.12], head: ["Kabel", "Dari, ke", "Jenis", "Panjang", "Arus", "KHA", "Drop"], rows: mine.slice(page * PER_SHEET, (page + 1) * PER_SHEET).map((r) => { const n = r.label.replace("INV-", ""), pe = peSizeMm2(s.acCable.sizeMm2); return [`WA${n}`, `${r.label}, ${many ? `ACDB-${k + 1}` : "ACDB"}`, `${s.acCable.label} + PE ${num(pe, pe % 1 ? 1 : 0)}`, r.acLengthM === null ? "belum ada" : `${num(r.acLengthM, 1)} m`, `${num(r.ibA, 1)} A`, `${num(s.acIzA)} A`, r.acDropPct === null ? "belum ada" : `${num(r.acDropPct, 2)}%`]; }).concat([["WD", "String, inverter", `${s.stringCable.label}, plus dan minus`, "lihat gambar", s.optimiser ? (s.optimiser.iOut === null ? "belum ada" : `${num(s.optimiser.iOut, 1)} A`) : `${num(s.moduleSpec.imp, 1)} A`, `${num(s.stringCable.ampacityA)} A`, `${num(Math.max(...mine.map((r) => r.dcDropPct)), 2)}% paling besar`]]) });
        let y = symbols(p, STRIP_X, heading(p, 14, "Simbol"), !!s.optimiser);
        if (first && !many) y = arrayData(p, y);
        y = notes(p, y, "Catatan", [`Huruf kode: W kabel, Q pemutus dan pemisah, F proteksi. Angka terakhir nomor inverter.`, `Kemampuan kabel AC ${num(s.acIzA)} A. ${layingText(s)}.`, ...feeder, ...(s.acCable.id !== s.acCableAuto.id ? [`Kabel AC tersimpan ${num(s.acCable.sizeMm2)} mm². Hasil hitungan untuk MCCB dan drop tegangan: ${num(s.acCableAuto.sizeMm2)} mm².`] : []), ...(strings.spare.length && first ? [`${strings.spare.length} modul belum tersambung ke string.`] : []), ...joinList(d, rows).filter((j) => mine.slice(page * PER_SHEET, (page + 1) * PER_SHEET).some((r) => r.index === j.inverter)).slice(0, 6).map((j) => `${joinText(j)}.`)]);
        if (first && !many && missing.length) notes(p, y, "Data yang belum ada", missing.map((m) => m.text));
        drafts.push({ id: `sld${many ? `-p${k + 1}` : ""}${page ? `-${page + 1}` : ""}`, no: page ? `${base}-${page + 1}` : base, title: many ? `Diagram satu garis ACDB-${k + 1}` : "Diagram satu garis", type: SCHEME, scale: null, missing: first && !many ? missing : [], pen: p });
      }
    });
    const threeLine = () => panels.forEach((q, k) => {
      const mine = rows.filter((r) => q.units.includes(r.index)), p = new Pen(), name = many ? `ACDB-${k + 1}` : "ACDB", rest = mine.slice(PER_THREE_LINE);
      if (!mine.length) return;
      drawThreeLine(p, { rows: mine, prot, solution: s, panel: name, site: d.site, trafo: many ? `Trafo TR${k + 1}${q.kva ? `, ${num(q.kva)} kVA` : ""}` : null });
      panes(p, TITLE.y);
      let y = legend(p, 14, [{ l: "KABEL_AC", t: "Fase dan netral" }, { l: "PE", t: "Konduktor pelindung (PE)" }, { l: "KABEL_DC", t: "Kabel DC" }, { l: "BUSBAR", t: "Busbar" }, { l: "BELUM_ADA", t: "Butuh data survey, PLN atau datasheet" }, { l: "BATAS_PANEL", t: "Batas satu panel" }]);
      y = notes(p, y, "Catatan", ["Titik hitam adalah sambungan. Garis yang bersilang tanpa titik tidak tersambung.", "Jumlah kutub mengikuti gambar ini. Kalau sistem pembumian di lokasi TT, pemutusan netral ditinjau lagi.", ...(rest.length ? [`${spans(rest.map((r) => r.index + 1))} disambung dengan cara yang sama. Ukuran tiap cabang ada di EL-001.`] : []), ...placeNote]);
      const gaps = [...gap.short, ...gap.earthing, ...gap.panel];
      if (gaps.length) notes(p, y, "Data yang belum ada", gaps.map((m) => m.text));
      drafts.push({ id: many ? `three-p${k + 1}` : "three", no: many ? `EL-005-P${k + 1}` : "EL-005", title: many ? `Diagram tiga garis ${name}` : rows[0].threePhase ? "Diagram tiga garis" : "Diagram pengawatan AC", type: SCHEME, scale: null, missing: k ? [] : gaps, pen: p });
    });
    addThreeLine = threeLine;
    // One plan for the whole roof, or one per AC panel once the routes would be too small to follow.
    const near = (k: number): Plan => {
      const q = plan.panels[k], used = new Set(plan.modules.filter((m) => q.units.includes(m.inverter)).map((m) => m.block)), modules = plan.modules.filter((m) => used.has(m.block)), inverters = q.units.map((u) => plan.inverters[u]), names = new Set(inverters.map((i) => i.label)), blocks = plan.blocks.filter((_, i) => used.has(i));
      const box = around(modules), view = around([box, ...blocks.flatMap((b) => b.outline).concat(inverters, [q]).map((c) => ({ x: c.x, y: c.y, w: 0, h: 0 }))]), inside = (c: { x: number; y: number }) => c.x >= view.x && c.x <= view.x + view.w && c.y >= view.y && c.y <= view.y + view.h;
      return { ...plan, modules, blocks, inverters, panels: [q], cables: plan.cables.filter((c) => names.has(c.label)), rails: plan.rails.filter((r) => inside({ x: r.x1, y: r.y1 }) && inside({ x: r.x2, y: r.y2 })), bonds: plan.bonds.filter(inside), keepouts: plan.keepouts.filter((c) => inside(c) && inside({ x: c.x + c.w, y: c.y + c.h })), site: null, box, view };
    };
    const perPanel = (o: Parameters<typeof planSheet>[0], rowsOf?: (k: number) => SheetTable) => { if (!many || plan.panels.length < 2) planSheet(o); else plan.panels.forEach((_, k) => planSheet({ ...o, id: `${o.id}-p${k + 1}`, no: `${o.no}-P${k + 1}`, title: `${o.title} ACDB-${k + 1}`, only: near(k), table: rowsOf ? rowsOf(k) : k ? null : o.table, missing: k ? [] : o.missing })); };
    routePlans = perPanel;
    const routes = cableTable(d, rows, layout);
    perPanel({ id: "cable", no: "EL-002", title: "Jalur kabel AC", kind: "cable", table: routes, signs: [...base, ...around2, { l: "INVERTER", as: "box", t: "Inverter dan panel AC (ACDB)" }, { l: "KABEL_AC", t: "Kabel AC, WA1 dari INV-1" }, ...kitSigns(plan.kit.filter((l) => l.kind === "tray"))], notes: [...routes.notes, "Kabel WA1 dari INV-1, WA2 dari INV-2, dan seterusnya.", ...feeder, ...placeNote], missing: [...placeGap, ...gap.drop] }, (k) => cableTable(d, rows.filter((r) => r.panel === k), layout));
  } else if (d.micro) drafts.push(...microSheets(d, plan));
  else blocked.push({ no: "EL-001", title: "Diagram satu garis", why: "Inverter belum ada" }, { no: "EL-002", title: "Jalur kabel AC", why: "Inverter belum ada" });

  const earth = groundingTable(d, layout, rows);
  routePlans({ id: "earth", no: "EL-003", title: "Pembumian dan bonding", kind: "earth", table: earth, signs: [...base, { l: "REL", t: d.ground ? "Gording" : "Rel" }, { l: "BONDING", as: "ring", t: `Titik bonding ${rail} ke PE` }, ...(plan.cables.length ? [{ l: "PE", t: "PE, satu jalur dengan kabel AC" } as Sign] : [])], notes: [...earth.notes, "Semua bagian konduktif terbuka yang dibumikan terhubung ekuipotensial ke satu titik.", ...placeNote], missing: [...(d.pins?.some((q) => q.kind === "electrode") || d.site.earthRods ? [] : [{ key: "earthRods" as const, text: "Jumlah elektroda bumi" }]), ...(d.site.earthMm2 ? [] : [{ key: "earthMm2" as const, text: "Penampang penghantar pembumian" }]), ...(d.rodOhm === null ? [{ text: "Ukuran batang elektroda dan resistivitas tanah", to: "cad" as const }] : []), ...gap.electrode, ...gap.pe, ...lightning(d.site).missing, ...placeGap] });
  if (s && strings && rows.length) {
    const p = new Pen();
    const y = table(p, 24, 14, 382, calculations(s, rows, prot, d.site, service), 6);
    p.lines(24, y + 5, 200, `ρ pada 70 °C: tembaga 0,0217, aluminium 0,0355 Ω·mm²/m. Modul ${s.moduleSpec.model}, inverter ${s.inverter.model}. Baris drop tegangan dan arus memakai inverter dengan nilai terbesar.`);
    drafts.push({ id: "calc", no: "EL-004", title: "Hitungan listrik", type: "Hitungan", scale: null, missing: gap.short, pen: p });
    addThreeLine();
    // Rows wide enough to write in by hand.
    const tests = stringTests(s, strings), room = 34;
    for (let i = 0, page = 1; i < tests.rows.length; i += room, page++) { const q = new Pen(); table(q, 24, 14, 382, { ...tests, rows: tests.rows.slice(i, i + room) }, 6); drafts.push({ id: `test-${page}`, no: `TS-001${page > 1 ? `-${page}` : ""}`, title: "Formulir uji string", type: "Formulir uji", scale: null, missing: [], pen: q }); }
    const q = new Pen(), end = table(q, 24, 14, 382, SYSTEM_TESTS, 9);
    q.lines(24, end + 5, 200, "Nilai batas, tegangan uji dan urutan uji menurut IEC 62446-1. Voc dan Isc ukur dikoreksi ke STC sebelum dibandingkan dengan nilai di TS-001.");
    drafts.push({ id: "system-test", no: "TS-002", title: "Formulir uji sistem", type: "Formulir uji", scale: null, missing: [], pen: q });
  }
  const load = loadTable(d, layout), alarms = [...loadWarnings(deadLoad(d, layout)), ...zoneLines(d, layout)];
  planSheet({ id: "load", no: "ST-001", title: "Beban mati di atap", kind: "load", table: load, signs: base, notes: load.notes.filter((n) => !n.startsWith("PERINGATAN")), missing: gap.approval, strip: (p, y) => banner(p, y, alarms) });

  const list = cableList(d, rows);
  drafts.push(...moreSheets({ design: d, layout, project, plan, rows, list, legs: trayLegs(d, layout, list), turn, energy: !!given.energy, drawn: drafts.map((q) => q.no) }));
  // Numbers stay in their series; the list reads in order.
  const rank = ["GN", "PV", "CV", "EL", "SG", "TS", "ST", "BQ", "DOC"];
  drafts.sort((a, b) => rank.indexOf(a.no.split("-")[0]) - rank.indexOf(b.no.split("-")[0]));
  return { drafts, blocked };
  };
  const made = build(), blocked = made.blocked;
  let drafts = made.drafts;
  /** Tables, diagrams and forms have no scale: composed on A3, then enlarged to fill the paper, clear of the title block. */
  const enlarge = (q: Draft): Draft => {
    const k = Math.min((PAPERS[paper].w - 30) / 390, (PAPERS[paper].h - 20) / 277), big = resize(q.pen.ents, q.pen.view, k, { x: FRAME.x0, y: FRAME.y0 }), pen = new Pen(big.view);
    for (const e of big.ents) pen.ents.push(e);
    return { ...q, pen };
  };
  if (paper === "A2" || paper === "A1") {
    usePaper("A3");
    const small = build().drafts;
    usePaper(paper);
    const wide = new Map(drafts.map((q) => [q.id, q]));
    drafts = small.map((q) => { const w = wide.get(q.id); return w && (w.scale !== null || RELAID.has(w.type)) ? w : enlarge(q); });
  }

  // Where things the drafter placed are measured; an A4 sheet is composed as A3.
  const width = paper === "A4" ? A3.w : PAPERS[paper].w;
  /** What the drafter wrote on a sheet the program drew. */
  const written = (id: string, pen: Pen) => {
    const items = itemsOf(layout, id, width).filter((i) => i.t !== "view"), pane = pen.view.pane;
    if (items.length) for (const e of drawOwn(items, { plan, strings, north: turn, world: plan.draw, ...(pane && { under: { ...pane, scale: pen.view.scale } }) }).ents) pen.ents.push(e);
  };
  const mine: Draft[] = ownSheetsOf(layout).map((o) => {
    const made = drawOwn(itemsOf(layout, o.id, width), { plan, strings, north: turn, world: plan.draw }), pen = new Pen(ownView(made.panes));
    for (const e of made.ents) pen.ents.push(e);
    return { id: o.id, no: ownNo(o), title: o.title, type: "Gambar", group: ownGroup(o), own: true, renamed: true, scale: made.scales.length === 1 ? made.scales[0] : null, scaleText: made.scales.length > 1 ? "Sesuai gambar" : undefined, missing: [], pen };
  });
  // The drafter's set: order, numbers, titles and what is left out.
  const cfg = sheetSetOf(layout), head = { id: "cover", no: "GN-001", title: "Daftar gambar dan data sistem", group: "GN" as Group, own: false };
  const listed = [head, ...arrange([...drafts, ...mine].map((q) => ({ ...q, group: q.group ?? groupOf(q.no) })), cfg.order)];
  const numbers = numbersFor(listed, cfg.sheets);
  const index: IndexRow[] = listed.map((q) => ({ id: q.id, group: q.group!, no: numbers.get(q.id)!, title: cfg.sheets[q.id]?.title ?? q.title, def: { no: q.no, title: q.title }, off: q.id !== "cover" && !!cfg.sheets[q.id]?.off, own: !!q.own }));
  const moved = new Map<string, string | null>();
  for (const q of index) if (!q.own && (q.off || q.no !== q.def.no)) moved.set(q.def.no, q.off ? null : q.no);
  const say = reword(moved), rowOf = new Map(index.map((q) => [q.id, q]));
  const renumber = (p: Pen) => { if (moved.size) p.ents.forEach((e, i) => { if (e.k !== "text") return; const t = say(e.t); if (t !== e.t) p.ents[i] = { ...e, t }; }); };
  const finish = (q: Draft): Draft => {
    if (!q.own) { renumber(q.pen); written(q.id, q.pen); }
    const r = rowOf.get(q.id)!;
    return { ...q, no: r.no, title: r.title, renamed: q.renamed || r.no !== q.no || r.title !== q.title };
  };
  const arranged = (listed.slice(1) as Draft[]).map(finish);
  drafts = arranged.filter((q) => !rowOf.get(q.id)!.off);
  const left = arranged.filter((q) => rowOf.get(q.id)!.off);
  /** A sheet that changed its number or title reads differently, so it is issued again. */
  const mark = (q: Draft): Ent[] => [...q.pen.ents, { k: "text", l: "TEKS", x: 0, y: 0, h: 0, t: `${q.no} ${q.title}` }];
  const sigs = new Map(drafts.filter((q) => q.renamed).map((q) => [q.id, sigOf(mark(q))]));

  // The cover comes first and lists what follows, so it is made last.
  usePaper("A3");
  const cover = new Pen(), verdict = { pass: "Lolos", warn: "Perlu dicek", fail: "Tidak lolos" } as Record<string, string>;
  const top = rowOf.get("cover")!, all = [{ no: top.no, title: top.title, scale: null as number | null }, ...drafts], half = 134;
  const x2 = 24 + half + 8;
  let y = table(cover, x2, 14, 240 - 0, { title: "Data sistem", widths: [0.3, 0.7], head: ["Hal", "Nilai"], rows: [
    ["Proyek", project?.name ?? "belum diisi"], ...variantsOf(layout as any).filter((v) => v.active).map((v) => ["Varian layout", v.name]), ["Klien", project?.client_name || "belum diisi"], ["Alamat", d.address && d.address !== project?.name ? d.address : "belum diisi"], ["Koordinat", d.coords ? `${num(d.coords.lat, 6)}, ${num(d.coords.lng, 6)}` : "belum diisi"],
    ["Daya DC, STC", `${num(d.dcKwp, 2)} kWp`], ["Daya AC", s ? `${num(s.acNameplateKw, 1)} kW` : d.micro?.acKw ? `${num(d.micro.acKw, 1)} kW` : "belum ada"], ["Modul", `${num(d.modules)} × ${d.module ? `${d.module.manufacturer} ${d.module.model}` : `${num(d.moduleWatts)} Wp`}${d.moduleChosen ? "" : ", belum dipilih"}`], ["Inverter", s ? `${s.inverterSummaryLabel}${d.inverterChosen ? "" : ", saran otomatis"}` : d.micro ? `${num(d.micro.units.length)} mikroinverter${d.micro.model ? ` ${d.micro.model}` : ""}` : "belum ada"],
    [d.micro ? "Cabang AC" : "String", d.micro ? `${num(d.micro.branches.length)} cabang, paling banyak ${num(d.micro.size)} unit` : strings ? `${num(strings.strings.length)} string, ${num(s!.chosenModulesPerString)} modul per string` : "belum ada"], ["Kabel AC per inverter", s ? `${s.acCable.label} + PE ${num(peSizeMm2(s.acCable.sizeMm2))} mm²` : d.micro ? "Lihat jadwal kabel, EL-007" : "belum ada"]] });
  y = table(cover, x2, y + 4, 240, { title: "Pemeriksaan otomatis", widths: [0.3, 0.13, 0.57], head: ["Hal", "Hasil", "Keterangan"], rows: checks.map((v) => [v.label, verdict[v.status] ?? v.status, v.detail]) });
  const gaps = new Map<string, string[]>();
  for (const q of drafts) for (const m of q.missing) gaps.set(m.text, [...(gaps.get(m.text) ?? []), q.no]);
  // The table ends above the line about GN-002 and the title block, whatever the checks above it took.
  const room = Math.max(0, Math.min(24, Math.floor((226 - (y + 4) - 4.6) / ROW) - 1));
  if (gaps.size && room) y = table(cover, x2, y + 4, 240, { title: "Data yang belum ada", widths: [0.62, 0.38], head: ["Data", "Dipakai di lembar"], rows: [...gaps].slice(0, room).map(([a, b]) => [a, b.join(", ")]) });
  if (gaps.size > room) cover.text(x2, y + 3.5, `${gaps.size - room} data ${room ? "lain " : "yang belum ada "}disebut di lembar masing-masing.`);
  // The list is drawn last: with issued revisions each row carries that sheet's own letter.
  const book = bookOf(layout, date), states = book && new Map(drafts.map((q) => [q.id, book(q.id, sigs.get(q.id) ?? sigOf(q.pen.ents))]));
  written("cover", cover);
  const coverSig = sigOf([...cover.ents, ...all.map((q) => ({ k: "text" as const, l: "TEKS" as const, x: 0, y: 0, h: 0, t: `${q.no} ${q.title} ${q.scale}` }))]);
  if (states) states.set("cover", book!("cover", coverSig));
  const listEnd = table(cover, 24, 14, half, { title: "Daftar gambar", widths: [0.18, 0.44, 0.13, 0.08, 0.17], head: ["Nomor", "Judul", "Skala", "Rev", "Tanggal"], rows: all.slice(0, 64).map((q, i) => { const r = states?.get(i ? drafts[i - 1].id : "cover"); return [q.no, q.title, q.scale ? `1:${num(q.scale)}` : "-", r ? r.rev : meta.rev || "0", r ? r.date : date]; }) });
  if (all.length > 64) cover.text(24, listEnd + 3.5, `${all.length - 64} lembar berikutnya memakai nomor lanjutan.`);
  cover.lines(TITLE.x, 232, 176, s && moved.get("GN-002") !== null ? say("Standar acuan dan dasar desain ada di GN-002.") : "Format gambar menurut ISO 5457, ISO 7200 dan ISO 128.");
  usePaper(paper === "A4" ? "A3" : paper);
  drafts.unshift({ id: "cover", no: top.no, title: top.title, type: "Daftar", scale: null, missing: [], pen: cover });
  if (paper === "A2" || paper === "A1") drafts[0] = enlarge(drafts[0]);

  const capacity = `${num(d.dcKwp, 2)} kWp DC${s ? `, ${num(s.acNameplateKw, 1)} kW AC` : d.micro?.acKw ? `, ${num(d.micro.acKw, 1)} kW AC` : ""}, ${num(d.modules)} modul`;
  const kop = kopOf(layout);
  const framed = (q: Draft, i: number): CadSheet => {
    const r = states?.get(q.id);
    for (const c of r?.clouds ?? []) q.pen.ents.push(...cloudEnts(c.box, c.label));
    // A client's whole frame has its own room for the drawing: everything laid out inside our frame is fitted into it.
    let pen = q.pen, k = 1, unfitted: CadSheet["unfitted"];
    if (kop.own?.mode === "sheet") {
      const size = PAPERS[paper === "A4" ? "A3" : paper], at = placeOf(kop.own, size, TITLE), a = areaOf(kop.own), room = { x: at.x + a.x * at.w, y: at.y + a.y * at.h, w: a.w * at.w, h: a.h * at.h };
      const ours = { w: FRAME.x1 - FRAME.x0, h: FRAME.y1 - FRAME.y0 };
      k = Math.min(room.w / ours.w, room.h / ours.h);
      const fitted = resize(pen.ents, pen.view, k, { x: FRAME.x0, y: FRAME.y0 }, { x: room.x + (room.w - ours.w * k) / 2, y: room.y + (room.h - ours.h * k) / 2 }, true);
      unfitted = { ents: pen.ents, view: pen.view };
      pen = new Pen(fitted.view);
      for (const e of fitted.ents) pen.ents.push(e);
    }
    const body = pen.ents.length, scale = q.scale === null ? null : q.scale / k;
    frame(pen, { project: project?.name ?? "Proyek", address: d.address && d.address !== project?.name ? d.address : "", client: project?.client_name || "", title: q.title, type: q.type, no: q.no, sheet: i + 1, sheets: drafts.length, scale: q.scaleText ?? (scale ? `1:${num(Math.round(scale))}` : "Tanpa"), capacity, meta: r ? { ...meta, rev: r.rev, status: r.status as typeof meta.status } : meta, date: r?.date ?? date, owner: given.owner, history: r?.history, kop });
    return { id: q.id, no: q.no, title: q.title, body, sig: q.id === "cover" ? coverSig : sigs.get(q.id), ents: pen.ents, view: pen.view, unfitted, scale, fit: q.fit, missing: q.missing };
  };
  return { sheets: drafts.map(framed), off: left.map((q) => framed(q, -1)), index, blocked, plan, proposed, strings };
}

const v0 = (v: number | null, u: string) => (v === null ? "belum ada" : `${num(v)} ${u}`);
/** 1, 2, 3, 7 as "1-3, 7". */
export function spans(n: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < n.length; ) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j > i ? `${n[i]}-${n[j]}` : `${n[i]}`); i = j + 1; }
  return `INV ${out.join(", ")}`;
}

/** The first part goes under the drawing, the rest fills sheets of its own. */
function partOf(plan: Plan, block: number, box: Plan["box"]): Plan {
  // Modules of other blocks keep their place in the list, because strings point at places; `only` says which are drawn.
  const b = plan.blocks[block];
  return { ...plan, modules: plan.modules, blocks: [b], keepouts: plan.keepouts.filter((k) => k.x < box.x + box.w && k.x + k.w > box.x && k.y < box.y + box.h && k.y + k.h > box.y), site: null, inverters: [], panels: [], cables: [], box: b, view: box, only: block };
}

function mountTable(d: StudioDesign, layout: SavedLayout | null, plan: Plan, count: (v: number | null) => string): SheetTable {
  const inputs = mountingInputs(layout);
  let i = 0;
  const rows = plan.blocks.map((b) => {
    const t = takeoffOf(d.ground, d.roofPanels.slice(i, (i += b.modules)), inputs);
    return [b.name, num(b.modules), b.railDown === null ? (b.tilt ? "Serong" : "Datar") : b.railDown ? "Searah lereng" : "Melintang", `${num(t.railM, 1)} m`, num(t.bars), num(t.splices), num(t.midClamps), num(t.endClamps), count(t.supports)];
  });
  return { title: d.ground ? "Kebutuhan gording per blok" : "Kebutuhan rel per blok", widths: [0.07, 0.09, 0.16, 0.12, 0.09, 0.12, 0.12, 0.12, 0.11], head: ["Blok", "Modul", "Arah", "Panjang", "Batang", "Sambungan", "Mid clamp", "End clamp", d.ground ? "Tiang" : "Dudukan"], rows, notes: [] };
}
