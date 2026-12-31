// The sheets for building, checking and handing over: site plan, set-out dimensions, DC routes, cable schedule,
// notes, signs, materials and the document list.
import { conduitText, conduits, sourceText } from "../raceway";
import type { Project } from "../../api";
import type { SavedLayout } from "../../engine/layoutStore";
import { corners, spin } from "../../pv/turned";
import { GENERIC } from "../basis";
import { counted, designLines, CATEGORY } from "../boq";
import type { StudioDesign } from "../design";
import { ATTACH_KINDS, attachmentsOf, equipmentOf, noteOf, NOTE_KEYS, type NoteKey } from "../docsData";
import { type Plan } from "../drawings";
import type { InverterRow } from "../electrical";
import { num } from "../format";
import { PIN_KINDS } from "../pins";
import type { Gap } from "../siteData";
import type { SheetTable } from "../sheets";
import { SIGN_NOTE, shutdownSteps, signList, signWording, microShutdown } from "./signs";
import { OD_SOURCES, toCsv, type CableList, type TrayLeg } from "./cables";
import { gridSheets } from "./gridSheets";
import { FRAME, STRIP_X, TITLE, heading, legend, north, notes, panes, scaleBar, table, FULL_W, sheetScale } from "./frame";
import { Pen, dimension, textW, wrapText, type View } from "./pen";
import { around8, equipment, place, type Room } from "./plan";
import { boxesOf } from "./sheetCheck";
import { emitCad } from "./emitCad";
import { extentOf } from "../draw/emit";
import type { Obj } from "../draw/model";
import { ATTRIBUTION, siteAround, type SiteKind } from "../siteMap";

export interface MoreSheet { id: string; no: string; title: string; type: string; scale: number | null; missing: Gap[]; pen: Pen }
export interface MoreInput { design: StudioDesign; layout: SavedLayout | null; project: Project | null; plan: Plan; rows: InverterRow[]; list: CableList; legs: TrayLeg[]; turn: number; energy: boolean; /** Numbers of the sheets already in the set, to say what the hand-over file really holds. */ drawn?: string[] }
type T = Pick<SheetTable, "title" | "head" | "widths" | "rows">;
type Pt = { x: number; y: number };

const PAGE_ROWS = 52;
/** A table over as many sheets as it needs. `lead` rows of the first page are left for what stands above it. */
function paged(o: { id: string; no: string; title: string; type: string; missing?: Gap[] }, t: T, after?: (p: Pen, y: number) => void, afterRows = 0): MoreSheet[] {
  const out: MoreSheet[] = [];
  let i = 0;
  do {
    const p = new Pen(), part = t.rows.slice(i, i + PAGE_ROWS), page = out.length;
    const end = table(p, FRAME.x0 + 4, FRAME.y0 + 4, FULL_W, { ...t, title: page ? `${t.title}, lanjutan` : t.title, rows: part }, 4);
    i += PAGE_ROWS;
    const last = i >= t.rows.length;
    if (last && after && part.length + afterRows <= PAGE_ROWS) after(p, end + 5);
    out.push({ ...o, id: page ? `${o.id}-${page + 1}` : o.id, no: page ? `${o.no}-${page + 1}` : o.no, title: page ? `${o.title}, lanjutan` : o.title, scale: null, missing: page ? [] : o.missing ?? [], pen: p });
    if (last && after && part.length + afterRows > PAGE_ROWS) { const q = new Pen(); after(q, FRAME.y0 + 4); out.push({ ...o, id: `${o.id}-end`, no: `${o.no}-${out.length + 1}`, title: `${o.title}, lanjutan`, scale: null, missing: [], pen: q }); }
  } while (i < t.rows.length);
  return out;
}

const boxAround = (pts: Pt[]) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
const fit = (pts: Pt[], area: { x: number; y: number; w: number; h: number }): View => {
  const b = boxAround(pts), v = { x: b.x, y: b.y, w: Math.max(1000, b.w), h: Math.max(1000, b.h) }, scale = sheetScale(v, area);
  return { scale, px: area.x + (area.w - v.w / scale) / 2, py: area.y + (area.h - v.h / scale) / 2, mx: v.x, my: v.y };
};
const cornersOf = (m: Plan["modules"][number]) => corners(m);

