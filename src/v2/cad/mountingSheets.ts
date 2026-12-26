// The mounting drawings beyond the rail plan: setting out, wind zones, roof and frame sections, then the details.
import { buildingOf, parapetMm } from "../roof/building";
import { extraSheets } from "../roof/sheets";
import { elevationSheet } from "../roof/elevation";
import { banner } from "../roof/banner";
import { roofTables, tableWarnings, type RoofTable } from "../roof/tables";
import type { SavedLayout } from "../../engine/layoutStore";
import { leanOf, roofSlope } from "../../pv/roofPlanes";
import { levelled, spin, around } from "../../pv/turned";
import type { StudioDesign } from "../design";
import { type Plan } from "../drawings";
import { num } from "../format";
import { groundParts, runsOf, takeoffOf } from "../ground";
import { frameOf, mountingInputs, pointOn, railLayout, toReal, zoneOf, type MountingInputs, type RoofFrame, type Zone, purlinLines, upright } from "../mounting";
import { needs } from "../mountingSite";
import { zoneInputs } from "../roofZones.data";
import type { Gap } from "../siteData";
import { surveyOf } from "../survey";
import { APPROVAL, attachSheet, inverterSheets, sheet, source, strip, supportSheets, type Draft } from "./details";
import { Detail, dimText, mmText, runsText } from "./detailKit";
import { STRIP_X, TITLE, saidScale, scaleBar, sheetScale, table } from "./frame";
import { Pen, textW, type Pt, type View } from "./pen";

/** More roofs than this and the rest is left to the DXF of the rail plan; the last sheet says so. */
const MAX_BLOCK_SHEETS = 12;

function blockPanels(d: StudioDesign, plan: Plan, block: number) {
  let from = 0;
  for (let i = 0; i < block; i++) from += plan.blocks[i].modules;
  return d.roofPanels.slice(from, from + plan.blocks[block].modules);
}

/** A rail's name stands this far above its line, clear of the supports on it, and needs this much to the next rail. */
const RAIL_NAME_LIFT = 1.1, RAIL_NAME_PITCH = 3.2;

