// The sheets of the roof extras. Each appears only when the project has the thing it draws.
import type { SavedLayout } from "../../engine/layoutStore";
import { sheet, source, strip, APPROVAL, type Draft } from "../cad/details";
import { Detail, dimText, mmText } from "../cad/detailKit";
import { Pen, textW } from "../cad/pen";
import { FRAME, downScale, saidScale, sheetScale } from "../cad/frame";
import type { StudioDesign } from "../design";
import type { Plan } from "../drawings";
import { around } from "../../pv/turned";
import { num } from "../format";
import type { Gap } from "../siteData";
import { ZONE_LABEL, ballastPlan, type BallastPlan, type Zone } from "./ballast";
import { banner } from "./banner";
import { siteOf } from "../siteData";
import { deadLoad, loadWarnings } from "./deadLoad";
import { zoneLines } from "./zoneCheck";
import { LADDER_TYPES, climbM, ladderOf, laddersOf } from "./ladder";
import { FOOTING, MEMBERS, engineerOf, membersOf } from "./members";

const AREA = { x: 28, y: 14, w: 268, h: 222 };

type Spot = { x: number; y: number };
/** Text of this size and the room a two-digit count takes beside its mark, mm on paper. */
const TEXT = 1.6, ROOM = { w: 2.4, h: 1.8 };
/** Continuation sheets beyond this are a book nobody prints; the rest is then told by the marks and the legend. */
const MAX_PAGES = 24;

/**
 * Where each count can be written without lying on a mark or another count: right of its base, then left, above, below.
 * A base with no free place gets null.
 */
function places(at: Spot[]): Array<Spot | null> {
  const cell = 4, grid = new Map<string, Array<{ x: number; y: number; w: number; h: number }>>();
  const keys = (b: { x: number; y: number; w: number; h: number }) => { const out: string[] = []; for (let x = Math.floor(b.x / cell); x <= Math.floor((b.x + b.w) / cell); x++) for (let y = Math.floor(b.y / cell); y <= Math.floor((b.y + b.h) / cell); y++) out.push(`${x},${y}`); return out; };
  const take = (b: { x: number; y: number; w: number; h: number }) => keys(b).forEach((k) => grid.get(k)?.push(b) ?? grid.set(k, [b]));
  const clear = (b: { x: number; y: number; w: number; h: number }) => keys(b).every((k) => (grid.get(k) ?? []).every((o) => b.x >= o.x + o.w || o.x >= b.x + b.w || b.y >= o.y + o.h || o.y >= b.y + b.h));
  for (const q of at) take({ x: q.x - 0.8, y: q.y - 0.8, w: 1.6, h: 1.6 });
  return at.map((q) => {
    const spot = [{ x: q.x + 1, y: q.y - 0.9 }, { x: q.x - 1 - ROOM.w, y: q.y - 0.9 }, { x: q.x - ROOM.w / 2, y: q.y - 0.9 - ROOM.h }, { x: q.x - ROOM.w / 2, y: q.y + 0.9 }].find((s) => clear({ ...s, ...ROOM }));
    if (spot) take({ ...spot, ...ROOM });
    return spot ?? null;
  });
}