// Site and key plan -------------------------------------------------------------------------------
function siteSheet({ design: d, plan, project, turn }: MoreInput): MoreSheet {
  const outlines = plan.blocks.filter((b) => b.outline.length > 2).map((b) => b.outline);
  const own = [...(plan.site ?? []), ...outlines.flat(), ...plan.modules.flatMap(cornersOf), ...plan.pins];
  // Streets and neighbours are drawn round the site, cut off where they stop saying anything about it.
  const near = own.length ? siteAround(plan.surroundings ?? [], boxAround(own)) : [];
  const shapes = plan.draw ? { ...plan.draw, drawObjects: Object.fromEntries(near.map((a) => [a.o.id, a.o])) } : null;
  const reach = shapes ? extentOf(shapes) : null;
  const every = [...own, ...(reach ? [reach, { x: reach.x + reach.w, y: reach.y + reach.h }] : [])];
  const view = fit(every, { x: FRAME.x0 + 14, y: FRAME.y0 + 14, w: STRIP_X - FRAME.x0 - 40, h: TITLE.y - 45 }), p = new Pen(view);
  if (shapes) emitCad(p, shapes);
  if (plan.site) p.mLine("BATAS_AREA", plan.site, true);
  for (const m of plan.modules) p.mLine("PV_MODUL", cornersOf(m), true);
  for (const o of outlines) p.mLine("SEGMEN", o, true);
  plan.blocks.forEach((b) => p.text(p.X(b.x + b.w / 2), p.Y(b.y + b.h / 2) + 1.2, `Array ${b.name}`, { h: 3, a: "m", b: true, clear: true }));
  // A label stands beside its thing, or a little further off with a line back where neighbours are in the way. A thing
  // with no room at all goes unnamed here; the electrical plans name every one.
  const stuff = [...plan.inverters, ...plan.panels], taken: Room[] = stuff.map((q) => ({ x: p.X(q.x) - 1.2, y: p.Y(q.y) - 0.8, w: 2.4, h: 1.6 }));
  for (const q of stuff) p.box("INVERTER", p.X(q.x) - 1.2, p.Y(q.y) - 0.8, 2.4, 1.6, "#fff");
  for (const q of stuff) {
    const x = p.X(q.x), y = p.Y(q.y), w = textW(q.label, 2), spot = place([{ x: x + 2, y: y - 1.2, w, h: 2.4 }, ...around8(x, y, w, 2.4, 8)], taken);
    if (!spot) continue;
    if (Math.hypot(spot.x + w / 2 - x, spot.y + 1.2 - y) > w / 2 + 6) p.line("UKURAN", [x, y], [spot.x + w / 2, spot.y + 1.2]);
    p.text(spot.x, spot.y + 2, q.label, { h: 2, clear: true });
  }
  const used: Array<{ x: number; y: number }> = stuff.map((q) => ({ x: p.X(q.x), y: p.Y(q.y) }));
  for (const q of plan.pins) {
    const x = p.X(q.x); let y = p.Y(q.y);
    p.circle("INVERTER", x, y, 1.4, "#fff");
    while (used.some((u) => Math.abs(u.x - x) < 14 && Math.abs(u.y - y) < 3)) y += 3.2;
    used.push({ x, y });
    p.text(x + 2.4, y + 0.8, q.note ? `${q.tag} ${q.note}` : q.tag, { h: 2.2, b: true, clear: true, w: 45 });
  }
  // Each name once, on the longest stretch of what carries it, and only where no other lettering stands.
  const reachOf = (o: Obj) => (o.t === "line" ? o.pts.reduce<{ d: number; x: number; y: number }>((best, q, i) => { const d = i ? Math.hypot(q.x - o.pts[i - 1].x, q.y - o.pts[i - 1].y) : 0; return d > best.d ? { d, x: (q.x + o.pts[i - 1].x) / 2, y: (q.y + o.pts[i - 1].y) / 2 } : best; }, { d: 0, x: o.pts[0].x, y: o.pts[0].y }) : o.t === "circle" ? { d: 0, x: o.c.x, y: o.c.y - o.r } : null);
  const named = new Set<string>(), room = boxesOf(p.ents, textW);
  for (const { o, at } of near.flatMap(({ o }) => { const at = o.name ? reachOf(o) : null; return at ? [{ o, at }] : []; }).sort((a, b) => b.at.d - a.at.d)) {
    if (named.has(o.name!)) continue;
    const x = p.X(at.x), y = p.Y(at.y) - 0.8, half = textW(o.name!, 2) / 2, box = { x0: x - half, x1: x + half, y0: y - 1.6, y1: y + 0.5 };
    if (box.x0 < FRAME.x0 + 2 || box.x1 > STRIP_X - 4 || box.y0 < FRAME.y0 + 2 || box.y1 > TITLE.y - 12 || room.some((r) => box.x0 < r.x1 && box.x1 > r.x0 && box.y0 < r.y1 && box.y1 > r.y0)) continue;
    named.add(o.name!); room.push({ ...box, t: o.name! });
    p.text(x, y, o.name!, { h: 2, a: "m", clear: true });
  }
  const fetched = near.some((a) => a.o.src === "osm"), has = (kind: SiteKind) => near.some((a) => a.kind === kind);
  if (fetched) p.text(STRIP_X - 4, TITLE.y - 4, ATTRIBUTION, { h: 2, a: "e" });
  panes(p, TITLE.y); scaleBar(p, FRAME.x0 + 6, TITLE.y - 4, view.scale); north(p, FRAME.x1 - 13, 27, turn);
  let y = legend(p, 40, [...(plan.site ? [{ l: "BATAS_AREA" as const, t: "Batas lokasi" }] : []), { l: "SEGMEN", t: "Tepi atap atau area array" }, { l: "PV_MODUL", as: "box", t: "Modul surya" }, ...(plan.inverters.length + plan.panels.length ? [{ l: "INVERTER" as const, as: "box" as const, t: "Inverter dan panel" }] : []), ...(plan.pins.length ? [{ l: "INVERTER" as const, as: "ring" as const, t: "Titik yang ditandai, lihat daftar" }] : []), ...(has("road") ? [{ l: "GAMBAR_SUMBU" as const, t: "Jalan" }] : []), ...(has("building") ? [{ l: "GAMBAR_PUTUS" as const, t: "Gedung sekitar" }] : []), ...(has("access") ? [{ l: "GAMBAR" as const, as: "ring" as const, t: "Akses atau gerbang" }] : [])]);
  if (plan.pins.length) y = table(p, STRIP_X, y, 102, { title: "Titik di lokasi", widths: [0.2, 0.8], head: ["Tanda", "Keterangan"], rows: plan.pins.slice(0, 18).map((q) => [q.tag, q.note ? `${PIN_KINDS[q.kind].label}, ${q.note}` : PIN_KINDS[q.kind].label]) }) + 5;
  notes(p, y, "Lokasi", [project?.name ?? "Nama proyek belum diisi", ...(d.address ? [d.address] : []), ...(d.coords ? [`Koordinat ${num(d.coords.lat, 6)}, ${num(d.coords.lng, 6)} (WGS 84).`] : ["Koordinat belum diisi."]), ...(fetched ? [`Jalan dan gedung sebagian dari ${ATTRIBUTION}. Posisinya perlu dicek di lapangan.`] : [])]);
  const missing: Gap[] = [...(d.coords ? [] : [{ text: "Lokasi proyek", to: "location" as const }]), ...(has("access") || plan.pins.some((q) => q.kind === "access") ? [] : [{ text: "Letak akses naik ke atap", to: "cad" as const }]), ...(plan.site || outlines.length ? [] : [{ text: "Garis tepi atap atau batas lokasi", to: "layout" as const }]),
    // Streets and equipment are only on the plan once somebody marked them.
    ...(has("road") || plan.pins.some((q) => q.kind === "road") ? [] : [{ text: "Jalan di sekitar lokasi (ambil atau gambar di panel lembar ini)", to: "cad" as const }]),
    ...(plan.inverters.length || plan.pins.some((q) => q.kind === "lvmdp") ? [] : [{ text: "Letak inverter dan panel", to: "cad" as const }])];
  return { id: "site", no: "GN-003", title: "Denah lokasi dan denah kunci", type: "Denah", scale: view.scale, missing, pen: p };
}

