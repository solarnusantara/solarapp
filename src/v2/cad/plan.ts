// The plan sheets: what is drawn on the roof, with the lines each sheet needs and nothing it does not.
import { KIT_LAYER, hatched, obstacleShape, type Block, type Plan } from "../drawings";
import { num } from "../format";
import { around } from "../../pv/turned";
import { extentOf } from "../draw/emit";
import { emitCad } from "./emitCad";
import { chain, dimension, fitText, Pen, textW, type Ent, type View } from "./pen";
import { textBox } from "./sheetCheck";
import { STRIP_X, heading, saidScale, sheetScale } from "./frame";
import type { StringPlan } from "./strings";

export type PlanKind = "layout" | "string" | "mounting" | "cable" | "earth" | "load";
/** Above this many cables on one plan their labels would cover each other. */
export const MANY_CABLES = 8;
interface Area { x: number; y: number; w: number; h: number }
/** Grey, not a hue: which inverter a module belongs to is also in its string number. */
const TINTS = ["#ffffff", "#dcdcdc", "#efefef", "#cfcfcf", "#e6e6e6", "#c4c4c4"];

/** Which placed things belong on which plan. */
const PINNED: Partial<Record<PlanKind, string[]>> = { layout: ["ladder", "battery"], cable: ["lvmdp", "meter", "trafo", "isolator", "ladder", "battery"], earth: ["electrode", "airTerminal", "downLead"] };
const pinsFor = (plan: Plan, kind: PlanKind) => (plan.only === undefined ? (plan.pins ?? []).filter((q) => PINNED[kind]?.includes(q.kind)) : []);
export function extent(plan: Plan, kind: PlanKind) {
  const free = kind === "layout" && plan.draw ? extentOf(plan.draw) : null, more = [...(kind === "layout" && plan.site ? plan.site : []), ...pinsFor(plan, kind)].map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }));
  return more.length || free ? around([plan.view, ...more, ...(free ? [free] : [])]) : plan.view;
}

export function planView(plan: Plan, kind: PlanKind, area: Area, scale?: number): View {
  const v = extent(plan, kind), s = scale ?? sheetScale(v, area);
  return { scale: s, px: area.x + (area.w - v.w / s) / 2, py: area.y + (area.h - v.h / s) / 2, mx: v.x, my: v.y };
}