interface Window { x: number; y: number; w: number; h: number }
/** The roof of one window at `k` paper mm per roof mm, with counts where they fit. Returns how many bases got none. */
function drawBases(p: Pen, plan: Plan, bases: BallastPlan["bases"], w: Window, k: number, area: typeof AREA, counts: boolean, mark = 0.8): number {
  const at = (q: Spot) => ({ x: area.x + (q.x - w.x) * k, y: area.y + (q.y - w.y) * k });
  const seen = (q: Spot) => q.x >= w.x && q.x < w.x + w.w && q.y >= w.y && q.y < w.y + w.h;
  const meets = (pts: Spot[]) => Math.min(...pts.map((q) => q.x)) < w.x + w.w && Math.max(...pts.map((q) => q.x)) > w.x && Math.min(...pts.map((q) => q.y)) < w.y + w.h && Math.max(...pts.map((q) => q.y)) > w.y;
  // Lines are cut to the window so an enlarged view never runs off the sheet.
  const cut = (q: Spot) => at({ x: Math.max(w.x, Math.min(w.x + w.w, q.x)), y: Math.max(w.y, Math.min(w.y + w.h, q.y)) });
  for (const block of plan.blocks) if (block.outline.length > 2 && meets(block.outline)) p.shape("SEGMEN", block.outline.map(cut));
  for (const m of plan.modules) { const c = [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y }, { x: m.x + m.w, y: m.y + m.h }, { x: m.x, y: m.y + m.h }]; if (meets(c)) p.shape("PV_MODUL", c.map(cut)); }
  const own = bases.filter(seen), spots = own.map(at);
  own.forEach((q, i) => {
    const { x, y } = spots[i];
    if (q.zone === "corner") p.box("FONDASI", x - mark, y - mark, 2 * mark, 2 * mark, "#000");
    else if (q.zone === "edge") p.box("FONDASI", x - mark, y - mark, 2 * mark, 2 * mark, "#999");
    else p.circle("FONDASI", x, y, mark * 0.9, "#fff");
  });
  if (!counts) return own.length;
  let none = 0;
  places(spots).forEach((s, i) => { if (s) p.text(s.x, s.y + 0.2, own[i].blocks === null ? "?" : String(own[i].blocks), { h: TEXT, l: "FONDASI" }); else none++; });
  return none;
}

/** Distances between the rows and columns of bases, so they can be marked out on the roof. */
function baseChain(p: Pen, bases: BallastPlan["bases"], w: Window, k: number, area: typeof AREA) {
  const own = bases.filter((q) => q.x >= w.x && q.x < w.x + w.w && q.y >= w.y && q.y < w.y + w.h);
  for (const [dir, key] of [["x", "x"], ["y", "y"]] as const) {
    const at: number[] = [];
    for (const v of own.map((q) => q[key]).sort((a, b) => a - b)) if (!at.length || (v - at[at.length - 1]) * k >= 5.5) at.push(v); // closer than a value is wide, two would lie on each other
    // More positions than can be read apart stay without a chain; the setting-out sheets have them.
    if (at.length < 2 || at.length > 40) continue;
    const on = (v: number) => (dir === "x" ? area.x + (v - w.x) * k : area.y + (v - w.y) * k);
    for (let i = 1; i < at.length; i++) dimText(p, dir, on(at[i - 1]), on(at[i]), (dir === "x" ? area.y : area.x) - 4, dir === "x" ? area.y : area.x, String(Math.round(at[i] - at[i - 1])));
  }
}

/** Inside the top left corner of its part where the part is large enough; else outside it, joined by a leader. */
export function partName(p: Pen, name: string, part: { x: number; y: number; w: number; h: number }, plan: { x: number; y: number; w: number; h: number }, marks: Array<{ x: number; y: number }> = []) {
  const h = 2.2, w = textW(name, h, true) + 1;
  if (part.w >= w + 2 && part.h >= h + 2) {
    // The first place in the part, from its top left corner, that no base mark stands in.
    const free = (x: number, y: number) => !marks.some((q) => q.x > x - 0.8 && q.x < x + w + 0.8 && q.y > y - h - 0.6 && q.y < y + 0.8);
    for (let y = part.y + h + 0.6; y <= part.y + part.h - 0.6; y += 0.3) for (let x = part.x + 1; x + w <= part.x + part.w - 0.5; x += 2) if (free(x, y)) return p.text(x, y, name, { h, b: true, clear: true });
  }
  // Above the plan, or on a second row of names where the plan starts at the top of the sheet.
  const x = Math.min(part.x - (plan.y - 6 < FRAME.y0 + 4 ? w + 2 : 0), plan.x + plan.w - w), y = plan.y - 6 < FRAME.y0 + 4 ? plan.y + 9 : plan.y - 6;
  p.text(x, y, name, { h, b: true, clear: true });
  p.line("UKURAN", [Math.max(x, Math.min(part.x + part.w / 2, x + w)), y + 0.8], [part.x + part.w / 2, part.y + part.h / 2]);
}