// Set-out -----------------------------------------------------------------------------------------
export interface Setout { block: string; rot: number; modules: Array<{ x: number; y: number; w: number; h: number }>; outline: Pt[]; moduleW: number; moduleH: number; gapX: number | null; gapY: number | null; pitchY: number | null; fromLeft: number; fromBottom: number; array: { x: number; y: number; w: number; h: number }; roof: { x: number; y: number; w: number; h: number } }
/** One block turned back level, with the distances somebody on the roof sets out from. */
export function setOut(plan: Plan, i: number): Setout | null {
  const mine = plan.modules.filter((m) => m.block === i);
  if (!mine.length) return null;
  const rot = mine[0].rot ?? 0, level = (p: Pt) => (rot ? spin(p, -rot) : p);
  const modules = mine.map((m) => { const c = level({ x: m.x + m.w / 2, y: m.y + m.h / 2 }); return { x: c.x - m.w / 2, y: c.y - m.h / 2, w: m.w, h: m.h }; });
  const array = boxAround(modules.flatMap((m) => [m, { x: m.x + m.w, y: m.y + m.h }]));
  const outline = plan.blocks[i].outline.map(level), roof = outline.length > 2 ? boxAround(outline) : array;
  const first = modules[0];
  // The smallest free distance to a neighbour in the same row or column.
  const gap = (along: "x" | "y") => {
    const size = along === "x" ? "w" : "h", across = along === "x" ? "y" : "x", lines = new Map<number, number[]>();
    for (const m of modules) { const k = Math.round(m[across] / 10); if (!lines.has(k)) lines.set(k, []); lines.get(k)!.push(m[along]); }
    let best: number | null = null;
    for (const l of lines.values()) { l.sort((a, b) => a - b); for (let j = 1; j < l.length; j++) { const g = l[j] - l[j - 1] - first[size]; if (g >= -1 && (best === null || g < best)) best = g; } }
    return best === null ? null : Math.max(0, Math.round(best));
  };
  const gapX = gap("x"), gapY = gap("y");
  return { block: plan.blocks[i].name, rot, modules, outline, moduleW: Math.round(first.w), moduleH: Math.round(first.h), gapX, gapY, pitchY: gapY === null ? null : Math.round(first.h) + gapY, fromLeft: Math.round(array.x - roof.x), fromBottom: Math.round(roof.y + roof.h - array.y - array.h), array, roof };
}
function setoutSheets({ plan }: MoreInput): MoreSheet[] {
  const all = plan.blocks.map((_, i) => setOut(plan, i)).filter((s): s is Setout => !!s), out: MoreSheet[] = [], per = 2;
  // Room above the table of set-out sizes.
  for (let at = 0; at < all.length; at += per) {
    const part = all.slice(at, at + per), p = new Pen(), h = (TITLE.y - 61) / part.length;
    let scale = 0;
    part.forEach((s, k) => {
      const view = fit([...s.outline, s.roof, { x: s.roof.x + s.roof.w, y: s.roof.y + s.roof.h }, ...s.modules.flatMap((m) => [m, { x: m.x + m.w, y: m.y + m.h }])], { x: FRAME.x0 + 30, y: FRAME.y0 + 10 + k * h, w: STRIP_X - FRAME.x0 - 56, h: h - 26 });
      const q = new Pen(view);
      scale = Math.max(scale, view.scale);
      if (s.outline.length > 2) q.mLine("SEGMEN", s.outline, true);
      for (const m of s.modules) q.mBox("PV_MODUL", m, "#fff");
      const b = s.array, r = s.roof, bottom = q.Y(r.y + r.h), left = q.X(r.x);
      // Distance from the roof edge first, then the size of the array; always written, however small.
      dimension(q, "x", q.X(b.x), q.X(b.x + b.w), bottom + 7, bottom, b.w);
      if (b.x - r.x > 0.5) dimension(q, "x", left, q.X(b.x), bottom + 12, bottom, b.x - r.x);
      dimension(q, "y", q.Y(b.y), q.Y(b.y + b.h), left - 7, left, b.h);
      if (r.y + r.h - b.y - b.h > 0.5) dimension(q, "y", q.Y(b.y + b.h), bottom, left - 14, left, r.y + r.h - b.y - b.h);
      q.text(FRAME.x0 + 4, FRAME.y0 + 7 + k * h, `Blok ${s.block}${s.rot ? `, diluruskan dari putaran ${num(s.rot, 1)}°` : ""}`, { h: 3, b: true });
      p.ents.push(...q.ents);
    });
    const end = table(p, FRAME.x0 + 4, TITLE.y - 41, Math.min(272, STRIP_X - FRAME.x0 - 8), { title: "Ukuran pasang", widths: [0.07, 0.09, 0.19, 0.11, 0.11, 0.13, 0.15, 0.15], head: ["Blok", "Modul", "Ukuran modul (mm)", "Celah kolom", "Celah baris", "Jarak baris", "Dari tepi kiri", "Dari tepi bawah"],
      rows: part.map((s) => [s.block, num(s.modules.length), `${num(s.moduleW)} × ${num(s.moduleH)}`, s.gapX === null ? "-" : num(s.gapX), s.gapY === null ? "-" : num(s.gapY), s.pitchY === null ? "-" : num(s.pitchY), num(s.fromLeft), num(s.fromBottom)]) });
    p.text(FRAME.x0 + 4, end + 4, "Tepi kiri dan bawah menurut gambar ini. Ukuran pada bidang miring tampak datar, ukur sepanjang atap sesuai datasheet.", { h: 1.8 });
    p.line("KOP", [STRIP_X - 4, FRAME.y0], [STRIP_X - 4, TITLE.y]);
    notes(p, 14, "Catatan", ["Semua ukuran dalam mm.", "Ukur dari tepi kiri dan tepi bawah atap, lalu periksa ukuran luar array sebelum memasang rel."]);
    const n = out.length;
    out.push({ id: n ? `setout-${n + 1}` : "setout", no: n ? `PV-007-${n + 1}` : "PV-007", title: "Denah modul berdimensi", type: "Gambar tata letak", scale, missing: n || plan.blocks.every((b) => b.outline.length > 2) ? [] : [{ text: "Garis tepi atap, untuk ukuran dari tepi", to: "layout" }], pen: p });
  }
  return out;
}