export function drawPlan(p: Pen, plan: Plan, kind: PlanKind, o: { north: number; strings?: StringPlan | null; plain?: boolean } = { north: 0 }) {
  const units = kind === "string" || kind === "cable" || kind === "earth";
  if (kind === "layout" && plan.site) p.mLine("BATAS_AREA", plan.site, true);
  for (const m of plan.modules) if (plan.only === undefined || m.block === plan.only) p.mBox("PV_MODUL", m, kind === "string" ? TINTS[m.inverter % TINTS.length] : "#fff");
  for (const m of plan.only === undefined ? plan.off ?? [] : []) hatched(p, m);
  // After the modules: an outline under them would seem to stop where two areas meet.
  for (const b of plan.blocks) if (b.outline.length > 2) p.mLine("SEGMEN", b.outline, true);
  for (const k of plan.keepouts) {
    if (k.path) p.mBox("JALUR_JALAN", k); else obstacleShape(p, "PENGHALANG", k);
    if (!k.path && !k.shape) { p.mLine("PENGHALANG", [{ x: k.x, y: k.y }, { x: k.x + k.w, y: k.y + k.h }]); p.mLine("PENGHALANG", [{ x: k.x + k.w, y: k.y }, { x: k.x, y: k.y + k.h }]); }
  }
  // The tray belongs to the cables, the rest to the layout; a sheet of one block has room for neither.
  if (plan.only === undefined) for (const l of plan.kit) if (kind === "layout" || (kind === "cable" && l.kind === "tray")) { p.mLine(KIT_LAYER[l.kind], l.points); if (l.kind !== "tray") for (const q of l.points) p.circle(KIT_LAYER[l.kind], p.X(q.x), p.Y(q.y), 0.6, "#fff"); }
  if (kind === "mounting") for (const l of plan.purlins) p.mLine("FONDASI", [{ x: l.x1, y: l.y1 }, { x: l.x2, y: l.y2 }]);
  if (kind === "mounting" || kind === "earth") for (const l of plan.rails) p.mLine("REL", [{ x: l.x1, y: l.y1 }, { x: l.x2, y: l.y2 }]);
  if (kind === "mounting") {
    for (const s of plan.splices) { const x = p.X(s.x), y = p.Y(s.y), u = -Math.sin(s.along) * 0.8, v = Math.cos(s.along) * 0.8; p.line("REL", [x - u, y - v], [x + u, y + v]); }
    for (const s of plan.supports) p.circle("DUDUKAN", p.X(s.x), p.Y(s.y), 0.5, "#fff");
    for (const s of plan.posts) p.circle("TIANG", p.X(s.x), p.Y(s.y), 0.7, "#fff");
  }
  if (kind === "earth") for (const b of plan.bonds) p.circle("BONDING", p.X(b.x), p.Y(b.y), 0.7, "#fff");
  if (kind === "string" && o.strings) drawStrings(p, plan, o.strings);
  if (kind === "cable" || kind === "earth") for (const c of plan.cables) p.mLine(kind === "cable" ? "KABEL_AC" : "PE", c.points);
  const route = kind === "cable" ? plan.mainRoute : kind === "earth" ? plan.earthRoute : null;
  if (route && plan.only === undefined) p.mLine(kind === "cable" ? "KABEL_AC" : "PE", route);
  // Battery cabinets at their datasheet size, with the free space the datasheet asks for.
  const bat = plan.battery, at = pinsFor(plan, kind).find((q) => q.kind === "battery");
  if (bat?.size && at) {
    const w = bat.size.w * bat.count, h = bat.size.d, c = bat.clear, x = at.x - w / 2, y = at.y - h / 2;
    p.mBox("INVERTER", { x, y, w, h });
    if (c) p.mLine("BELUM_ADA", [{ x: x - c.side, y: y - c.back }, { x: x + w + c.side, y: y - c.back }, { x: x + w + c.side, y: y + h + c.front }, { x: x - c.side, y: y + h + c.front }], true);
  }
  // One roof with one slope needs one arrow, on its largest block. Blocks too small for an arrow have theirs in the table.
  const same = plan.blocks.every((b) => b.tilt === plan.blocks[0]?.tilt && b.azimuth === plan.blocks[0]?.azimuth), big = plan.blocks.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), plan.blocks[0]);
  const angled = (b: Block) => (kind === "layout" || kind === "mounting" || !!o.plain) && (same && plan.blocks.length > 4 ? b === big && Math.max(b.w, b.h) / p.view.scale > 16 : plan.blocks.length <= 8 || Math.max(b.w, b.h) / p.view.scale > 24);
  const crowded = plan.cables.length > MANY_CABLES;
  if (kind !== "string") for (const b of plan.blocks) blockSign(p, b, o.north, angled(b));
  // Edges of roof and array in one chain, so the free border can be read as well as the size.
  const v = extent(plan, kind), top = p.Y(v.y), left = p.X(v.x), bottom = p.Y(v.y + v.h), right = p.X(v.x + v.w), all = plan.box, straight = plan.blocks.filter((b) => !b.turned && b.outline.length > 2);
  if (kind === "layout" && !o.plain && straight.length === plan.blocks.length) {
    const rim = straight.map((b) => around(b.outline.map((q) => ({ x: q.x, y: q.y, w: 0, h: 0 }))));
    chain(p, "x", [...rim, ...straight].flatMap((b) => [b.x, b.x + b.w]), top - 6, top);
    chain(p, "y", [...rim, ...straight].flatMap((b) => [b.y, b.y + b.h]), left - 6, left);
  }
  // Below the panel and the inverters too, where the sheet shows them outside the roof.
  const low = kind === "string" || kind === "cable" || kind === "earth" ? Math.max(bottom, ...[...plan.inverters, ...plan.panels].map((q) => p.Y(q.y) + 4)) : bottom;
  dimension(p, "x", p.X(all.x), p.X(all.x + all.w), low + 7, low, all.w, 2.5);
  dimension(p, "y", p.Y(all.y), p.Y(all.y + all.h), right + 7, right, all.h, 2.5);
  // Names and tags go on last, each looking for room round everything already written, the block signs and their arrows.
  const taken: Room[] = occupied(p.ents);
  if (bat?.size && at) { const w = bat.size.w * bat.count, h = bat.size.d; taken.push({ x: p.X(at.x - w / 2), y: p.Y(at.y - h / 2), w: p.X(at.x + w / 2) - p.X(at.x - w / 2), h: p.Y(at.y + h / 2) - p.Y(at.y - h / 2) }); }
  // Ridge and gutter names: the middle of their edge, or along it where another name already stands.
  if (kind === "layout" && plan.only === undefined) for (const e of plan.eaves ?? []) {
    const a = p.at(e.a), b = p.at(e.b), up = Math.abs(b.y - a.y) > Math.abs(b.x - a.x), w = textW(e.label, 2.2, true);
    p.mLine("BATAS_AREA", [e.a, e.b]);
    const spot = place([0.5, 0.3, 0.7, 0.15, 0.85].map((f) => { const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f - 1; return up ? { x: x - 2.2, y: y - w / 2, w: 2.2, h: w } : { x: x - w / 2, y: y - 2.2, w, h: 2.2 }; }), taken);
    if (spot) p.text(up ? spot.x + 2.2 : spot.x + w / 2, up ? spot.y + w / 2 : spot.y + 2.2, e.label, { h: 2.2, a: "m", b: true, clear: true, rot: up ? -90 : undefined });
  }
  if (kind === "layout") keepoutNames(p, plan, taken);
  if (units || kind === "layout") equipment(p, [...plan.inverters, ...plan.panels, ...pinsFor(plan, kind).map((q) => ({ x: q.x, y: q.y, label: q.tag }))], taken, crowded ? 1.8 : 2.5);
  if (!crowded && (kind === "cable" || kind === "earth")) for (const c of plan.cables) {
    // The number stands at the longest leg with room for it. A cable with none goes unnamed here: it carries the number of its inverter.
    const pts = c.points.map(p.at), t = `${kind === "cable" ? "WA" : "PE"}${c.label.replace("INV-", "")}`, w = textW(t, 2.2) + 3;
    const legs = pts.slice(1).map((b, i) => ({ a: pts[i], b })).sort((u, v) => Math.hypot(v.b.x - v.a.x, v.b.y - v.a.y) - Math.hypot(u.b.x - u.a.x, u.b.y - u.a.y));
    const spot = place(legs.flatMap(({ a, b }) => { const flat = Math.abs(b.x - a.x) > Math.abs(b.y - a.y); return [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map((f) => (flat ? { x: a.x + (b.x - a.x) * f - w / 2, y: a.y - 3.6, w, h: 2.6 } : { x: a.x + (b.x - a.x) * f + 1, y: a.y + (b.y - a.y) * f - 1.2, w, h: 2.6 })); }), taken);
    if (spot) p.text(spot.x, spot.y + 2.4, t, { h: 2.2, clear: true });
  }
  // Last, so what the drafter drew lies on top.
  if (kind === "layout" && !o.plain && plan.draw) emitCad(p, plan.draw);
}

