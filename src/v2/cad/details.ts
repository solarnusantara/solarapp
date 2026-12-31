// Detail sheets drawn from the project's own sizes. A size only a maker or an engineer knows comes from its field;
// without it the part is still sketched so the sheet reads, but its dimension says "belum ada".
import { sourceText } from "../../source";
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import type { Plan } from "../drawings";
import { num } from "../format";
import { needs, roofKind } from "../mountingSite";
import { mountingInputs } from "../mounting";
import { roofKitOf, roofLinesOf } from "../roofKit";
import type { Gap, SiteData, SiteKey } from "../siteData";
import { surveyOf } from "../survey";
import { Detail, mmText, type Box } from "./detailKit";
import { notes } from "./frame";
import { spacingProblems, spacingText } from "./spacing";
import { Pen } from "./pen";

export interface Draft { id: string; no: string; title: string; type: string; scale: null; missing: Gap[]; pen: Pen }
export const sheet = (id: string, no: string, title: string, pen: Pen, missing: Gap[], type = "Detail"): Draft => ({ id, no, title, type, scale: null, missing, pen });
/** Source line under the notes; a value without a source says so. */
export const source = (label: string, v: string | undefined) => `${label}: ${sourceText(v) ? v : "sumber belum dicatat"}.`;
/** Notes and the list of gaps in the strip beside the drawing. */
export function strip(p: Pen, list: string[], missing: Gap[], y = 14) {
  y = notes(p, y, "Catatan", ["Ukuran dalam mm. Gambar detail ini bersifat skematik dan membutuhkan datasheet material pabrikan terkait agar tidak terjadi kesalahan lapangan. Bagian bertulisan \"belum ada\" jangan diukur.", ...list]);
  if (missing.length) notes(p, y, "Data yang belum ada", missing.map((m) => m.text));
}
export const APPROVAL = "Gambar ini bukan persetujuan struktur. Harus diperiksa dan ditandatangani ahli struktur berlisensi.";

const CELLS: Box[] = [{ x: 21, y: 11, w: 139.5, h: 114.5 }, { x: 160.5, y: 11, w: 139.5, h: 114.5 }, { x: 21, y: 125.5, w: 139.5, h: 114.5 }, { x: 160.5, y: 125.5, w: 139.5, h: 114.5 }];

/** Rail seen from its end, 40 × 40 with its slot, then the module frame and a clamp on top. Sizes are schematic. */
function railAndModule(d: Detail, x: number, y: number, frame: number) {
  d.rect("RANGKA", x - 20, y, 40, 40, "#fff"); d.hatch("metal", x - 20, y, 40, 6);
  d.line("RANGKA", [x - 7, y + 40], [x - 7, y + 30], [x + 7, y + 30], [x + 7, y + 40]);
  d.rect("PV_MODUL", x + 4, y + 40, 96, frame, "#fff"); d.line("PV_MODUL", [x + 16, y + 40 + frame - 4], [x + 100, y + 40 + frame - 4]);
  d.poly("SEGMEN", [[x - 16, y + 40], [x - 16, y + 44 + frame], [x + 14, y + 44 + frame], [x + 14, y + 40 + frame], [x - 4, y + 40 + frame], [x - 4, y + 40]], "#fff");
  d.line("RANGKA", [x - 10, y + 50 + frame], [x - 10, y + 32]);
}
const screw = (d: Detail, x: number, from: number, to: number) => {
  d.rect("RANGKA", x - 6, from, 12, 5, "#fff");
  d.line("RANGKA", [x, from], [x, to]);
  for (let y = from - 6; y > to; y -= 5) d.line("KOP_TIPIS", [x - 3, y - 2], [x + 3, y + 1]);
};

interface Ctx { d: StudioDesign; layout: SavedLayout | null; plan: Plan; site: SiteData; thick: number | null; frame: number }