// DC routes and trays ------------------------------------------------------------------------------
const size = (t: TrayLeg) => (t.widthMm && t.heightMm ? `${num(t.widthMm)} × ${num(t.heightMm)}` : "belum ada");
const FILL = { ok: "Cukup", warn: "Lewat batas", error: "Tidak muat", need: "Perlu data" } as const;
const trayName = (t: TrayLeg) => (t.widthMm && t.heightMm ? `${t.name} ${t.widthMm}×${t.heightMm}` : t.name);
function routeSheets({ design: d, plan, list, legs, turn }: MoreInput): MoreSheet[] {
  const s = d.solution!, trays = s.trays, routes = list.strings.flatMap((x) => [x.plus, x.minus]);
  const view = fit([...plan.modules.flatMap(cornersOf), ...trays.flat(), ...plan.inverters], { x: FRAME.x0 + 10, y: FRAME.y0 + 10, w: STRIP_X - FRAME.x0 - 30, h: TITLE.y - 45 }), p = new Pen(view);
  for (const m of plan.modules) p.mLine("PV_MODUL", cornersOf(m), true);
  for (const r of routes) p.mLine("KABEL_DC", r.pts);
  for (const t of trays) p.mLine("TRAY_KABEL", t);
  for (const t of legs) if (t.dc + t.ac + t.pe > 0) p.text(p.X((t.a.x + t.b.x) / 2), p.Y((t.a.y + t.b.y) / 2) - 0.8, trayName(t), { h: 2, a: "m", b: true, clear: true });
  // Each string is named at its plus end, or beside it on a short leader where another name or an inverter stands.
  const taken: Room[] = [...legs.filter((t) => t.dc + t.ac + t.pe > 0).map((t) => { const w = textW(trayName(t), 2, true); return { x: p.X((t.a.x + t.b.x) / 2) - w / 2, y: p.Y((t.a.y + t.b.y) / 2) - 2.8, w, h: 2 }; })];
  equipment(p, plan.inverters, taken, 2);
  for (const x of list.strings) {
    const at = p.at(x.plus.pts[0]), w = textW(x.name, 1.8), spots = around8(at.x, at.y, w, 1.8, 8), r = place(spots, taken) ?? spots[0];
    if (Math.hypot(r.x - spots[0].x, r.y - spots[0].y) > 3) p.line("UKURAN", [at.x, at.y], [r.x + w / 2, r.y + (r.y < at.y ? 1.8 : 0)]);
    p.text(r.x + w / 2, r.y + 1.8, x.name, { h: 1.8, a: "m", clear: true });
  }
  panes(p, TITLE.y); scaleBar(p, FRAME.x0 + 6, TITLE.y - 4, view.scale); north(p, FRAME.x1 - 13, 27, turn);
  let y = legend(p, 40, [{ l: "KABEL_DC", t: "Kabel DC, dari ujung string ke inverter" }, { l: "TRAY_KABEL", t: "Tray kabel, nama ruas T" }, { l: "INVERTER", as: "box", t: "Inverter" }]);
  y = notes(p, y, "Catatan", ["Angka pada modul adalah nomor string, di ujung plus.", "Kabel di luar tray digambar siku mengikuti sumbu gambar.", `Panjang tiap kabel termasuk ${num(d.site.dcExtraM ?? 4)} m naik turun di kedua ujung.`, ...(legs.length ? [OD_SOURCES] : ["Belum ada tray di gambar. Gambar tray di Layout."])]);
  const missing: Gap[] = [...(trays.length ? [] : [{ text: "Jalur tray di atap", to: "layout" as const }]), ...(!d.site.trayWmm ? [{ text: "Lebar tray", key: "trayWmm" as const }] : []), ...(!d.site.trayHmm ? [{ text: "Tinggi tray", key: "trayHmm" as const }] : []), ...(trays.length && d.site.trayFillPct === undefined ? [{ text: "Batas isi tray", key: "trayFillPct" as const }] : [])];
  if (missing.length) notes(p, y, "Data yang belum ada", missing.map((m) => m.text));
  const out: MoreSheet[] = [{ id: "dcroute", no: "EL-006", title: "Jalur kabel DC", type: "Gambar tata letak", scale: view.scale, missing, pen: p }];
  const used = legs.filter((t) => t.dc + t.ac + t.pe > 0);
  if (used.length) out.push(...paged({ id: "tray", no: "EL-006-T", title: "Isi tray per ruas", type: "Tabel" }, { title: "Isi tray per ruas", widths: [0.08, 0.1, 0.07, 0.07, 0.07, 0.13, 0.13, 0.1, 0.11, 0.14], head: ["Ruas", "Panjang", "Kabel DC", "Kabel AC", "PE", "Ukuran (mm)", "Luas kabel (mm²)", "Isi", "Lebar paling kecil", "Hasil"],
    rows: used.map((t) => [t.name, `${num(t.lengthM, 1)} m`, num(t.dc), num(t.ac), num(t.pe), size(t), t.areaMm2 === null ? "diameter belum ada" : num(t.areaMm2), t.fillPct === null ? "-" : `${num(t.fillPct)} %`, t.needWidthMm === null ? "-" : `${num(t.needWidthMm)} mm`, FILL[t.check]]) },
    (q, at) => { q.lines(FRAME.x0 + 4, at, 300, `Isi adalah jumlah luas lingkaran kabel dibanding lebar × tinggi tray. Batasnya ${d.site.trayFillPct ? `${num(d.site.trayFillPct)} %, ${d.site.trayFillSource ? sourceText(d.site.trayFillSource) : "diisi di Data lapangan"}` : "belum diisi"}. ${OD_SOURCES}${d.site.conduitFillPct || d.site.conduitIdMm ? ` ${conduits(d.site, list).map((c) => conduitText(c, d.site)).join(". ")}. Batas isi konduit ${d.site.conduitFillPct ? `${num(d.site.conduitFillPct)} %, ${sourceText(d.site.conduitFillSource)}` : "belum diisi"}.` : ""}`); }, 3));
  return out;
}