export interface Room { x: number; y: number; w: number; h: number }
const free = (r: Room, taken: Room[]) => !taken.some((t) => r.x < t.x + t.w + 0.3 && r.x + r.w + 0.3 > t.x && r.y < t.y + t.h + 0.3 && r.y + r.h + 0.3 > t.y);
/** The first of the places that nothing stands on, which it then holds; null when every one is taken. */
export function place(spots: Room[], taken: Room[]): Room | null {
  const r = spots.find((s) => free(s, taken)) ?? null;
  if (r) taken.push(r);
  return r;
}
/** Places round a point, the given one first, then ever further out. */
export const around8 = (x: number, y: number, w: number, h: number, reach = 4): Room[] => Array.from({ length: reach + 1 }, (_, k) => k).flatMap((k) => (k ? [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] : [[0, 0]]).map(([i, j]) => ({ x: x - w / 2 + i * k * (w / 2 + 1), y: y - h / 2 + j * k * (h + 0.4), w, h })));

/** What is on the sheet already and may not be covered: lettering, and the block signs with their arrows. */
function occupied(ents: Ent[]): Room[] {
  return ents.flatMap((e) => {
    if (e.k === "text") { if (!e.h) return []; const b = textBox(e, textW); return [{ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 }]; }
    if (e.l !== "PV_BLOK") return [];
    if (e.k === "circle") return [{ x: e.x - e.r, y: e.y - e.r, w: 2 * e.r, h: 2 * e.r }];
    if (e.k !== "line") return [];
    const xs = e.pts.map((q) => q.x), ys = e.pts.map((q) => q.y), x = Math.min(...xs), y = Math.min(...ys);
    return [{ x: x - 0.3, y: y - 0.3, w: Math.max(...xs) - x + 0.6, h: Math.max(...ys) - y + 0.6 }];
  });
}