function attachment(p: Pen, box: Box, c: Ctx) {
  const s = c.site, kind = roofKind(surveyOf(c.layout).roofType), frame = c.frame;
  const part = `Dudukan: ${s.attachName || "tipe belum ada"}`, seal = `Kedap air: ${s.waterproof || "cara belum dipilih"}`, scr = s.screwSpec || "spesifikasi belum ada", rail = "Rel aluminium, dilihat dari ujung", mod = "Bingkai modul dan clamp";
  if (kind === "trapezoid") {
    const P = s.ribPitchMm ?? 250, H = s.ribHeightMm ?? 30, top = 28, a = 90, b = a + P, W = b + 120;
    const d = new Detail(p, box, "Dudukan di atap metal bergelombang", { x: -40, y: -H - 90, w: Math.max(W, a + 180) + 40, h: H + 90 + 110 + frame }, [`Lembar atap, tebal paling tipis ${mmText(s.sheetMinMm, " mm")}`, "Gording", `Sekrup berkaret di puncak rusuk: ${scr}`, seal, part, rail, mod]);
    const rib = (x: number): Array<[number, number]> => [[x - top / 2 - H * 0.6, -H], [x - top / 2, 0], [x + top / 2, 0], [x + top / 2 + H * 0.6, -H]];
    const prof: Array<[number, number]> = [[-40, -H]];
    for (let x = a; x < W; x += P) prof.push(...rib(x));
    prof.push([Math.max(W, a + 180), -H]);
    d.line("SEGMEN", ...prof);
    d.line("RANGKA", [-40, -H - 3], [Math.max(W, a + 180), -H - 3]);
    // Purlin right under the sheet, the screw through the crest into it, the rail beside the screw.
    d.rect("RANGKA", -20, -H - 8, a + 100, 5); d.hatch("metal", -20, -H - 8, a + 100, 5); d.line("RANGKA", [-20, -H - 3], [-20, -H - 68], [a + 80, -H - 68]);
    d.rect("FONDASI", a - 14, 0, 28, 4, "#eee"); d.poly("RANGKA", [[a - 16, 4], [a + 20, 4], [a + 20, 54], [a + 14, 54], [a + 14, 10], [a - 16, 10]], "#fff");
    railAndModule(d, a + 40, 24, frame);
    screw(d, a, 10, -H - 24);
    d.item(Math.max(W, a + 180) - 30, -H); d.item(a - 8, -H - 66); d.item(a, -H - 18); d.item(a - 11, 2); d.item(a + 17, 30); d.item(a + 56, 30); d.item(a + 110, 64 + frame / 2);
    d.dimX(a, b, -H - 68, `rusuk ${mmText(s.ribPitchMm)}`); d.dimY(-H, 0, -40, `${mmText(s.ribHeightMm)}`); d.dimY(0, 64, -40, `${mmText(s.standOffMm)}`, 1);
    d.end();
  } else if (kind === "seam") {
    const P = s.seamPitchMm ?? 400, H = s.seamHeightMm ?? 40, a = 80, b = a + P;
    const d = new Detail(p, box, "Klem di atap standing seam, tanpa lubang", { x: -40, y: -60, w: b + 90, h: 60 + H + 110 + frame }, [`Lembar atap berlipat (standing seam)`, `Klem lipatan: ${s.attachName || "tipe belum ada"}`, `Sekrup penjepit, torsi ${mmText(s.seamTorqueNm, " Nm")}: ${scr}`, rail, mod, seal]);
    d.line("SEGMEN", [-40, 0], [a - 4, 0], [a - 4, H], [a - 9, H], [a - 9, H + 8], [a + 9, H + 8], [a + 9, H], [a + 4, H], [a + 4, 0], [b - 4, 0], [b - 4, H], [b - 9, H], [b - 9, H + 8], [b + 9, H + 8], [b + 9, H], [b + 4, H], [b + 4, 0], [b + 50, 0]);
    d.rect("KOP_TIPIS", -40, -40, b + 90, 34); d.hatch("insulation", -40, -40, b + 90, 34);
    d.poly("RANGKA", [[a - 22, H - 8], [a - 22, H + 24], [a + 22, H + 24], [a + 22, H - 8], [a + 10, H - 8], [a + 10, H + 10], [a - 10, H + 10], [a - 10, H - 8]], "#fff");
    d.line("RANGKA", [a - 36, H + 2], [a - 9, H + 2]); d.rect("RANGKA", a - 42, H - 4, 8, 12, "#fff");
    railAndModule(d, a + 4, H + 24, frame);
    d.item(b - 8, 0); d.item(a + 18, H); d.item(a - 40, H + 2); d.item(a + 22, H + 40); d.item(a + 80, H + 64 + frame / 2); d.item(a - 9, H + 6);
    d.dimX(a, b, -40, `lipatan ${mmText(s.seamPitchMm)}`); d.dimY(0, H, -40, mmText(s.seamHeightMm)); d.dimY(0, H + 64, -40, mmText(s.standOffMm), 1);
    d.end();
  } else if (kind === "tile") {
    const w = s.rafterWidthMm ?? 60, clear = s.tileClearMm ?? 5, x = 150, W = 420;
    const d = new Detail(p, box, "Kait di atap genteng", { x: 0, y: -100, w: W, h: 100 + 130 + frame }, [`Genteng`, "Kaso", `Kait genteng: ${s.attachName || "tipe belum ada"}`, `Sekrup kait ke kaso: ${scr}`, rail, mod, `${seal}. Kait tidak boleh menumpu di genteng`]);
    d.rect("RANGKA", x - w / 2, -100, w, 70); d.hatch("metal", x - w / 2, -100, w, 70);
    d.rect("KOP_TIPIS", 0, -30, W, 10);
    const tile: Array<[number, number]> = [];
    for (let v = 0; v <= W; v += 10) tile.push([v, -20 + 14 * Math.max(0, Math.sin((v / 140) * Math.PI * 2))]);
    d.line("SEGMEN", ...tile); d.line("RANGKA", ...tile.map(([u, v]): [number, number] => [u, v - 9]));
    const h = 8 + clear + 14;
    d.poly("RANGKA", [[x - 20, -30], [x + 40, -30], [x + 40, -24], [x + 70, -24 + h - 8], [x + 70, h + 20], [x + 100, h + 20], [x + 100, h + 28], [x + 62, h + 28], [x + 62, -18 + h - 8], [x + 34, -24], [x - 20, -24]], "#fff");
    screw(d, x, -24, -90);
    railAndModule(d, x + 90, h + 28, frame);
    d.item(W - 60, -16); d.item(x - w / 2 + 6, -80); d.item(x + 62, h); d.item(x, -60); d.item(x + 108, h + 44); d.item(x + 170, h + 68 + frame / 2); d.item(x + 66, -14);
    d.dimX(x - w / 2, x + w / 2, -100, `kaso ${mmText(s.rafterWidthMm)}`); d.dimY(-20, -20 + clear, x + 10, `celah ${mmText(s.tileClearMm)}`);
    d.end();
  } else if (kind === "concrete") {
    const plate = s.basePlateMm ?? 150, depth = s.anchorDepthMm ?? 80, edge = 120, x = edge + plate / 2, W = edge + plate + 120;
    const d = new Detail(p, box, "Kaki rangka di dak beton", { x: -10, y: -Math.max(140, depth + 50), w: W, h: Math.max(140, depth + 50) + 120 + frame }, ["Pelat dak beton", `Lapisan kedap air: ${s.membrane || "belum ada"}`, `Angkur: ${scr}`, `Pelat dasar. ${seal}`, part, rail, mod], { dimsBelow: 2 });
    const t = Math.max(110, depth + 30);
    d.rect("SEGMEN", 0, -t, W - 10, t); d.hatch("concrete", 0, -t, W - 10, t);
    d.rect("FONDASI", 0, 0, W - 10, 5, "#eee"); d.line("RANGKA", [0, 5], [W - 10, 5]);
    d.rect("RANGKA", edge, 5, plate, 10, "#fff"); d.hatch("metal", edge, 5, plate, 10);
    for (const u of [edge + plate * 0.18, edge + plate * 0.82]) { d.line("RANGKA", [u, 24], [u, -depth]); d.rect("RANGKA", u - 8, 15, 16, 7, "#fff"); d.line("RANGKA", [u - 6, -depth + 14], [u, -depth], [u + 6, -depth + 14]); }
    d.rect("RANGKA", x - 15, 15, 30, 40, "#fff");
    railAndModule(d, x, 55, frame);
    d.item(40, -t + 20); d.item(60, 3); d.item(edge + plate * 0.82, -depth / 2); d.item(edge + plate - 8, 10); d.item(x + 15, 35); d.item(x + 20, 75); d.item(x + 80, 95 + frame / 2);
    d.dimX(edge, edge + plate, -t, `pelat ${mmText(s.basePlateMm)}`, 1); d.dimX(0, edge + plate * 0.18, -t, `tepi dak ≥ ${mmText(s.edgeMinMm)}`); d.dimY(-depth, 0, edge + plate * 0.18, `tanam ${mmText(s.anchorDepthMm)}`);
    d.end();
  } else {
    p.box("KOP_TIPIS", box.x, box.y, box.w, box.h);
    p.text(box.x + 3, box.y + 5, "DETAIL DUDUKAN", { h: 2.2, b: true });
    p.lines(box.x + 3, box.y + 12, box.w - 6, "Detail dudukan digambar setelah jenis atap diisi di Survey: metal bergelombang, standing seam, genteng atau dak beton.");
  }
}