// Cable schedule -----------------------------------------------------------------------------------
const opt = (v: number | null, k: number, u = "") => (v === null ? "belum ada" : `${num(v, k)}${u}`);
function scheduleSheets({ list }: MoreInput): MoreSheet[] {
  return paged({ id: "schedule", no: "EL-007", title: "Jadwal kabel", type: "Tabel" }, { title: "Jadwal kabel", widths: [0.07, 0.13, 0.11, 0.19, 0.06, 0.04, 0.08, 0.07, 0.07, 0.07, 0.11], head: ["Tag", "Dari", "Ke", "Jenis", "mm²", "Inti", "Panjang", "Arus", "KHA", "Drop", "Jalur"],
    rows: list.cables.map((c) => [c.tag, c.from, c.to, c.type, opt(c.sizeMm2, c.sizeMm2 && c.sizeMm2 % 1 ? 1 : 0), String(c.cores), opt(c.lengthM, 1, " m"), c.currentA === null ? "-" : `${num(c.currentA, 1)} A`, c.izA === null ? "-" : `${num(c.izA)} A`, c.dropPct === null ? "-" : `${num(c.dropPct, 2)} %`, c.route ? (c.route.use ? `Tray T${c.route.use.tray + 1}` : "Di luar tray") : "-"]) },
    (p, y) => p.lines(FRAME.x0 + 4, y, 300, list.strings.length ? "KHA setelah faktor koreksi. Drop DC dihitung per string dari panjang rata-rata kabel plus dan minus." : "KHA setelah faktor koreksi. Kabel trunk (WT) dari pabrik; kabel cabang (WA) dari unit pertama ke ACDB."), 2);
}