/** The plan of the ballast; where the counts do not all fit on one sheet, enlarged parts follow it. */
function ballastSheets(plan: Plan, b: BallastPlan, warnings: string[]): Draft[] {
  // With a mat, the plan gives up the bottom of the sheet to the section through one base.
  // The roof itself: equipment and pins off the roof belong to other sheets, and would make the roof look larger than it is.
  const p = new Pen(), view = around([...plan.modules, ...plan.blocks.flatMap((x) => x.outline.map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 })))]);
  const area = { ...AREA, h: b.pad ? AREA.h - 80 : AREA.h }, k = 1 / sheetScale(view, area);
  const whole = { x: view.x, y: view.y, w: view.w + 1, h: view.h + 1 };
  const fits = places(b.bases.map((q) => ({ x: (q.x - view.x) * k, y: (q.y - view.y) * k }))).every(Boolean);
  // Enlarge until the closer pairs of bases stand a label apart, then cut the roof into sheets of that scale.
  const near = fits ? [] : b.bases.map((q, i) => b.bases.reduce((m, o, j) => (i === j ? m : Math.min(m, Math.hypot(o.x - q.x, o.y - q.y) || m)), Infinity)).sort((x, y) => x - y);
  const inner = { x: AREA.x + 8, y: AREA.y + 8, w: AREA.w - 8, h: AREA.h - 8 };
  // A part is at least twice the size of the overview, or it would not be an enlargement.
  const big = fits ? k : 1 / downScale(1 / Math.max(2 * k, 4.5 / near[Math.floor(near.length / 10)])), span = { w: inner.w / big, h: inner.h / big };
  const cols = Math.ceil(view.w / span.w), rows = Math.ceil(view.h / span.h);
  const windows = fits || !Number.isFinite(big) ? [] : Array.from({ length: cols * rows }, (_, i) => ({ x: view.x + (i % cols) * span.w, y: view.y + Math.floor(i / cols) * span.h, ...span }))
    .filter((w) => b.bases.some((q) => q.x >= w.x && q.x < w.x + w.w && q.y >= w.y && q.y < w.y + w.h));
  const pages = windows.length <= MAX_PAGES ? windows : [];
  const none = drawBases(p, plan, b.bases, whole, k, area, fits);
  pages.forEach((w, i) => { const x = area.x + (w.x - view.x) * k, y = area.y + (w.y - view.y) * k, ww = Math.min(w.w, view.x + view.w - w.x) * k, hh = Math.min(w.h, view.y + view.h - w.y) * k; p.box("UKURAN", x, y, ww, hh); partName(p, `PV-008-${i + 2}`, { x, y, w: ww, h: hh }, { x: area.x, y: area.y, w: view.w * k, h: view.h * k }, b.bases.map((q) => ({ x: area.x + (q.x - view.x) * k, y: area.y + (q.y - view.y) * k }))); });
  if (b.pad) {
    const det = new Detail(p, { x: 21, y: 170, w: 200, h: 70 }, "Potongan satu alas pemberat", { x: -150, y: -80, w: 800, h: 320 }, [`Alas pelindung membran: ${b.pad}`, "Alas dudukan", "Blok pemberat", "Membran atap"], { dimsBelow: 0 });
    det.line("SEGMEN", [-150, 0], [650, 0]); det.hatch("concrete", -150, -60, 800, 60);
    det.rect("FONDASI", 0, 0, 500, 20, "#000"); det.rect("RANGKA", 30, 20, 440, 30, "#fff");
    for (const x of [60, 270]) det.rect("RANGKA", x, 50, 170, 100, "#eee");
    det.item(10, 10); det.item(250, 35); det.item(140, 100); det.item(600, -30);
    det.end();
  }
  const zones = (Object.keys(ZONE_LABEL) as Zone[]).map((z) => ({ z, own: b.bases.filter((q) => q.zone === z) })).filter((x) => x.own.length);
  const missing: Gap[] = [...b.missing.map((text) => ({ text, to: "layout" as const })), ...(b.kg ? [] : [{ text: "Berat satu blok pemberat", to: "layout" as const }])];
  const key = `Kotak hitam: alas di sudut atap. Kotak abu: di tepi. Lingkaran: di tengah.${b.blocks === null ? " Tanda tanya: jumlah blok untuk zona alas itu belum diisi." : ""}`;
  // Overall sizes only where they are sizes of the roof: around a turned block they would be those of a box nobody can measure.
  if (!plan.blocks.some((x) => x.turned)) {
    dimText(p, "x", area.x, area.x + view.w * k, area.y + view.h * k + 5, area.y + view.h * k, String(Math.round(view.w)));
    dimText(p, "y", area.y, area.y + view.h * k, area.x - 5, area.x, String(Math.round(view.h)));
  }
  p.text(area.x, area.y + view.h * k + 11, `Skala 1:${saidScale(1 / k)}`, { h: 2 });
  strip(p, [
    key + (fits ? " Angka: jumlah blok di alas itu." : pages.length ? ` Angka per alas ada di lembar PV-008-2 sampai PV-008-${pages.length + 1}.` : ` ${num(none)} alas tidak diberi angka sendiri karena terlalu rapat; jumlahnya menurut tanda zonanya di bawah ini.`),
    ...zones.map(({ z, own }) => `${ZONE_LABEL[z]}: ${num(own.length)} alas × ${own[0].blocks === null ? "belum ada" : num(own[0].blocks)} blok${own[0].blocks === null ? "" : ` = ${num(own.length * own[0].blocks)}`}.`),
    `Jumlah ${num(b.bases.length)} alas, ${b.blocks === null ? "jumlah blok belum lengkap" : `${num(b.blocks)} blok${b.kg ? `, ${num(b.blocks * b.kg)} kg` : ""}`}.`,
    ...(b.pad ? [`Di bawah tiap alas: ${b.pad}. Jangan menutup jalur air.`] : []),
    APPROVAL,
  ], missing, banner(p, 14, warnings));
  const parts = pages.map((w, i) => {
    const q = new Pen(), left = drawBases(q, plan, b.bases, w, big, inner, true, 1.3);
    baseChain(q, b.bases, w, big, inner);
    q.text(inner.x, 238, `Skala 1:${saidScale(1 / big)}`, { h: 2 });
    strip(q, [`Perbesaran bagian bertanda PV-008-${i + 2} di lembar PV-008.`, key + " Angka: jumlah blok di alas itu.", ...(left ? [`${num(left)} alas di lembar ini tidak diberi angka karena terlalu rapat; lihat jumlah per zona di PV-008.`] : [])], []);
    return sheet(`ballast-${i + 2}`, `PV-008-${i + 2}`, `Denah pemberat, bagian ${i + 1}`, q, [], "Gambar tata letak");
  });
  return [sheet("ballast", "PV-008", "Denah pemberat", p, missing, "Gambar tata letak"), ...parts];
}