/** Section along the rail: how a clamp holds the frame, with the maker's overlap and torque. */
function clamp(p: Pen, box: Box, c: Ctx, mid: boolean) {
  const s = c.site, t = c.frame, lap = s.clampOverlapMm ?? 10, gap = c.plan.blocks[0]?.gap ?? 20, over = s.endOverhangMm ?? 30, torque = mid ? s.midTorqueNm : s.endTorqueNm;
  const d = new Detail(p, box, mid ? "Mid clamp, di antara dua modul" : "End clamp, ujung rel", mid ? { x: -80, y: -45, w: 160, h: 45 + t + 30 } : { x: -90, y: -45, w: 100 + over, h: 45 + t + 30 },
    ["Rel aluminium", `Bingkai modul, tebal ${mmText(c.thick)}`, `${mid ? "Mid" : "End"} clamp, menutup bingkai ${mmText(s.clampOverlapMm, " mm")}`, `Baut dan mur rel, torsi ${mmText(torque, " Nm")}`], { dimsBelow: 2 });
  const frame = (from: number, to: number, edge: -1 | 1) => {
    const x = edge > 0 ? from : to - 22;
    d.rect("PV_MODUL", x, 0, 22, t, "#fff"); d.hatch("metal", x, 0, 22, 2.5); d.hatch("metal", x, t - 2.5, 22, 2.5);
    d.rect("PV_MODUL", edge > 0 ? from + 8 : from, t - 8, to - from - 8, 4, "#fff");
  };
  const left = mid ? -80 : -90, right = mid ? 80 : over;
  d.rect("RANGKA", left, -40, right - left, 40, "#fff"); d.line("RANGKA", [left, -10], [right, -10]); d.hatch("metal", left, -40, right - left, 5);
  if (mid) {
    frame(left, -gap / 2, -1); frame(gap / 2, right, 1);
    d.poly("SEGMEN", [[-gap / 2 - lap, t], [-gap / 2 - lap, t + 4], [gap / 2 + lap, t + 4], [gap / 2 + lap, t], [gap / 2 - 1, t], [gap / 2 - 1, 6], [-gap / 2 + 1, 6], [-gap / 2 + 1, t]], "#fff");
  } else {
    frame(left, 0, -1);
    d.poly("SEGMEN", [[-lap, t], [-lap, t + 4], [14, t + 4], [14, 4], [22, 4], [22, 0], [2, 0], [2, t]], "#fff");
  }
  const bolt = mid ? 0 : 8;
  d.rect("RANGKA", bolt - 6, t + 4, 12, 6, "#fff"); d.line("RANGKA", [bolt, t + 4], [bolt, -8]); d.rect("RANGKA", bolt - 7, -10, 14, 5, "#111");
  d.item(left + 25, -25); d.item(left + 10, t / 2); d.item(mid ? gap / 2 + lap - 1 : -lap + 1, t + 2); d.item(bolt, -7);
  d.dimY(0, t, left, mmText(c.thick));
  if (mid) { d.dimX(-gap / 2, gap / 2, -40, `celah ${mmText(c.plan.blocks[0]?.gap)}`, 1); d.dimX(gap / 2, gap / 2 + lap, -40, `tutup ${mmText(s.clampOverlapMm)}`); }
  else { d.dimX(0, over, -40, `lebih ${mmText(s.endOverhangMm)}`); d.dimX(-lap, 0, -40, `tutup ${mmText(s.clampOverlapMm)}`, 1); }
  d.end();
}