// Notes --------------------------------------------------------------------------------------------
function noteSheets(c: MoreInput): MoreSheet[] {
  const out: MoreSheet[] = [], W = 184, bottom = 236;
  let p = new Pen(), col = 0, y = FRAME.y0 + 8;
  const push = () => { const n = out.length; out.push({ id: n ? `notes-${n + 1}` : "notes", no: n ? `GN-004-${n + 1}` : "GN-004", title: "Catatan umum dan lingkup", type: "Catatan", scale: null, missing: [], pen: p }); };
  const room = (h: number) => { if (y + h <= bottom) return; if (col === 0) col = 1; else { push(); p = new Pen(); col = 0; } y = FRAME.y0 + 8; };
  const x = () => FRAME.x0 + 4 + col * (W + 10);
  // Said in the tags of the single line diagram, so it is right for this plant and never typed by hand.
  const d = c.design, steps = d.micro ? microShutdown(d.micro.branches.length) : d.solution && c.rows.length ? [...shutdownSteps(c.rows, d.solution.acPanels.length), ...(d.solution.optimiser ? ["Ada optimiser di bawah modul. Tegangan kabel string setelah inverter mati mengikuti manual optimiser; uji bebas tegangan."] : [])] : [];
  const block = (title: string, items: string[]) => {
    room(14);
    p.text(x(), y, title, { h: 3, b: true }); y += 6;
    items.forEach((l, i) => {
      for (const [k, line] of wrapText(l, W - 8, 2.2).entries()) { room(4); if (!k) p.text(x(), y, `${i + 1}.`, { h: 2.2 }); p.text(x() + 6, y, line, { h: 2.2 }); y += 3.8; }
      y += 0.8;
    });
    y += 5;
  };
  if (steps.length) block("URUTAN PEMUTUSAN DARURAT (USULAN, TANDA MENURUT EL-001)", steps);
  for (const key of Object.keys(NOTE_KEYS) as NoteKey[]) {
    // With microinverters there are no string cables to mark, only the AC branches.
    const written = noteOf(c.layout, key).trim(), text = d.micro ? written.replace("Kabel string diberi tanda", "Kabel cabang AC diberi tanda") : written;
    if (text) block(NOTE_KEYS[key].label.toUpperCase(), text.split("\n").map((l) => l.trim()).filter(Boolean));
  }
  push();
  return out;
}