/** Where to put a screw on the roof: every rail from the roof edge, every support from the start of its rail. */
function settingOut(d: StudioDesign, inputs: MountingInputs, plan: Plan, block: number): Draft[] {
  const panels = blockPanels(d, plan, block), { rails } = railLayout(runsOf(d.ground, panels), inputs);
  if (!rails.length) return [];
  const b = plan.blocks[block], frame: RoofFrame | undefined = rails[0].roof, turn = upright(frame?.up ?? { x: 0, y: -1 });
  const mods = panels.map((q) => { const l = levelled(q), u = turn({ x: l.x, y: l.y }), v = turn({ x: l.x + l.w, y: l.y + l.h }); return { x: Math.min(u.x, v.x), y: Math.min(u.y, v.y), w: Math.abs(v.x - u.x), h: Math.abs(v.y - u.y) }; });
  const roof = frame?.plan.length ? frame.plan.map((q) => turn(toReal(frame, q))) : null;
  const lines = rails.map((r) => { const a = turn(pointOn(r, r.s0)), z = turn(pointOn(r, r.s1)), flat = Math.abs(z.x - a.x) > Math.abs(z.y - a.y); const forward = flat ? z.x > a.x : z.y < a.y; return { r, a: forward ? a : z, z: forward ? z : a, flat, forward }; });
  const flat = lines[0].flat, edges = roof ?? mods.flatMap((m) => [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y + m.h }]);
  const x0 = Math.min(...edges.map((q) => q.x)), y1 = Math.max(...edges.map((q) => q.y));
  const all = around([...mods, ...edges.map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))]);
  const area = { x: 44, y: 14, w: STRIP_X - 54, h: TITLE.y - 97 }, scale = sheetScale(all, area);
  const view: View = { scale, px: area.x + (area.w - all.w / scale) / 2, py: area.y + (area.h - all.h / scale) / 2, mx: all.x, my: all.y }, p = new Pen(view);
  if (roof) p.mLine("SEGMEN", roof, true);
  for (const m of mods) p.mBox("PV_MODUL", m);
  const purlins = frame && !d.ground ? purlinLines(frame) : [];
  for (const l of purlins) p.mLine("FONDASI", l.map((q) => turn(toReal(frame!, spin(q, -frame!.rot)))));
  /** Distance across the rails: up from the eave, or right from the left edge. */
  const across = (l: (typeof lines)[number]) => (flat ? y1 - l.a.y : l.a.x - x0);
  /** Distance along a rail, same references. */
  const along = (l: (typeof lines)[number], v: number) => { const q = turn(pointOn(l.r, v)); return flat ? q.x - x0 : y1 - q.y; };
  const ordered = [...lines].sort((a, c) => across(a) - across(c) || along(a, a.r.s0) - along(c, c.r.s0));
  const named: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  ordered.forEach((l, n) => {
    p.mLine("REL", [l.a, l.z]);
    for (const v of l.r.splices) { const q = p.at(turn(pointOn(l.r, v))); p.line("REL", [q.x - (flat ? 0 : 1), q.y - (flat ? 1 : 0)], [q.x + (flat ? 0 : 1), q.y + (flat ? 1 : 0)]); }
    for (const v of l.r.supports ?? []) { const q = p.at(turn(pointOn(l.r, v))); p.circle("DUDUKAN", q.x, q.y, 0.6, "#fff"); }
    // A name on every rail while they stand far enough apart to be read.
    const prev = n ? Math.abs(across(l) - across(ordered[n - 1])) / scale : 9;
    if (prev > RAIL_NAME_PITCH || prev < 0.01) {
      const q = p.at(flat ? (l.a.x < l.z.x ? l.z : l.a) : { x: l.a.x, y: Math.min(l.a.y, l.z.y) }), name = l.r.name!;
      // Above the rail, or under it where an earlier name is in the way; a rail left without one is still in the list.
      for (const dy of flat ? [-RAIL_NAME_LIFT, RAIL_NAME_LIFT + 1.8] : [-1.2]) {
        const x = q.x + (flat ? 0.6 : 0), y = q.y + dy, w = textW(name, 1.8) + 1, box = { x0: flat ? x - w : x - w / 2, x1: flat ? x : x + w / 2, y0: y - 1.8, y1: y };
        if (named.some((o) => box.x0 < o.x1 && o.x0 < box.x1 && box.y0 < o.y1 && o.y0 < box.y1)) continue;
        named.push(box); p.text(x, y, name, { h: 1.8, a: flat ? "e" : "m", clear: true }); break;
      }
    }
  });
  // Chain across the rails: the first few from the edge, then the whole distance to the last one.
  const at = [0, ...new Set(ordered.map((l) => Math.round(across(l))))], some = at.length > 9 ? at.slice(0, 7) : at, rest = new Set(some.slice(2).map((v, i) => v - some[i + 1]));
  const P = (v: number) => (flat ? p.Y(y1 - v) : p.X(x0 + v)), left = p.X(all.x), bottom = p.Y(all.y + all.h);
  // Rails too close for a number each: the ticks stay and one text after them names the spacing they share.
  const close = some.length > 2 && (Math.min(...some.slice(1).map((v, i) => v - some[i])) / scale) < 8;
  for (let i = 1; i < some.length; i++) dimText(p, flat ? "y" : "x", P(some[i - 1]), P(some[i]), flat ? left - 6 : bottom + 6, flat ? left : bottom, !close || i === 1 ? String(some[i] - some[i - 1]) : i === some.length - 1 ? `R1 sampai R${i}: ${[...rest].sort((a, b) => a - b).join(" dan ")}` : "");
  dimText(p, flat ? "y" : "x", P(0), P(at[at.length - 1]), flat ? left - 13 : bottom + 13, flat ? left : bottom, `R${ordered.length} = ${at[at.length - 1]}`);
  // Along the longest rail: from the edge to its start, the overhang, the spacings, and the other end.
  const long = ordered.reduce((a, l) => (l.r.s1 - l.r.s0 > a.r.s1 - a.r.s0 ? l : a), ordered[0]);
  const stops = [long.r.s0, ...(long.r.supports ?? []), long.r.s1].map((v) => along(long, v)).sort((a, c) => a - c), Q = (v: number) => (flat ? p.X(x0 + v) : p.Y(y1 - v));
  const groups: Array<{ a: number; b: number; n: number; g: number }> = [{ a: 0, b: stops[0], n: 1, g: stops[0] }];
  for (let i = 1; i < stops.length; i++) { const g = stops[i] - stops[i - 1], last = groups[groups.length - 1]; if (i > 1 && Math.abs(last.g - g) <= 1) { last.n++; last.b = stops[i]; } else groups.push({ a: stops[i - 1], b: stops[i], n: 1, g }); }
  let row = 0;
  for (const g of groups) if (g.b - g.a > 0.5) {
    const t = g.n > 1 ? `${g.n} × ${Math.round(g.g)}` : String(Math.round(g.g)), tight = textW(t, 1.8) > Math.abs(Q(g.b) - Q(g.a)) - 1;
    // Neighbouring narrow ones take turns on two more rows.
    row = tight ? (row === 1 ? 2 : 1) : 0;
    dimText(p, flat ? "x" : "y", Q(g.a), Q(g.b), flat ? bottom + 6 + row * 5 : left - 6 - row * 5, flat ? bottom : left, t);
  }
  // Rails alike in start, length, supports and joints share one pattern, P1 onwards. Every pattern is printed, and every rail names its own.
  const pola = new Map<string, string>(), kinds = new Map<string, { n: string[]; start: number; len: number; sup: string; cut: string }>();
  ordered.forEach((l, n) => {
    const from = (v: number) => Math.abs(along(l, v) - Math.min(along(l, l.r.s0), along(l, l.r.s1))), sorted = (v: number[]) => v.map(from).sort((a, c) => a - c);
    const start = Math.round(Math.min(along(l, l.r.s0), along(l, l.r.s1))), len = Math.round(l.r.s1 - l.r.s0);
    const sup = l.r.supports ? runsText([0, ...sorted(l.r.supports)]) : "belum ada", cut = sorted(l.r.splices).map((v) => Math.round(v)).join(", ") || "tanpa";
    const key = `${start}|${len}|${sup}|${cut}`, row = kinds.get(key) ?? { n: [], start, len, sup, cut };
    row.n.push(`R${n + 1}`); kinds.set(key, row);
    pola.set(l.r.name!, `P${[...kinds.keys()].indexOf(key) + 1}`);
  });
  const rows = [...kinds.values()].map((r, i) => [`P${i + 1}`, r.n.length > 5 ? `${r.n.slice(0, 4).join(" ")} dan ${r.n.length - 4} lagi` : r.n.join(" "), num(r.start), num(r.len), r.sup, r.cut]), shown = rows.slice(0, FIRST_PATTERNS);
  const patterns = (at: Pen, y: number, list: string[][], title: string) => table(at, 24, y, STRIP_X - 28, { title, widths: [0.05, 0.16, 0.1, 0.08, 0.39, 0.22], head: ["Pola", "Rel", flat ? "Awal dari kiri" : "Awal dari bawah", "Panjang", "Jarak dudukan, berurutan dari awal rel", "Sambungan, dari awal rel"], rows: list });
  patterns(p, TITLE.y - 61, shown, "Rel dan dudukannya");
  const names = ordered.map((l) => [l.r.name!, pola.get(l.r.name!)!, num(Math.round(across(l))), num(Math.round(Math.min(along(l, l.r.s0), along(l, l.r.s1)))), num(Math.round(l.r.s1 - l.r.s0))]);
  const lists = railTables(b.name, names, flat, !!roof);
  const more = Array.from({ length: Math.ceil((rows.length - shown.length) / MORE_PATTERNS) }, (_, i) => {
    const q = new Pen(), no = `PV-003-${b.name}-${lists.length + 2 + i}`, from = shown.length + i * MORE_PATTERNS;
    patterns(q, 14, rows.slice(from, from + MORE_PATTERNS), `Pola dudukan blok ${b.name}, lanjutan`);
    return sheet(`setout-${b.name}-pola-${i + 1}`, no, `Pola dudukan blok ${b.name}`, q, [], "Tabel");
  });
  const missing: Gap[] = [
    ...(d.ground || inputs.supportSpacingM ? [] : [{ text: "Jarak dudukan atap, dari ahli struktur", to: "mounting" as const }]),
    ...needs(d.site, "Panjang rel lewat dari modul dan kantilever terpanjang, dari manual rel", ["endOverhangMm", "cantileverPct"], "railSource"),
    ...(d.ground || roof ? [] : [{ text: "Garis tepi atap, supaya ukuran bisa dari tepi", to: "layout" as const }]),
    ...(d.ground || !roof ? [] : needs(d.site, "Letak gording, dari survey", ["purlinDir", "purlinPitchMm", "purlinFirstMm"])),
  ];
  strip(p, [
    `Ukur jarak rel dari ${flat ? (roof ? "tepi bawah atap (lisplang)" : "sisi bawah array") : roof ? "tepi kiri atap, dilihat dari bawah" : "sisi kiri array"}. Tandai dulu di atap, baru pasang.`,
    ...(more.length ? [`Pola ${rows[shown.length][0]}${rows.length > shown.length + 1 ? ` sampai ${rows.at(-1)![0]}` : ""} ada di lembar ${more.map((x) => x.no).join(", ")}.`] : []),
    ...(purlins.length ? ["Garis putus-putus adalah gording atap."] : []),
    ...takeoffOf(d.ground, panels, inputs).issues.map((x) => x.text),
    `Jarak tiap rel ada di tabel lembar PV-003-${b.name}-2.`,
    source("Sumber data rel", d.site.railSource), APPROVAL,
  ], missing);
  p.text(STRIP_X - 10, TITLE.y - 66, `Skala 1:${saidScale(scale)}`, { h: 2, a: "e" });
  return [sheet(`setout-${b.name}`, `PV-003-${b.name}`, `Patokan rel dan dudukan blok ${b.name}`, p, missing, "Gambar tata letak"), ...lists, ...more];
}