/** One module with its two rails and the zone the module manual allows a clamp in. */
function clampZone(p: Pen, box: Box, c: Ctx) {
  const b = c.plan.blocks[0], s = c.site;
  if (!b) return;
  const long = Math.max(b.moduleW, b.moduleH), short = Math.min(b.moduleW, b.moduleH), off = mountingInputs(c.layout).railOffsetMm || long / 4;
  const has = s.clampMinMm !== undefined && s.clampMaxMm !== undefined, ok = has && off >= s.clampMinMm! && off <= s.clampMaxMm!;
  const d = new Detail(p, box, "Letak clamp menurut manual modul", { x: -80, y: -80, w: short + 160, h: long + 160 },
    [`Modul ${Math.round(short)} × ${Math.round(long)}`, `Rel, ${mmText(off)} dari sisi pendek`, has ? `Zona clamp ${mmText(s.clampMinMm)} sampai ${mmText(s.clampMaxMm)}: rel ${ok ? "DI DALAM zona" : "DI LUAR zona"}` : "Zona clamp: belum ada, isi dari manual modul"], { dimsBelow: 1 });
  d.rect("PV_MODUL", 0, 0, short, long, "#fff");
  if (has) for (const y of [s.clampMinMm!, long - s.clampMaxMm!]) { const h = s.clampMaxMm! - s.clampMinMm!; d.rect("BELUM_ADA", 0, y, short, h); d.hatch("zone", 0, y, short, h); }
  for (const y of [off, long - off]) { d.line("REL", [-60, y], [short + 60, y]); for (const x of [0, short]) d.rect("SEGMEN", x - 18, y - 30, 36, 60, "#111"); }
  d.item(short / 2, long / 2); d.item(short * 0.75, off); d.item(short * 0.55, has ? (s.clampMinMm! + s.clampMaxMm!) / 2 : long - off);
  d.dimX(0, short, 0, `${Math.round(short)}`); d.dimY(0, off, 0, `${Math.round(off)}`); d.dimY(off, long - off, 0, `${Math.round(long - 2 * off)}`); d.dimY(0, long, 0, `${Math.round(long)}`, 1);
  d.end();
}

export function attachSheet(c: Ctx): Draft {
  const p = new Pen(), s = c.site, ground = c.d.ground, kind = roofKind(surveyOf(c.layout).roofType);
  const attachKeys: SiteKey[] = ["attachName", "screwSpec", ...(kind === "trapezoid" ? ["ribPitchMm", "ribHeightMm", "sheetMinMm", "standOffMm"] as SiteKey[] : kind === "seam" ? ["seamPitchMm", "seamHeightMm", "seamTorqueNm"] as SiteKey[] : kind === "tile" ? ["rafterWidthMm", "tileClearMm"] as SiteKey[] : kind === "concrete" ? ["basePlateMm", "anchorDepthMm", "edgeMinMm", "membrane"] as SiteKey[] : [])];
  const missing: Gap[] = [
    ...(ground || kind ? [] : [{ text: "Jenis atap, dari survey", to: "survey" as const }]),
    ...(ground || !kind ? [] : [...needs(s, "Ukuran dan tipe dudukan, dari pabriknya", attachKeys, "attachSource"), ...needs(s, "Cara kedap air tiap lubang", ["waterproof"])]),
    ...needs(s, "Data clamp dan torsinya, dari manual modul", ["clampMinMm", "clampMaxMm", "clampOverlapMm", "midTorqueNm", "endTorqueNm"], "clampSource"),
    ...needs(s, "Panjang rel lewat dari modul, dari manual rel", ["endOverhangMm"], "railSource"),
  ];
  if (!ground) attachment(p, CELLS[0], c);
  clamp(p, CELLS[ground ? 0 : 1], c, true); clamp(p, CELLS[ground ? 1 : 2], c, false); clampZone(p, CELLS[ground ? 2 : 3], c);
  strip(p, [
    ...(ground || !kind ? [] : [kind === "seam" ? "Klem standing seam tidak melubangi atap. Cocokkan tipe klem dengan profil lipatan." : "Setiap lubang pada atap ditutup kedap air sebelum dudukan dipasang. Sealant harus cocok dengan bahan atap.", source("Sumber data dudukan", s.attachSource)]),
    source("Sumber data clamp", s.clampSource), source("Sumber data rel", s.railSource), APPROVAL,
  ], missing);
  return sheet("detail-attach", "PV-005", ground ? "Detail clamp modul" : "Detail dudukan, kedap air dan clamp", p, missing);
}