// Labels and warning signs ------------------------------------------------------------------------
function signSheets(c: MoreInput): MoreSheet[] {
  const signs = signList(c), { plan, design: d } = c;
  if (!signs.length) return [];
  // Every marker stands on the thing it belongs to, so the things are drawn.
  const things = [...plan.inverters.map((q) => ({ x: q.x, y: q.y, tag: q.label })), ...plan.panels.map((q) => ({ x: q.x, y: q.y, tag: q.label })), ...(d.micro?.panel ? [{ ...d.micro.panel, tag: "ACDB" }] : []), ...plan.pins.filter((q) => ["lvmdp", "meter", "trafo", "isolator", "access"].includes(q.kind))];
  const view = fit([...plan.modules.flatMap(cornersOf), ...things], { x: FRAME.x0 + 10, y: FRAME.y0 + 10, w: STRIP_X - FRAME.x0 - 30, h: TITLE.y - 121 }), p = new Pen(view);
  for (const m of plan.modules) p.mLine("PV_MODUL", cornersOf(m), true);
  for (const t of d.solution?.trays ?? []) p.mLine("TRAY_KABEL", t);
  // The numbers of one place stand beside each other.
  const spots: Array<{ x: number; y: number; nos: number[] }> = [];
  signs.forEach((s, i) => { for (const q of s.at) if (q) { const x = p.X(q.x), y = p.Y(q.y), here = spots.find((o) => Math.hypot(o.x - x, o.y - y) < 4); if (!here) spots.push({ x, y, nos: [i + 1] }); else if (!here.nos.includes(i + 1)) here.nos.push(i + 1); } });
  const taken: Room[] = things.map((q) => ({ x: p.X(q.x) - 2, y: p.Y(q.y) - 2, w: 4, h: 4 }));
  for (const q of things) p.box("INVERTER", p.X(q.x) - 2, p.Y(q.y) - 2, 4, 4, "#fff");
  // The numbers of a place stand above the thing there, its name below; both move on to free paper with a leader back.
  const beside = (x: number, y: number, at: { x: number; y: number }, w: number, h: number) => { const list = around8(x, y, w, h, 8), r = place(list, taken) ?? list[0]; if (r !== list[0]) p.line("UKURAN", [at.x, at.y], [r.x + w / 2, r.y + h / 2]); return r; };
  for (const o of spots) {
    const up = things.some((q) => Math.hypot(p.X(q.x) - o.x, p.Y(q.y) - o.y) < 4) ? 4.6 : 0, w = o.nos.length * 4.6 - 0.2, r = beside(o.x, o.y - up, o, w, 4.4);
    o.nos.forEach((n, k) => { p.circle("INVERTER", r.x + 2.2 + k * 4.6, r.y + 2.2, 2.2, "#fff"); p.text(r.x + 2.2 + k * 4.6, r.y + 3, String(n), { h: 2.2, a: "m", b: true }); });
  }
  for (const q of things) { const at = p.at(q), r = beside(at.x, at.y + 4, at, textW(q.tag, 2, true), 2); p.text(r.x + r.w / 2, r.y + 2, q.tag, { h: 2, a: "m", b: true, clear: true }); }
  panes(p, TITLE.y);
  const end = table(p, FRAME.x0 + 4, TITLE.y - 95, Math.min(272, STRIP_X - FRAME.x0 - 8), { title: "Daftar label dan rambu", widths: [0.05, 0.57, 0.3, 0.08], head: ["No", "Tulisan", "Letak", "Jumlah"], rows: signs.map((x, i) => [String(i + 1), signWording(x), x.where, num(x.count)]) });
  p.lines(FRAME.x0 + 4, end + 5, 200, SIGN_NOTE);
  let y = notes(p, 14, "Urutan pemutusan darurat (usulan)", d.micro ? microShutdown(d.micro.branches.length) : shutdownSteps(c.rows, d.solution!.acPanels.length));
  const unplaced = signs.filter((x) => x.at.some((q) => !q)).map((x) => x.where);
  if (unplaced.length) notes(p, y, "Letak belum ada di denah", unplaced);
  const missing: Gap[] = (["lvmdp", "meter", "access"] as const).filter((k) => !plan.pins.some((q) => q.kind === k)).map((k) => ({ text: `Letak ${PIN_KINDS[k].label} di denah`, to: "cad" }));
  return [{ id: "signs", no: "SG-001", title: "Label dan rambu peringatan", type: "Gambar tata letak", scale: view.scale, missing, pen: p }];
}

// Materials ----------------------------------------------------------------------------------------
function materialSheets(c: MoreInput): MoreSheet[] {
  const lines = counted(designLines(c.design, c.layout));
  return paged({ id: "bom", no: "BQ-001", title: "Daftar material", type: "Daftar" }, { title: "Daftar material", widths: [0.04, 0.1, 0.3, 0.19, 0.08, 0.06, 0.23], head: ["No", "Kategori", "Uraian", "Spesifikasi", "Jumlah", "Satuan", "Asal jumlah"],
    rows: lines.map((l, i) => [String(i + 1), CATEGORY[l.category] ?? l.category, l.description, l.specification, l.quantity === null ? "belum ada" : num(l.quantity), l.unit, `${l.from}${l.basis && !l.basis.source ? " *" : ""}`]) },
    (p, y) => p.lines(FRAME.x0 + 4, y, 300, `Jumlah dari desain, belum termasuk sisa potong kecuali disebut. Harga ada di BoQ. Tanda *: ${GENERIC.toLowerCase()}, datasheet produknya belum ada.`), 2);
}