/** Support patterns that fit under the plan, and on a sheet of their own. */
const FIRST_PATTERNS = 11, MORE_PATTERNS = 48;
/** Every rail with its pattern and distances, four lists beside each other. */
function railTables(block: string, rows: string[][], flat: boolean, roof: boolean): Draft[] {
  const per = 48, lists = 4, out: Draft[] = [], head = ["Rel", "Pola", flat ? (roof ? "Dari tepi bawah" : "Dari sisi bawah") : roof ? "Dari tepi kiri" : "Dari sisi kiri", "Awal rel", "Panjang"];
  for (let from = 0, page = 2; from < rows.length; from += per * lists, page++) {
    const p = new Pen();
    for (let k = 0; k < lists && from + k * per < rows.length; k++) table(p, 24 + k * 96, 14, 92, { title: k ? "" : `Jarak rel blok ${block}, mm`, widths: [0.14, 0.12, 0.32, 0.22, 0.2], head, rows: rows.slice(from + k * per, from + (k + 1) * per) });
    out.push(sheet(`setout-${block}-${page}`, `PV-003-${block}-${page}`, `Jarak rel blok ${block}`, p, [], "Tabel"));
  }
  return out;
}

/** Edge and corner strips hatched on the roofs, with what each zone holds. */
function zoneSheet(d: StudioDesign, layout: SavedLayout | null, inputs: MountingInputs, plan: Plan): Draft | null {
  const frames = [...new Set(inputs.roofs?.values() ?? [])].filter((f) => f.zones && f.plan.length);
  const t = frames.length ? takeoffOf(false, d.roofPanels, inputs) : null;
  if (!t?.zones) return null;
  const area = { x: 28, y: 16, w: STRIP_X - 42, h: TITLE.y - 73 }, view0 = around([plan.box, ...frames.flatMap((f) => f.plan.map((q) => ({ ...spin(q, f.rot), w: 0, h: 0 })))]), scale = sheetScale(view0, area);
  const view: View = { scale, px: area.x + (area.w - view0.w / scale) / 2, py: area.y + (area.h - view0.h / scale) / 2, mx: view0.x, my: view0.y }, p = new Pen(view);
  for (const m of plan.modules) p.mBox("PV_MODUL", m);
  for (const f of frames) {
    const poly = f.plan.map((q) => spin(q, f.rot)), box = around(poly.map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))), edge = f.zones!.edgeMm;
    // Strokes every 2,2 mm of paper, kept only where the point is in that zone; corners are crossed.
    const gap = 2.2 * scale, step = 0.5 * scale;
    for (const [zone, dir] of [["edge", 1], ["corner", 1], ["corner", -1]] as const) {
      const lo = dir > 0 ? box.x - box.h : box.x, hi = dir > 0 ? box.x + box.w : box.x + box.w + box.h;
      for (let c = Math.ceil(lo / gap) * gap; c <= hi; c += gap) {
        let from: Pt | null = null, last: Pt | null = null;
        for (let v = 0; v <= box.h + step; v += step) {
          const q = { x: c + dir * Math.min(v, box.h), y: box.y + Math.min(v, box.h) }, on = v <= box.h && holds(poly, q) && zoneOf(q, poly, edge) === zone;
          if (on) { from ??= q; last = q; } else if (from) { if (last !== from) p.mLine(zone === "corner" ? "PENGHALANG" : "KOP_TIPIS", [from, last!]); from = null; }
        }
      }
    }
    p.mLine("SEGMEN", poly, true);
  }
  for (const s of plan.supports) p.circle("DUDUKAN", p.X(s.x), p.Y(s.y), 0.45, "#fff");
  const z = frames[0].zones!, sp = (k: Zone) => z.spacingM[k] ?? inputs.supportSpacingM;
  const drawn = (k: Zone) => { const s = t.spans[k]; return s.drawn ? `${num(s.drawn / 1000, 2)} m${sp(k) && s.drawn > sp(k)! * 1000 + 1 ? ", TIDAK TERPENUHI" : ""}` : "belum ada"; };
  table(p, 24, TITLE.y - 45, 232, { title: "Isi tiap zona", widths: [0.13, 0.11, 0.13, 0.11, 0.2, 0.32], head: ["Zona", "Modul", "Dudukan", "Clamp", "Jarak diminta", "Jarak terpanjang tergambar"], rows: ([["interior", "Tengah"], ["edge", "Tepi"], ["corner", "Sudut"]] as const).map(([k, l]) => [l, num(t.zones![k].modules), inputs.supportSpacingM ? num(t.zones![k].supports) : "belum ada", num(t.zones![k].clamps), sp(k) ? `${num(sp(k)!, 2)} m` : "belum ada", drawn(k)]) });
  // Samples hatched like the plan, so edge and corner can be told apart.
  p.text(STRIP_X, 156, "KETERANGAN", { h: 2.2, b: true });
  ([["KOP_TIPIS", `Zona tepi, lebar ${num(z.edgeMm / 1000, 2)} m`, [1]], ["PENGHALANG", "Zona sudut, dua tepi bertemu", [1, -1]]] as const).forEach(([layer, label, dirs], i) => {
    const y = 161 + i * 7;
    p.box("KOP_TIPIS", STRIP_X, y, 12, 4.4);
    for (const dir of dirs) for (let x = STRIP_X; x + 4.4 <= STRIP_X + 12.01; x += 2.2) p.line(layer, [x, dir > 0 ? y : y + 4.4], [x + 4.4, dir > 0 ? y + 4.4 : y]);
    p.text(STRIP_X + 15, y + 3, label);
  });
  p.line("SEGMEN", [STRIP_X, 177], [STRIP_X + 12, 177]); p.text(STRIP_X + 15, 177.8, "Tepi atap");
  p.circle("DUDUKAN", STRIP_X + 6, 183, 0.8, "#fff"); p.text(STRIP_X + 15, 183.8, "Dudukan");
  scaleBar(p, 26, TITLE.y - 50, scale);
  const missing: Gap[] = [...(inputs.supportSpacingM ? [] : [{ text: "Jarak dudukan atap, dari ahli struktur", to: "mounting" as const }]), ...(z.spacingM.edge && z.spacingM.corner ? [] : [{ text: "Jarak dudukan zona tepi dan sudut, dari ahli struktur", to: "mounting" as const }])];
  strip(p, [...t.issues.filter((x) => x.code === "spacing").map((x) => x.text), source("Sumber jarak dudukan per zona", zoneInputs(layout).spacingSource), "Lebar zona dan jarak dudukan adalah isian pengguna. Zona dihitung dari denah: dalam satu lebar dari satu tepi adalah tepi, dari dua tepi adalah sudut.", "Tekanan angin tiap zona ada di Struktur dan mounting, dari koefisien ahli struktur.", APPROVAL], missing);
  return sheet("wind-zones", "ST-002", "Zona angin atap dan dudukan", p, missing, "Gambar tata letak");
}
function holds(poly: Pt[], p: Pt): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
}