/** Inverters side by side on their wall or frame, with the free room the maker asks for, and one seen from the side. */
export function inverterSheets(c: Ctx): Draft[] {
  const sol = c.d.solution;
  if (!sol) return [];
  const pages = Math.ceil(sol.stringGroups.length / 4);
  return [...Array.from({ length: pages }, (_, k) => inverterSheet(c, 4 * k)!), ...acdbSheet(c)];
}
/** The AC panel from the front and the side, once somebody has its size. */
function acdbSheet(c: Ctx): Draft[] {
  const s = c.site, sol = c.d.solution!;
  if (![s.acdbWmm, s.acdbHmm, s.acdbDmm].some((v) => v !== undefined)) return [];
  const W = s.acdbWmm ?? 0, H = s.acdbHmm ?? 0, D = s.acdbDmm ?? 0, mount = s.acdbMountMm ?? 0, front = s.acdbFrontMm ?? 0, high = mount + H + 300;
  const p = new Pen();
  const missing = needs(s, "Ukuran, tinggi pasang dan ruang kerja panel ACDB, dari pembuat panel", ["acdbWmm", "acdbHmm", "acdbDmm", "acdbMountMm", "acdbFrontMm"], "acdbSource");
  const name = sol.acPanels.length > 1 ? "ACDB-1" : "ACDB";
  // A box drawn to a size nobody gave would be read as real.
  if (s.acdbWmm === undefined || s.acdbHmm === undefined || s.acdbDmm === undefined || s.acdbMountMm === undefined) {
    p.box("BELUM_ADA", 120, 60, 90, 110);
    p.text(165, 112, name, { h: 4, a: "m", b: true }); p.text(165, 120, "ukuran belum diisi", { h: 3, a: "m" });
    const given = ([["lebar", s.acdbWmm], ["tinggi", s.acdbHmm], ["tebal", s.acdbDmm], ["tinggi pasang", s.acdbMountMm], ["ruang kerja", s.acdbFrontMm]] as const).filter(([, v]) => v !== undefined);
    strip(p, [...(given.length ? [`Sudah diisi: ${given.map(([k, v]) => `${k} ${mmText(v)}`).join(", ")}.`] : []), "Elevasi digambar setelah lebar, tinggi, tebal dan tinggi pasang diisi.", source("Sumber data panel", s.acdbSource)], missing);
    return [sheet("detail-acdb", "CV-003", "Elevasi panel ACDB", p, missing)];
  }
  const face = new Detail(p, { x: 21, y: 11, w: 139.5, h: 229 }, "Panel ACDB, tampak depan", { x: -250, y: -150, w: W + 500, h: high + 150 }, ["Panel ACDB", "Lantai"], { dimsBelow: 1 });
  face.line("TANAH", [-250, 0], [W + 250, 0]); face.hatch("concrete", -250, -110, W + 500, 110);
  face.rect("INVERTER", 0, mount, W, H, "#fff"); face.line("KOP_TIPIS", [W / 2, mount + 40], [W / 2, mount + H - 40]);
  face.note(W / 2, mount + H * 0.8, name, "m");
  face.item(W * 0.8, mount + H * 0.3); face.item(W + 150, 0);
  face.dimX(0, W, -110, `lebar ${mmText(s.acdbWmm)}`); face.dimY(mount, mount + H, -40, `tinggi ${mmText(s.acdbHmm)}`); if (mount) face.dimY(0, mount, -40, mmText(s.acdbMountMm));
  face.end();
  const side = new Detail(p, { x: 160.5, y: 11, w: 139.5, h: 229 }, "Panel ACDB, tampak samping", { x: -120, y: -150, w: D + front + 220, h: high + 150 }, ["Dinding atau rangka", "Ruang kerja di depan panel"], { dimsBelow: 1, scale: face.scale });
  side.line("TANAH", [-120, 0], [D + front + 100, 0]); side.hatch("concrete", -120, -110, D + front + 220, 110);
  side.rect("SEGMEN", -80, 0, 80, mount + H + 200); side.hatch("concrete", -80, 0, 80, mount + H + 200);
  side.rect("INVERTER", 0, mount, D, H, "#fff"); if (front) side.rect("BELUM_ADA", D, 0, front, mount + H);
  side.item(-40, H / 3); side.item(D + front / 2, mount + H / 2);
  side.dimX(0, D, -110, `tebal ${mmText(s.acdbDmm)}`); if (front) side.dimX(D, D + front, -110, mmText(s.acdbFrontMm));
  side.end();
  strip(p, [...(sol.acPanels.length > 1 ? [`${num(sol.acPanels.length)} panel ACDB, dipasang sama.`] : []), "Garis putus-putus adalah ruang kerja. Tidak boleh ada benda lain di dalamnya.", source("Sumber data panel", s.acdbSource)], missing);
  return [sheet("detail-acdb", "CV-003", "Elevasi panel ACDB", p, missing)];
}