// Hand-over documents ------------------------------------------------------------------------------
export interface Equip { id: string; item: string; type: string; qty: string; brand: string; origin: string; year: string }
export function equipmentList({ design: d, layout }: Pick<MoreInput, "design" | "layout">): Equip[] {
  return designLines(d, layout).filter((l) => ["PV Module", "Inverter", "Battery", "Cable", "Electrical"].includes(l.category)).map((l) => {
    const e = equipmentOf(layout, l.id), known = l.id === "sync-pv" ? d.module?.manufacturer : l.id === "sync-inv-1" ? d.solution?.inverter.manufacturer : l.id === "sync-inv-2" ? d.solution?.secondaryInverter?.manufacturer : undefined;
    return { id: l.id, item: CATEGORY[l.category] ?? l.category, type: l.description, qty: l.quantity === null ? "" : `${l.quantity} ${l.unit}`, brand: e.brand ?? known ?? "", origin: e.origin ?? "", year: e.year ?? "" };
  });
}
export const equipmentCsv = (l: Equip[]): string => toCsv([["Kelompok", "Uraian", "Jumlah", "Merek", "Negara asal", "Tahun produksi"], ...l.map((e) => [e.item, e.type, e.qty, e.brand, e.origin, e.year])]);
export interface DocRow { part: string; state: "Ada" | "Belum"; where: string; gap?: Gap }
/** The parts of the hand-over file of IEC 62446-1, and where each is. */
export function handover({ design: d, layout, rows, drawn }: Pick<MoreInput, "design" | "layout" | "rows" | "drawn">): DocRow[] {
  const files = attachmentsOf(layout), of = (k: string) => files.filter((f) => f.kind === k).map((f) => f.name), micro = !!d.micro, have = rows.length > 0 || micro;
  const row = (part: string, ok: boolean, where: string, need: string, to: Gap["to"] = "cad"): DocRow => (ok ? { part, state: "Ada", where } : { part, state: "Belum", where: need, gap: { text: `${part}: ${need}`, to } });
  // A part is there only when its sheet is in the set: name the ones that are.
  const sheetsFor = (part: string, nos: string[], ok: boolean, need: string, to?: Gap["to"], every = false) => {
    const there = drawn ? nos.filter((n) => drawn.includes(n)) : nos;
    return row(part, ok && (every ? there.length === nos.length : there[0] === nos[0]), there.join(", "), ok ? `Lembar ${nos.filter((n) => !there.includes(n)).join(", ")} belum bisa digambar` : need, to);
  };
  const noModule = d.moduleChosen ? null : "pilih tipe modul", noInverter = micro ? (d.micro!.model ? null : "isi tipe mikroinverter di layar String") : d.inverterChosen ? null : d.solution ? "kunci pilihan inverter di layar String" : "pilih inverter";
  const open = [noModule, noInverter].filter(Boolean).join(", ");
  return [
    sheetsFor("Data sistem", ["GN-001"], !open, open.charAt(0).toUpperCase() + open.slice(1), noModule ? "components" : "string"),
    sheetsFor("Diagram rangkaian", ["EL-001", "EL-005"], have, "Belum ada inverter", "string"),
    sheetsFor(micro ? "Tata letak cabang AC" : "Tata letak string", micro ? ["PV-002"] : ["PV-002", "EL-006"], have, "Belum ada string", "string"),
    row("Datasheet komponen", of("datasheet").length > 0, of("datasheet").join(", "), "Lampirkan datasheet modul dan inverter"),
    sheetsFor("Informasi mekanik", ["PV-003", "PV-005", "ST-001"], d.modules > 0, "Belum ada modul", "layout"),
    sheetsFor("Keadaan darurat", ["GN-004", "SG-001"], !!noteOf(layout, "emergency").trim() && have, have ? "Isi teks keadaan darurat" : "Belum ada inverter", "cad", true),
    row("Operasi dan perawatan", !!noteOf(layout, "om").trim(), "GN-004", "Isi teks operasi dan perawatan"),
    row("Hasil uji dan commissioning", of("test").length > 0, of("test").join(", "), "Isi TS-001 dan TS-002, lalu lampirkan hasilnya"),
  ];
}
function documentSheets(c: MoreInput): MoreSheet[] {
  const docs = handover(c), files = attachmentsOf(c.layout), p = new Pen();
  let y = table(p, FRAME.x0 + 4, FRAME.y0 + 4, FULL_W, { title: "Kelengkapan dokumen serah terima (IEC 62446-1)", widths: [0.24, 0.08, 0.68], head: ["Bagian", "Keadaan", "Letak, atau yang dibutuhkan"], rows: docs.map((r) => [r.part, r.state, r.where]) });
  p.text(FRAME.x0 + 4, y + 4, "Daftar ringkas. Periksa terhadap teks standar sebelum diserahkan. Dokumen permohonan PLN dan SLO ada di GN-002.", { h: 1.8 });
  table(p, FRAME.x0 + 4, y + 8, FULL_W, { title: "Daftar lampiran", widths: [0.05, 0.3, 0.65], head: ["No", "Jenis", "Nama berkas"], rows: files.length ? files.slice(0, 28).map((f, i) => [`L${i + 1}`, ATTACH_KINDS[f.kind], f.name]) : [["-", "Belum ada lampiran", ""]] });
  const out: MoreSheet[] = [{ id: "docs", no: "DOC-001", title: "Kelengkapan dokumen dan lampiran", type: "Daftar", scale: null, missing: docs.flatMap((r) => (r.gap ? [r.gap] : [])), pen: p }];
  const eq = equipmentList(c);
  out.push(...paged({ id: "equipment", no: "DOC-002", title: "Daftar peralatan", type: "Daftar", missing: eq.some((e) => !e.brand || !e.origin || !e.year) ? [{ text: "Merek, negara asal dan tahun peralatan", to: "cad" }] : [] },
    { title: "Daftar peralatan", widths: [0.1, 0.34, 0.1, 0.2, 0.16, 0.1], head: ["Kelompok", "Uraian", "Jumlah", "Merek", "Negara asal", "Tahun"], rows: eq.map((e) => [e.item, e.type, e.qty, e.brand || "belum diisi", e.origin || "belum diisi", e.year || "belum diisi"]) }));
  return out;
}

export function moreSheets(c: MoreInput): MoreSheet[] {
  const s = !!c.design.solution && c.rows.length > 0;
  const made = [siteSheet(c), ...noteSheets(c), ...setoutSheets(c), ...(s ? [...routeSheets(c), ...scheduleSheets(c), ...gridSheets(c.design, c.layout, paged), ...signSheets(c)] : c.design.micro ? [...scheduleSheets(c), ...signSheets(c)] : []), ...materialSheets(c)];
  return [...made, ...documentSheets({ ...c, drawn: ["GN-001", ...(c.drawn ?? []), ...made.map((q) => q.no)] })];
}