/** A cut down the slope of every roof area. Areas that come out identical share one sheet, named after all of them. */
function roofSections(d: StudioDesign, layout: SavedLayout | null, inputs: MountingInputs, plan: Plan): Draft[] {
  if (d.ground) return [];
  const made = new Map<string, { names: string[]; draw: (names: string) => Draft }>();
  plan.blocks.forEach((b, k) => {
    const cut = cutOf(d, layout, inputs, plan, k);
    if (!cut) return;
    const same = made.get(cut.key);
    if (same) same.names.push(b.name); else made.set(cut.key, { names: [b.name], draw: cut.draw });
  });
  return [...made.values()].map((x, i) => {
    const out = x.draw(x.names.join(", "));
    return made.size > 1 ? { ...out, id: i ? `roof-section-${x.names[0]}` : "roof-section", no: `PV-006-${String.fromCharCode(65 + i)}` } : out;
  });
}

/** The section of one area: what it looks like, as a key, and how to draw it. */
function cutOf(d: StudioDesign, layout: SavedLayout | null, inputs: MountingInputs, plan: Plan, k: number): { key: string; draw: (names: string) => Draft } | null {
  const b = plan.blocks[k], panels = blockPanels(d, plan, k);
  const frame = panels[0] && frameOf(inputs, panels[0]);
  if (!frame) return null;
  const seg = ((layout?.segments ?? []) as any[]).find((s) => s.id === frame.segment) ?? {}, slope = roofSlope(layout, seg), tilt = slope ?? 0, lean = leanOf(layout, seg), t = (tilt * Math.PI) / 180;
  const dot = (q: Pt) => q.x * frame.up.x + q.y * frame.up.y;
  const rows: Array<[number, number]> = [];
  for (const q of panels.map((x) => { const l = levelled(x); return [dot({ x: l.x, y: l.y }), dot({ x: l.x + l.w, y: l.y + l.h })].sort((u, v) => u - v) as [number, number]; }).sort((a, c) => a[0] - c[0])) {
    const last = rows[rows.length - 1];
    if (last && q[0] < last[1] - 1) last[1] = Math.max(last[1], q[1]); else rows.push([...q]);
  }
  const edge = frame.plan.length ? frame.plan.map((q) => dot(toReal(frame, q))) : null;
  const eave = edge ? Math.min(...edge) : rows[0][0] - 500, ridge = edge ? Math.max(...edge) : rows[rows.length - 1][1] + 500, L = ridge - eave;
  const survey = surveyOf(layout), bld = buildingOf(layout), eaveHeight = bld.eaveM ?? inputs.heightM, height = eaveHeight ? Math.round(eaveHeight * 1000) : null, hh = height ?? 4000;
  const stand = d.site.standOffMm ?? 100, thick = d.module?.depthMm ?? 35;
  // Parapets entered per edge win over the single height of the site data: the ones across the slope, at each end.
  const own = (layout?.segments as any[] | undefined)?.find((s) => s.id === frame.segment), ends = own?.parapets ? parapetEnds(own, frame.up) : null;
  const par = ends ? Math.max(ends.eave, ends.ridge) : d.site.parapetMm ?? 0, parAt = (s: number) => (ends ? (s === ridge ? ends.ridge : ends.eave) : par);
  const pt = (s: number, off = 0): [number, number] => [(s - eave) * Math.cos(t) - off * Math.sin(t), hh + (s - eave) * Math.sin(t) + off * Math.cos(t)];
  const top = hh + L * Math.sin(t) + Math.max(par, stand + thick + (lean ? (rows[0][1] - rows[0][0]) * Math.sin((lean * Math.PI) / 180) : 0)) + 300, W = L * Math.cos(t);
  const key = JSON.stringify([rows.map(([a, c]) => [Math.round((a - eave) / 10), Math.round((c - eave) / 10)]), Math.round(L / 10), slope, lean, par, ends, !!edge]);
  const draw = (names: string): Draft => {
  const p = new Pen();
  const det = new Detail(p, { x: 21, y: 11, w: 279, h: 229 }, `Potongan atap blok ${names}, searah lereng`, { x: -600, y: -200, w: W + 1200, h: top + 200 },
    ["Muka tanah", "Dinding bangunan", survey.roofType === "Dak beton" ? "Pelat dak beton" : `Atap${survey.covering ? `, ${survey.covering}` : ""}`, `Modul surya, ${num(rows.length)} baris`, ...(par ? [`Parapet ${mmText(par)}`] : [])], { dimsBelow: 3 });
  det.line("TANAH", [-600, 0], [W + 600, 0]);
  for (const s of [0, W]) det.rect("RANGKA", s - (s ? 150 : 0), 0, 150, s ? hh + L * Math.sin(t) - 150 : hh - 150);
  det.poly("SEGMEN", [pt(eave), pt(ridge), pt(ridge, -150), pt(eave, -150)], "#fff");
  if (survey.roofType === "Dak beton") det.hatch("concrete", 0, hh - 150, W, 150);
  if (par) for (const s of [eave, ridge]) { const [x, y] = pt(s); if (parAt(s)) det.rect("RANGKA", x - (s === ridge ? 150 : 0), y, 150, parAt(s), "#fff"); }
  for (const [a, c] of rows) {
    const l = (lean * Math.PI) / 180, len = c - a, base = pt(a, stand), end: [number, number] = lean ? [base[0] + len * Math.cos(l), base[1] + len * Math.sin(l)] : pt(c, stand);
    const n: [number, number] = [-Math.sin(t + l) * thick, Math.cos(t + l) * thick];
    det.poly("PV_MODUL", [base, end, [end[0] + n[0], end[1] + n[1]], [base[0] + n[0], base[1] + n[1]]], "#fff");
    for (const f of [0.25, 0.75]) { const s = a + len * f, foot = pt(s, 0), under: [number, number] = [base[0] + (end[0] - base[0]) * f, base[1] + (end[1] - base[1]) * f]; det.line("RANGKA", foot, under); }
  }
  det.item(-450, 0); det.item(75, hh * 0.45); det.item(...pt(eave + L * 0.85, -75)); det.item(...pt(rows[rows.length - 1][0] + (rows[rows.length - 1][1] - rows[rows.length - 1][0]) / 2, stand + thick));
  if (par) det.item(pt(ridge)[0] - 75, pt(ridge)[1] + par);
  det.dimY(0, hh, -600, `tinggi atap ${mmText(height)}`);
  if (bld.gutterM) { det.line("RANGKA", [-200, bld.gutterM * 1000], [0, bld.gutterM * 1000]); det.note(-150, bld.gutterM * 1000 - 180, `Talang ${mmText(Math.round(bld.gutterM * 1000))}`, "e"); }
  if (tilt > 0.5) det.dimY(0, hh + L * Math.sin(t), -600, `puncak ${mmText(height === null ? null : Math.round(hh + L * Math.sin(t)))}`, 1);
  const x = (s: number) => pt(s)[0];
  det.dimX(0, x(rows[0][0]), 0, num(rows[0][0] - eave)); det.dimX(x(rows[0][0]), x(rows[rows.length - 1][1]), 0, `baris modul ${num(rows[rows.length - 1][1] - rows[0][0])}`); det.dimX(x(rows[rows.length - 1][1]), W, 0, num(ridge - rows[rows.length - 1][1]));
  if (rows.length > 1) det.dimX(x(rows[0][0]), x(rows[1][0]), 0, `antar baris ${num(rows[1][0] - rows[0][0])}`, 1);
  det.dimX(0, W, 0, `${tilt > 0.5 ? "mendatar " : "atap "}${num(W)}`, 2);
  det.note(W / 2, top - 150, tilt > 0.5 ? `Kemiringan atap ${num(tilt, 1)}°, panjang lereng ${num(L)}${lean ? `, modul berdiri ${num(lean, 1)}° di atasnya` : ""}` : slope === null ? "Kemiringan atap belum diisi, digambar datar" : lean ? `Atap datar, modul miring ${num(lean, 1)}°` : "Atap datar", "m");
  det.end();
  const missing: Gap[] = [...(slope === null ? [{ text: `Kemiringan atap ${names}`, to: "structure" as const }] : []), ...(height === null ? [{ text: "Tinggi atap, dari survey", to: "survey" as const }] : []), ...needs(d.site, ends ? "Jarak modul dari atap" : "Jarak modul dari atap dan tinggi parapet", ends ? ["standOffMm"] : ["standOffMm", "parapetMm"], "frameSource")];
  strip(p, [...(bld.ridgeM ? [`Tinggi nok diisi ${mmText(Math.round(bld.ridgeM * 1000))}; dari kemiringan dan panjang lereng blok ini ${mmText(height === null ? null : Math.round(hh + L * Math.sin(t)))}.`] : []), edge ? "Panjang atap diambil dari garis atap di layout." : "Garis atap belum digambar, ujung atap di potongan ini perkiraan 500 mm dari modul.", "Parapet 0 berarti tidak ada parapet. Isi 0 kalau memang tidak ada.", source("Sumber data potongan", d.site.frameSource)], missing);
  return sheet("roof-section", "PV-006", "Potongan atap dengan baris modul", p, missing);
  };
  return { key, draw };
}