/** Obstacle names, clear of what is there and of each other. */
function keepoutNames(p: Pen, plan: Plan, taken: Room[]) {
  for (const k of plan.keepouts) {
    const f = fitText(`${k.label} ${k.shape === "circle" ? `Ø ${Math.round(Math.max(k.w, k.h))}` : `${Math.round(k.w)} × ${Math.round(k.h)}`}${k.clearMm ? `, bebas ${Math.round(k.clearMm)}` : ""}${k.heightM ? `, t ${num(k.heightM, 1)} m` : ""}`, 44, 1.8), w = textW(f.t, f.h), h = f.h + 0.6;
    const x0 = p.X(k.x), x1 = p.X(k.x + k.w), y0 = p.Y(k.y), y1 = p.Y(k.y + k.h), mid = (x0 + x1 - w) / 2;
    const spots = [[mid, y0 - 1 - h], [mid, y1 + 1], [x1 + 1, (y0 + y1 - h) / 2], [x0 - 1 - w, (y0 + y1 - h) / 2], [x0, y0 - 1 - h], [x1 - w, y0 - 1 - h], [x0, y1 + 1], [x1 - w, y1 + 1]].map(([x, y]) => ({ x, y, w, h }));
    const near = [...spots, ...around8((x0 + x1) / 2, (y0 + y1) / 2, w, h, 8)], r = near.find((s) => free(s, taken)) ?? spots[0];
    if (!spots.includes(r) && r !== spots[0]) p.line("UKURAN", [(x0 + x1) / 2, (y0 + y1) / 2], [r.x + w / 2, r.y + h / 2]);
    taken.push(r);
    p.text(r.x + w / 2, r.y + f.h, f.t, { h: f.h, a: "m", clear: true });
  }
}