/** Inverters side by side on their wall or frame, four to a sheet. */
export function inverterSheet(c: Ctx, from = 0): Draft | null {
  const sol = c.d.solution, s = c.site;
  if (!sol) return null;
  const spec = sol.inverter, W = s.invWmm ?? spec.dimensionsMm?.[0] ?? null, H = s.invHmm ?? spec.dimensionsMm?.[1] ?? null, D = s.invDmm ?? spec.dimensionsMm?.[2] ?? null;
  const w = W ?? 500, h = H ?? 600, dp = D ?? 250, side = s.invSideMm ?? 100, top = s.invTopMm ?? 300, bottom = s.invBottomMm ?? 300, mount = s.invMountMm ?? 800;
  const count = sol.stringGroups.length, shown = Math.min(count - from, 4), pitch = w + 2 * side, frame = roofKitOf(c.layout).inverterMount !== "wall";
  const p = new Pen(), place = frame ? "rangka" : "dinding", total = shown * pitch + 500, high = mount + h + top + 250;
  const front = new Detail(p, { x: 21, y: 11, w: 189, h: 229 }, `Tampak depan inverter di ${place}`, { x: -250, y: -150, w: total, h: high + 150 },
    [`Inverter ${spec.manufacturer} ${spec.model}`, `Ruang bebas: samping ${mmText(s.invSideMm)}, atas ${mmText(s.invTopMm)}, bawah ${mmText(s.invBottomMm)}`, frame ? `Rangka baja: ${s.invWall || "jenis belum ada"}` : `Dinding: ${s.invWall || "jenis belum ada"}`, "Lantai"], { dimsBelow: 2 });
  front.line("TANAH", [-250, 0], [total - 250, 0]); front.hatch("concrete", -250, -110, total, 110);
  if (frame) {
    for (let i = 0; i <= shown; i++) front.rect("RANGKA", i * pitch - 25, 0, 50, mount + h + 40, "#fff");
    for (const y of [mount + 60, mount + h - 100]) front.rect("RANGKA", 0, y, shown * pitch, 40);
  }
  for (let i = 0; i < shown; i++) {
    const x = i * pitch + side;
    front.rect("BELUM_ADA", x - side, mount - bottom, w + 2 * side, h + bottom + top);
    front.rect("INVERTER", x, mount, w, h, "#fff"); front.rect("KOP_TIPIS", x + w * 0.2, mount + h * 0.62, w * 0.6, h * 0.2);
    for (const u of [0.2, 0.4, 0.6, 0.8]) front.circle("RANGKA", x + w * u, mount + 30, 18);
    front.note(x + w / 2, mount + h * 0.45, `INV-${from + i + 1}`, "m");
  }
  front.item(side + w * 0.85, mount + h * 0.9); front.item(pitch * shown - side / 2, mount + h + top * 0.6); front.item(pitch * shown, mount + h / 2); front.item(total - 300, 0);
  front.dimX(side, side + w, -110, `lebar ${mmText(W)}`); front.dimX(0, side, -110, `${mmText(s.invSideMm)}`, 1);
  front.dimY(0, mount, -40, mmText(s.invMountMm)); front.dimY(mount, mount + h, -40, `tinggi ${mmText(H)}`); front.dimY(mount + h, mount + h + top, -40, `atas ${mmText(s.invTopMm)}`); front.dimY(mount - bottom, mount, -40, `bawah ${mmText(s.invBottomMm)}`, 1);
  front.end();
  const view = new Detail(p, { x: 210, y: 11, w: 90, h: 229 }, "Tampak samping", { x: -120, y: -150, w: dp + 260, h: high + 150 }, [`Pasang tegak. Miring ke belakang paling banyak ${mmText(s.invTiltDeg, "°")}`, frame ? "Tiang rangka" : "Dinding"], { dimsBelow: 1, scale: front.scale });
  view.line("TANAH", [-120, 0], [dp + 140, 0]); view.hatch("concrete", -120, -110, dp + 260, 110);
  view.rect("SEGMEN", -80, 0, 80, mount + h + top); view.hatch(frame ? "metal" : "concrete", -80, 0, 80, mount + h + top);
  view.rect("INVERTER", 0, mount, dp, h, "#fff");
  view.item(dp * 0.6, mount + h * 0.6); view.item(-40, mount / 2);
  view.dimX(0, dp, -110, `tebal ${mmText(D)}`);
  view.end();
  const missing: Gap[] = [
    ...needs(s, "Ukuran inverter, dari datasheet", [...(W === null ? ["invWmm" as const] : []), ...(H === null ? ["invHmm" as const] : []), ...(D === null ? ["invDmm" as const] : [])]),
    ...needs(s, "Ruang bebas, tinggi pasang dan batas miring inverter, dari manualnya", ["invSideMm", "invTopMm", "invBottomMm", "invMountMm", "invTiltDeg"], "invSource"),
    ...needs(s, "Jenis dinding atau rangka tempat inverter", ["invWall"]),
  ];
  const tight = from ? [] : spacingProblems(c.d, c.plan.inverters);
  strip(p, [
    ...(tight.length ? [`PERHATIAN: ${spacingText(tight)}.`] : []),
    ...(count > shown ? [`Lembar ini ${shown > 1 ? `INV-${from + 1} sampai INV-${from + shown}` : `INV-${from + 1}`} dari ${count} inverter.`] : []),
    ...(sol.secondaryInverterCount || sol.others?.length ? ["Ukuran badan digambar mengikuti inverter utama."] : []),
    "Garis putus-putus adalah ruang bebas. Tidak boleh ada benda lain di dalamnya.", ...(s.invWmm || !spec.dimensionsMm ? [] : ["Ukuran badan inverter dari katalog."]), source("Sumber data inverter", s.invSource),
  ], missing);
  const n = from / 4 + 1;
  return sheet(`detail-inverter${n > 1 ? `-${n}` : ""}`, `CV-001${n > 1 ? `-${n}` : ""}`, "Elevasi pemasangan inverter", p, missing);
}