function ladderSheet(layout: SavedLayout | null): Draft {
  const l = ladderOf(layout), climb = climbM(layout), H = climb ? climb * 1000 : 4000, w = l.widthMm ?? 450, rung = l.rungMm ?? 300, top = l.topMm ?? 1000, p = new Pen();
  const det = new Detail(p, { x: 21, y: 11, w: 139, h: 229 }, "Tampak depan tangga", { x: -700, y: -250, w: w + 1400, h: H + top + 500 },
    [`Tiang tangga, lebar bersih ${mmText(l.widthMm)}`, `Anak tangga, jarak ${mmText(l.rungMm)}`, l.type ? LADDER_TYPES[l.type] : "Jenis pengaman belum dipilih", "Tepi atap"], { dimsBelow: 2 });
  det.line("TANAH", [-700, 0], [w + 700, 0]); det.line("SEGMEN", [-700, H], [w + 700, H]);
  for (const x of [-40, w]) det.rect("RANGKA", x, 0, 40, H + top, "#fff");
  for (let y = rung; y <= H; y += rung) det.line("RANGKA", [0, y], [w, y]);
  if (l.type === "cage") { for (let y = 2200; y <= H + top; y += 900) det.line("SEGMEN", [-300, y], [w + 300, y]); for (const x of [-300, w / 2, w + 300]) det.line("SEGMEN", [x, Math.min(2200, H)], [x, H + top]); }
  if (l.type === "rail") det.rect("INVERTER", w / 2 - 15, 0, 30, H + top, "#fff");
  det.item(-20, H * 0.3); det.item(w / 2, rung * 3); det.item(w / 2, H * 0.7); det.item(w + 500, H);
  det.dimY(0, H, -450, `naik ${mmText(climb ? Math.round(H) : null)}`); det.dimY(H, H + top, -450, `di atas atap ${mmText(l.topMm)}`); det.dimX(0, w, -150, mmText(l.widthMm));
  det.end();
  // Cut through the wall: what stands behind the ladder and what catches somebody who slips.
  const off = 180, wall = 200, par = siteOf(layout).parapetMm ?? 0, cage = l.type === "cage", arrest = l.type === "rail";
  const side = new Detail(p, { x: 161, y: 11, w: 139, h: 229 }, "Potongan samping", { x: -1100, y: -250, w: 2200, h: H + top + 500 },
    ["Dinding dan atap", "Tiang tangga", "Angkur ke dinding, dari pembuat tangga", cage ? "Sangkar pengaman" : arrest ? "Rel penahan jatuh" : "Penahan jatuh belum dipilih"], { dimsBelow: 1, scale: det.scale });
  side.line("TANAH", [-1100, 0], [1100, 0]);
  side.rect("SEGMEN", 0, 0, wall, H, "#eee"); side.hatch("concrete", 0, 0, wall, H); side.line("SEGMEN", [wall, H], [1100, H]);
  if (par) side.rect("RANGKA", 0, H, wall, par, "#fff");
  side.rect("RANGKA", -off - 20, 0, 40, H + top, "#fff");
  for (let y = Math.min(500, H / 2); y < H; y += 1500) side.line("RANGKA", [-off, y], [0, y]);
  if (cage) { for (let y = 2200; y <= H + top; y += 900) side.line("SEGMEN", [-off - 700, y], [-off, y]); side.line("SEGMEN", [-off - 700, Math.min(2200, H)], [-off - 700, H + top]); }
  if (arrest) side.rect("INVERTER", -off - 55, 0, 30, H + top, "#fff");
  side.item(600, H); side.item(-off, H * 0.35); side.item(-off / 2, Math.min(500, H / 2)); side.item(cage ? -off - 700 : -off - 40, Math.min(H, Math.max(2600, H * 0.8)));
  side.end();
  const missing: Gap[] = [...(l.type ? [] : [{ text: "Jenis tangga", to: "layout" as const }]), ...(climb ? [] : [{ text: "Tinggi naik tangga atau tinggi lisplang, dari survey", to: "layout" as const }]), ...(l.widthMm && l.rungMm && l.topMm ? [] : [{ text: "Lebar, jarak anak tangga dan tinggi di atas atap, dari pembuat tangga", to: "layout" as const }])];
  strip(p, [`${num(laddersOf(layout).length)} tangga, letaknya di PV-001 bertanda TG.`, "Ukuran, angkur dan penahan jatuh mengikuti gambar pembuat tangga; jarak tangga dari dinding digambar skematik."], missing);
  return sheet("ladder", "PV-009", "Detail tangga akses atap", p, missing);
}