/** A mark at the true place; the name stands on it when there is room, or beside it on a leader. */
export function equipment(p: Pen, list: Array<{ x: number; y: number; label: string }>, taken: Room[], th = 2.5) {
  // No name stands where the mark of another may have to show.
  const marks = list.map((e) => ({ x: p.X(e.x) - 1.2, y: p.Y(e.y) - 0.8, w: 2.4, h: 1.6 }));
  for (const [n, e] of list.entries()) {
    const x = p.X(e.x), y = p.Y(e.y), w = textW(e.label, th) + 2 + th * 0.4, h = th + 2.7, spots = [0, -8, 8, -14, 14, -20, 20, -26, 26, -34, 34].flatMap((dy) => (dy ? [0, -w - 1, w + 1, -2 * w - 2, 2 * w + 2] : [0, -w - 1, w + 1]).map((dx) => ({ x: x - w / 2 + dx, y: y - h / 2 + dy, w, h })));
    const others = [...taken, ...marks.filter((_, k) => k !== n)], r = spots.find((s) => free(s, others)) ?? spots.find((s) => free(s, taken)) ?? spots[0], moved = r !== spots[0];
    taken.push(r);
    if (moved) { taken.push(marks[n]); p.line("UKURAN", [x, y], [r.x + w / 2, r.y + (r.y < y ? h : 0)]); p.box("INVERTER", x - 1.2, y - 0.8, 2.4, 1.6, "#fff"); }
    p.box("INVERTER", r.x, r.y, w, h, "#fff");
    p.text(r.x + w / 2, r.y + th + 1.3, e.label, { h: th, a: "m", b: true });
  }
}

const ringOf = (p: Pen, b: Block) => Math.min(3.4, Math.max(2, Math.min(b.w, b.h) / p.view.scale / 2));
/** Where the angle of a block is written: just past the head of its arrow. */
function angleAt(p: Pen, b: Block, north: number) {
  const a = (((b.azimuth ?? 0) + north) * Math.PI) / 180, d = ringOf(p, b) + 15.6;
  return { x: p.X(b.x + b.w / 2) + Math.sin(a) * d, y: p.Y(b.y + b.h / 2) - Math.cos(a) * d };
}

/** Block letter in a ring, with an arrow down the slope and its angle. */
function blockSign(p: Pen, b: Block, north: number, slope: boolean) {
  const x = p.X(b.x + b.w / 2), y = p.Y(b.y + b.h / 2), r = ringOf(p, b);
  if (slope && b.tilt && b.azimuth !== null) {
    const a = ((b.azimuth + north) * Math.PI) / 180, ux = Math.sin(a), uy = -Math.cos(a), at = (d: number, s: number): [number, number] => [x + ux * d - uy * s, y + uy * d + ux * s], end = r + 13;
    p.line("PV_BLOK", at(r, 0), at(end, 0));
    p.line("PV_BLOK", at(end - 2.5, 0.9), at(end, 0), at(end - 2.5, -0.9));
    const t = `${num(b.tilt, b.tilt % 1 ? 1 : 0)}°`, spot = angleAt(p, b, north);
    p.text(spot.x, spot.y + 1, t, { h: 2.2, a: "m", b: true, clear: true });
  }
  p.circle("PV_BLOK", x, y, r, "#fff");
  p.text(x, y + r * 0.37, b.name, { h: r * 0.74, a: "m", b: true });
}

function drawStrings(p: Pen, plan: Plan, s: StringPlan) {
  const mid = (i: number) => { const m = plan.modules[i]; return { x: m.x + m.w / 2, y: m.y + m.h / 2 }; };
  const per = s.per;
  if (plan.only !== undefined) s = { strings: s.strings.filter((x) => x.at.every((i) => plan.modules[i].block === plan.only)), spare: s.spare.filter((i) => plan.modules[i].block === plan.only) };
  for (const x of s.strings) { const from = p.ents.length; p.mLine("STRING", x.at.map(mid)); p.mark(from, `str:${x.key}`); }
  // One optimiser box over the modules it serves, counted from the plus end.
  if (per) for (const x of s.strings) for (let k = 0; k < x.at.length; k += per) {
    const mine = x.at.slice(k, k + per).map(mid), c = p.at({ x: mine.reduce((a, q) => a + q.x, 0) / mine.length, y: mine.reduce((a, q) => a + q.y, 0) / mine.length });
    p.box("STRING", c.x - 1.1, c.y - 0.8, 2.2, 1.6, "#fff"); p.line("STRING", [c.x - 1.1, c.y + 0.8], [c.x + 1.1, c.y - 0.8]);
  }
  for (const i of s.spare) { const m = plan.modules[i]; p.mLine("SISA_MODUL", [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y + m.h }]); p.mLine("SISA_MODUL", [{ x: m.x + m.w, y: m.y }, { x: m.x, y: m.y + m.h }]); }
  for (const x of s.strings) {
    const a = p.at(mid(x.at[0])), z = p.at(mid(x.at.at(-1)!));
    p.box("STRING", a.x - 0.7, a.y - 0.7, 1.4, 1.4, "solid");
    p.circle("STRING", z.x, z.y, 0.8, "#fff");
    const h = Math.min(1.8, Math.max(1.2, plan.modules[x.at[0]].h / p.view.scale / 2));
    const line = x.at.map((i) => p.at(mid(i))), b = line.find((q) => Math.abs(q.x - a.x) > textW(x.name, h) / 2 + 1.3 || Math.abs(q.y - a.y) > h + 0.9) ?? line.at(-1)!;
    // On its own line, as close to the plus end as it can stand without covering it.
    const far = Math.abs(b.x - a.x) > Math.abs(b.y - a.y), f = Math.min(1, (far ? textW(x.name, h) / 2 + 1.5 : h + 1) / Math.max(0.01, far ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y)));
    p.text(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f + h / 2, x.name, { h, a: "m", b: true, clear: true });
  }
}