/** Tray support, walkway, lifeline anchor and equipment pad: only those the project has. */
export function supportSheets(c: Ctx): Draft[] {
  const s = c.site, lines = roofLinesOf(c.layout), walkways = c.plan.keepouts.filter((k) => k.path);
  const cells: Array<{ draw: (p: Pen, box: Box) => void; missing: Gap[]; notes: string[] }> = [];
  if (lines.some((l) => l.kind === "tray")) {
    const w = s.trayWmm ?? roofKitOf(c.layout).trayMm ?? 200, h = s.trayHmm ?? 50, span = s.traySpanM ? s.traySpanM * 1000 : 1500;
    cells.push({
      missing: [...needs(s, "Ukuran tray, dari survey", ["trayWmm", "trayHmm"]), ...needs(s, "Jarak penyangga, panjang batang dan sambungan muai tray, dari katalognya", ["traySpanM", "trayLenM", "trayRunM"], "traySource")],
      notes: [source("Sumber data tray", s.traySource), `Sambungan muai tiap paling jauh ${s.trayRunM ? `${num(s.trayRunM, 1)} m` : "belum ada"}.`, ...(s.traySpliceExtra ? [`Penyangga tambahan di tiap sambungan batang: ${num(s.traySpliceExtra)}.`] : [])],
      draw: (p, box) => {
        const d = new Detail(p, box, "Penyangga tray, potongan", { x: -w * 0.3, y: -110, w: w * 1.6, h: 110 + h + 40 }, ["Tray kabel dan tutup", "Kabel", "Profil penumpu", "Kaki penyangga", "Alas karet di atap"], { dimsBelow: 1 });
        d.line("SEGMEN", [-w * 0.3, -90], [w * 1.3, -90]);
        for (const x of [w * 0.1, w * 0.9]) { d.rect("RANGKA", x - 10, -80, 20, 70, "#fff"); d.rect("FONDASI", x - 30, -90, 60, 10, "#eee"); }
        d.rect("RANGKA", 0, -10, w, 10, "#fff"); d.hatch("metal", 0, -10, w, 10);
        d.line("SEGMEN", [0, h], [0, 0], [w, 0], [w, h]); d.line("RANGKA", [-4, h + 4], [w + 4, h + 4]);
        for (let i = 0; i < Math.min(8, Math.floor(w / 30)); i++) d.circle("KABEL_DC", 20 + i * 28, 10, 8);
        d.item(w, h); d.item(20, 10); d.item(w * 0.5, -5); d.item(w * 0.9 + 10, -45); d.item(w * 0.1 - 25, -85);
        d.dimX(0, w, -90, `lebar ${mmText(s.trayWmm ?? roofKitOf(c.layout).trayMm)}`); d.dimY(0, h, 0, mmText(s.trayHmm));
        d.end();
      },
    }, {
      missing: [], notes: [],
      draw: (p, box) => {
        const d = new Detail(p, box, "Jarak penyangga tray, tampak samping", { x: -200, y: -250, w: span * 2 + 400, h: 500 }, ["Tray", "Penyangga", "Sambungan batang, dekat penyangga"], { dimsBelow: 1 });
        d.line("SEGMEN", [-200, -150], [span * 2 + 200, -150]);
        d.rect("RANGKA", -200, 0, span * 2 + 400, h, "#fff");
        for (const x of [0, span, span * 2]) d.rect("RANGKA", x - 30, -150, 60, 150, "#fff");
        d.line("RANGKA", [span * 1.2, -10], [span * 1.2, h + 30]);
        d.item(span * 0.5, h / 2); d.item(span + 30, -80); d.item(span * 1.2, h);
        d.dimX(0, span, -150, `≤ ${s.traySpanM ? Math.round(span) : "belum ada"}`); d.dimX(span, span * 2, -150, `≤ ${s.traySpanM ? Math.round(span) : "belum ada"}`);
        d.end();
      },
    });
  }
  if (walkways.length) {
    const wide = Math.min(walkways[0].w, walkways[0].h), t = s.walkThkMm ?? 30, gap = s.walkSupportMm ?? 1000;
    cells.push({
      missing: needs(s, "Bahan, tebal dan jarak tumpuan jalur jalan, dari pabrik grating", ["walkMaterial", "walkThkMm", "walkSupportMm"], "walkSource"), notes: [source("Sumber data jalur jalan", s.walkSource)],
      draw: (p, box) => {
        const d = new Detail(p, box, "Jalur jalan, potongan memanjang", { x: -150, y: -200, w: gap * 2 + 300, h: 320 }, [`${s.walkMaterial ?? "Bahan grating belum dipilih"}, tebal ${mmText(s.walkThkMm)}`, "Profil penumpu di atas atap", "Alas pelindung atap"], { dimsBelow: 2 });
        d.line("SEGMEN", [-150, -90], [gap * 2 + 150, -90]);
        d.rect("RANGKA", -100, 0, gap * 2 + 200, t, "#fff");
        for (let x = -90; x < gap * 2 + 90; x += 35) d.line("KOP_TIPIS", [x, 0], [x, t]);
        for (const x of [0, gap, gap * 2]) { d.rect("RANGKA", x - 25, -80, 50, 80, "#fff"); d.hatch("metal", x - 25, -80, 50, 8); d.rect("FONDASI", x - 40, -90, 80, 10, "#eee"); }
        d.item(gap * 0.5, t); d.item(gap + 25, -40); d.item(gap * 2 - 30, -85);
        d.dimX(0, gap, -90, `tumpuan ${mmText(s.walkSupportMm)}`); d.dimX(0, gap * 2, -90, `lebar jalur di denah ${Math.round(wide)}`, 1); d.dimY(0, t, -100, mmText(s.walkThkMm));
        d.end();
      },
    });
  }
  if (lines.some((l) => l.kind === "safety")) cells.push({
    missing: needs(s, "Kekuatan, cara pasang dan ruang jatuh angkur, dari ahli K3 dan struktur", ["anchorRatingKn", "anchorFix", "fallClearM"], "anchorSource"),
    notes: [source("Sumber data angkur", s.anchorSource), "Angkur dan tali pengaman dipakai hanya setelah diperiksa ahli K3."],
    draw: (p, box) => {
      const d = new Detail(p, box, "Angkur tali pengaman", { x: -150, y: -110, w: 400, h: 260 }, [`Angkur, kekuatan ${mmText(s.anchorRatingKn, " kN")}`, "Tali pengaman", `Cara pasang: ${s.anchorFix || "belum ada"}`, "Struktur atap penerima", `Ruang jatuh bebas di bawah tepi atap: ${mmText(s.fallClearM, " m")}`], { dimsBelow: 1 });
      d.rect("SEGMEN", -100, -80, 250, 70); d.hatch("concrete", -100, -80, 250, 70);
      d.rect("RANGKA", -50, -10, 100, 14, "#fff"); d.hatch("metal", -50, -10, 100, 14);
      d.rect("RANGKA", -14, 4, 28, 70, "#fff"); d.circle("RANGKA", 0, 96, 24); d.circle("RANGKA", 0, 96, 13);
      for (const x of [-32, 32]) d.line("RANGKA", [x, 14], [x, -70]);
      d.line("TALI_PENGAMAN", [-150, 96], [230, 96]);
      d.item(14, 50); d.item(150, 96); d.item(32, -40); d.item(120, -60); d.item(150, -20);
      d.dimY(0, 96, -50, "skematik");
      d.end();
    },
  });
  if (s.padLmm || s.padWmm || s.padHmm) {
    const L = s.padLmm ?? 1500, W = s.padWmm ?? 800, T = s.padHmm ?? 150;
    cells.push({
      missing: needs(s, "Ukuran dan angkur dudukan beton, dari ahli sipil", ["padLmm", "padWmm", "padHmm", "padAnchor"], "padSource"),
      notes: [source("Sumber ukuran dudukan beton", s.padSource), ...(s.padLmm && s.padWmm && s.padHmm ? [`Volume beton satu dudukan ${num((L * W * T) / 1e9, 2)} m³.`] : [])],
      draw: (p, box) => {
        const rise = W + 250;
        const d = new Detail(p, box, "Dudukan beton: denah dan potongan", { x: -100, y: -T - 150, w: L + 200, h: T + 150 + rise + 60 }, ["Beton", `Angkur alat: ${s.padAnchor || "belum ada"}`, "Lubang masuk kabel", "Tanah atau lantai dipadatkan"], { dimsBelow: 1 });
        d.rect("SEGMEN", 0, 180, L, W); for (const [u, v] of [[0.12, 0.2], [0.88, 0.2], [0.12, 0.8], [0.88, 0.8]]) d.circle("RANGKA", L * u, 180 + W * v, 25);
        d.rect("KABEL_AC", L * 0.4, 180 + W * 0.35, L * 0.2, W * 0.3);
        d.rect("SEGMEN", 0, -T, L, T); d.hatch("concrete", 0, -T, L, T);
        d.line("TANAH", [-100, -T], [L + 100, -T]);
        for (const u of [0.12, 0.88]) d.line("RANGKA", [L * u, 40], [L * u, -T * 0.6]);
        d.item(L * 0.3, -T / 2); d.item(L * 0.88, 180 + W * 0.8); d.item(L * 0.6, 180 + W * 0.5); d.item(L * 0.7, -T);
        d.dimX(0, L, -T, mmText(s.padLmm)); d.dimY(180, 180 + W, 0, mmText(s.padWmm)); d.dimY(-T, 0, 0, mmText(s.padHmm));
        d.end();
      },
    });
  }
  const out: Draft[] = [];
  for (let i = 0; i < cells.length; i += 4) {
    const p = new Pen(), part = cells.slice(i, i + 4), missing = part.flatMap((x) => x.missing), page = i / 4 + 1;
    part.forEach((x, k) => x.draw(p, CELLS[k]));
    strip(p, part.flatMap((x) => x.notes), missing);
    out.push(sheet(`detail-support${page > 1 ? `-${page}` : ""}`, `CV-002${page > 1 ? `-${page}` : ""}`, "Detail penyangga dan sipil", p, missing));
  }
  return out;
}