function memberSheet(d: StudioDesign, layout: SavedLayout | null): Draft {
  const m = membersOf(layout)!, who = engineerOf(layout), p = new Pen();
  const L = m.footingL ?? 600, D = m.footingD ?? 600, W = m.footingW ?? 600;
  const det = new Detail(p, { x: 21, y: 11, w: 139, h: 150 }, "Potongan fondasi dan kaki", { x: -300, y: -D - 250, w: L + 600, h: D + 850 },
    [`${MEMBERS.column}: ${m.column ?? "belum ada"}`, `${MEMBERS.anchor}: ${m.anchor ?? "belum ada"}`, `${MEMBERS.footing}: ${m.footing ?? "mutu belum ada"}`], { dimsBelow: 2 });
  det.line("TANAH", [-300, 0], [L + 300, 0]);
  det.rect("FONDASI", 0, -D, L, D, "#eee"); det.hatch("concrete", 0, -D, L, D);
  det.rect("RANGKA", L / 2 - 40, 0, 80, 500, "#fff"); det.rect("RANGKA", L / 2 - 90, 0, 180, 15, "#fff");
  for (const x of [L / 2 - 65, L / 2 + 65]) det.line("INVERTER", [x, 40], [x, -Math.min(300, D * 0.6)]);
  det.item(L / 2, 350); det.item(L / 2 + 65, -120); det.item(L * 0.2, -D * 0.6);
  det.dimX(0, L, -D, `panjang ${mmText(m.footingL)}`); det.dimY(-D, 0, 0, `dalam ${mmText(m.footingD)}`);
  det.end();
  const plan = new Detail(p, { x: 161, y: 11, w: 139, h: 150 }, "Tampak atas fondasi", { x: -300, y: -300, w: L + 600, h: W + 600 }, [], { dimsBelow: 2, scale: det.scale });
  plan.rect("FONDASI", 0, 0, L, W, "#eee"); plan.rect("RANGKA", L / 2 - 90, W / 2 - 90, 180, 180, "#fff"); plan.rect("RANGKA", L / 2 - 40, W / 2 - 40, 80, 80, "#fff");
  plan.dimX(0, L, 0, mmText(m.footingL)); plan.dimY(0, W, 0, `lebar ${mmText(m.footingW)}`);
  plan.end();
  let y = det.box.y + det.box.h + 11;
  for (const [k, label] of Object.entries(MEMBERS) as Array<[keyof typeof MEMBERS, string]>) { p.text(26, y, label, { h: 2.4, b: true }); p.text(80, y, m[k] ?? "belum ada", { h: 2.4 }); y += 6; }
  p.text(26, y + 2, `Ahli struktur: ${who.name || "nama belum diisi"}${who.no ? `, ${who.no}` : ""}`, { h: 2.8, b: true });
  const missing: Gap[] = [...(Object.keys(MEMBERS) as Array<keyof typeof MEMBERS>).filter((k) => !m[k] && (k !== "footing" && k !== "anchor" && k !== "column" ? d.ground : true)).map((k) => ({ text: `${MEMBERS[k]}, dari ahli struktur`, to: "mounting" as const })),
    ...(Object.keys(FOOTING) as Array<keyof typeof FOOTING>).filter((k) => !m[k]).map((k) => ({ text: `${FOOTING[k]}, dari ahli struktur`, to: "mounting" as const })), ...(who.name ? [] : [{ text: "Nama ahli struktur", to: "mounting" as const }])];
  strip(p, ["Profil, fondasi dan sambungan diisi dari hitungan ahli struktur; gambar ini tidak menghitungnya.", source("Sumber data", m.source), APPROVAL], missing);
  return sheet("members", "PV-010", "Rangka dan fondasi", p, missing);
}

export function extraSheets(d: StudioDesign, layout: SavedLayout | null, plan: Plan): Draft[] {
  const ballast = d.ground ? null : ballastPlan(layout, plan.supports);
  return [...(ballast ? ballastSheets(plan, ballast, [...loadWarnings(deadLoad(d, layout)), ...zoneLines(d, layout)]) : []), ...(laddersOf(layout).length ? [ladderSheet(layout)] : []), ...(membersOf(layout) ? [memberSheet(d, layout)] : [])];
}