/** Four modules at a larger scale: module size, joint, and on the mounting sheet the rails. */
export function detail(p: Pen, y: number, b: Block, o: { rails: "x" | "y" | null; title: string; offset?: number | null }): number {
  const gap = b.gap ?? 0, W = 2 * b.moduleW + gap, H = 2 * b.moduleH + gap, scale = sheetScale({ x: 0, y: 0, w: W, h: H }, { w: 74, h: 42 });
  y = heading(p, y, `${o.title}, skala 1:${saidScale(scale)}`);
  const x0 = STRIP_X + 14, y0 = y + 8, w = b.moduleW / scale, h = b.moduleH / scale, g = gap / scale;
  for (const i of [0, 1]) for (const j of [0, 1]) p.box("PV_MODUL", x0 + i * (w + g), y0 + j * (h + g), w, h, "#fff");
  dimension(p, "x", x0, x0 + w, y0 - 4, y0, b.moduleW); dimension(p, "x", x0 + w + g, x0 + 2 * w + g, y0 - 4, y0, b.moduleW);
  dimension(p, "y", y0, y0 + h, x0 - 4, x0, b.moduleH); dimension(p, "y", y0 + h + g, y0 + 2 * h + g, x0 - 4, x0, b.moduleH);
  const right = x0 + 2 * w + g, low = y0 + 2 * h + g;
  if (o.rails) {
    const long = o.rails === "x", side = long ? b.moduleH : b.moduleW, s = side / scale, q = o.offset && o.offset < side / 2 ? o.offset / side : 0.25;
    for (const k of [0, 1]) for (const f of [q, 1 - q]) { const at = (long ? y0 : x0) + k * (s + g) + f * s; if (long) p.line("REL", [x0 - 1.5, at], [right + 1.5, at]); else p.line("REL", [at, y0 - 1.5], [at, low + 1.5]); }
    if (long) { dimension(p, "y", y0, y0 + s * q, right + 5, right, side * q); dimension(p, "y", y0 + s * q, y0 + s * (1 - q), right + 5, right, side * (1 - 2 * q)); }
    else { dimension(p, "x", x0, x0 + s * q, low + 5, low, side * q); dimension(p, "x", x0 + s * q, x0 + s * (1 - q), low + 5, low, side * (1 - 2 * q)); }
  }
  // The joint is too narrow to stand between ticks, so it gets a leader.
  if (b.gap !== null) { p.line("UKURAN", [x0 + w + g / 2, y0 + h + g / 2], [right + 6, y0 + h * 0.6], [right + 8, y0 + h * 0.6]); p.text(right + 8.6, y0 + h * 0.6 + 0.8, `celah ${num(b.gap)}`, { h: 1.8 }); }
  return low + (o.rails === "y" ? 12 : 5);
}