/** The parapet across the low and the high end of the slope, from the edges that run across it. */
export function parapetEnds(seg: { polygon: Pt[]; parapets?: Array<number | null> }, up: Pt): { eave: number; ridge: number } {
  const dot = (q: Pt) => q.x * up.x + q.y * up.y, along = seg.polygon.map(dot), mid = (Math.min(...along) + Math.max(...along)) / 2;
  const out = { eave: 0, ridge: 0 };
  seg.polygon.forEach((a, i) => {
    const b = seg.polygon[(i + 1) % seg.polygon.length], run = Math.hypot(b.x - a.x, b.y - a.y);
    if (!run || Math.abs(dot(b) - dot(a)) / run > 0.7) return;
    const end = (dot(a) + dot(b)) / 2 < mid ? "eave" : "ridge";
    out[end] = Math.max(out[end], parapetMm(seg, i));
  });
  return out;
}

/** Flat roof with tilted rows: the frame seen from the side, with its heights, row pitch and free gap. */
function tiltFrame(d: StudioDesign, layout: SavedLayout | null): Draft | null {
  // The longest table is the one that decides the frame.
  const table = roofTables(layout, d).reduce<RoofTable | null>((a, x) => (!a || x.slopeM > a.slopeM ? x : a), null);
  if (!table) return null;
  const { part, rows } = table, t = (part.tilt * Math.PI) / 180, L = table.slopeM * 1000, depth = L * Math.cos(t), rise = L * Math.sin(t), c = d.site.frameClearMm ?? 300, gap = table.gapM === null ? null : table.gapM * 1000, pitch = gap === null ? 0 : depth + gap;
  const W = pitch + depth, p = new Pen();
  const det = new Detail(p, { x: 21, y: 11, w: 279, h: 229 }, "Potongan rangka miring di atap datar", { x: -250, y: -250, w: W + 500, h: c + rise + 550 },
    ["Modul surya", "Rel di bawah modul", "Kaki depan dan belakang, profil dari ahli struktur", "Alas atau pemberat, ukuran dari ahli struktur", "Atap dak"], { dimsBelow: 3 });
  det.rect("SEGMEN", -250, -200, W + 500, 200); det.hatch("concrete", -250, -200, W + 500, 200);
  for (const x0 of pitch ? [0, pitch] : [0]) {
    const on = (s: number, off = 0): [number, number] => [x0 + s * Math.cos(t) - off * Math.sin(t), c + s * Math.sin(t) + off * Math.cos(t)];
    for (let r = 0; r < rows; r++) det.poly("PV_MODUL", [on((r * L) / rows + 5), on(((r + 1) * L) / rows - 5), on(((r + 1) * L) / rows - 5, 35), on((r * L) / rows + 5, 35)], "#fff");
    for (let r = 0; r < rows; r++) for (const f of [0.25, 0.75]) { const s = ((r + f) * L) / rows; det.poly("RANGKA", [on(s - 20, -40), on(s + 20, -40), on(s + 20), on(s - 20)], "#fff"); }
    det.line("RANGKA", on(0.05 * L, -40), on(0.95 * L, -40)); det.line("RANGKA", on(0.05 * L, -90), on(0.95 * L, -90));
    for (const s of [0.15 * L, 0.85 * L]) { const [x, y] = on(s, -90); det.rect("RANGKA", x - 25, 80, 50, Math.max(10, y - 80), "#fff"); det.rect("FONDASI", x - 150, 0, 300, 80, "#eee"); }
    det.line("RANGKA", [on(0.15 * L)[0] + 25, 100], on(0.85 * L, -90));
  }
  det.item(...((): [number, number] => [depth * 0.6, c + rise * 0.6 + 35])()); det.item(depth * 0.25, c + rise * 0.25 - 20); det.item(depth * 0.85, c + rise * 0.3); det.item(depth * 0.15 * 1 + 120, 40); det.item(W + 150, -100);
  det.dimY(0, c, 0, `depan ${mmText(d.site.frameClearMm)}`); det.dimY(0, c + rise, 0, `belakang ${mmText(d.site.frameClearMm === undefined ? null : Math.round(c + rise))}`, 1);
  det.dimX(0, depth, -200, `${num(depth)}`);
  if (gap !== null) { det.dimX(depth, pitch, -200, `celah antar meja ${num(gap)}`); det.dimX(0, pitch, -200, `jarak antar meja ${num(pitch)}`, 1); }
  det.note(depth / 2, c + rise + 220, `Kemiringan ${num(part.tilt, 1)}°, panjang miring ${num(L)}, naik ${num(rise)}`, "m");
  det.end();
  const warnings = tableWarnings(layout, d);
  const missing: Gap[] = [...needs(d.site, "Jarak tepi bawah modul ke dak, dari desain rangka", ["frameClearMm"], "frameSource"), ...(warnings.length ? [{ text: "Baris per meja dan jarak antar baris", to: "layout" as const }] : [])];
  strip(p, [`Diambil dari segmen ${part.name}, meja ${num(rows)} baris. Profil, sambungan dan pemberat dihitung ahli struktur; gambar ini hanya geometri.`, source("Sumber data rangka", d.site.frameSource), APPROVAL], missing, banner(p, 14, warnings));
  return sheet("tilt-frame", "PV-004", "Potongan rangka miring", p, missing, "Potongan");
}

export function mountingSheets(d: StudioDesign, layout: SavedLayout | null, plan: Plan): Draft[] {
  const inputs = mountingInputs(layout), n = Math.min(plan.blocks.length, MAX_BLOCK_SHEETS);
  const setouts = Array.from({ length: n }, (_, i) => settingOut(d, inputs, plan, i)).flat();
  const last = setouts.filter((x) => x.type !== "Tabel").at(-1);
  if (plan.blocks.length > n && last) last.pen.text(24, 175, `Patokan hanya untuk ${n} blok pertama; ${plan.blocks.length - n} blok lain dibaca dari PV-003.`, { h: 2 });
  const thick = d.module?.depthMm ?? null, ctx = { d, layout, plan, site: d.site, thick, frame: thick ?? 35 };
  const out = [...setouts, tiltFrame(d, layout), attachSheet(ctx), ...roofSections(d, layout, inputs, plan), zoneSheet(d, layout, inputs, plan), ...inverterSheets(ctx), ...supportSheets(ctx), ...extraSheets(d, layout, plan), elevationSheet(d, layout)];
  return out.filter((x): x is Draft => !!x);
}
