// As-built: the design as it stands on the roof against the one frozen when it was issued for construction.
// One change per thing the site can explain in one sentence, so a moved row does not ask for sixty reasons.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { num } from "./format";
import { mountingInputs } from "./mounting";
import { LINE_KINDS, lengthM, roofKitOf, roofLinesOf } from "./roofKit";
import { groundingInputs } from "./sheets";
import { GROUPS, siteOf } from "./siteData";
import type { PvString } from "./cad/strings";

interface FrozenRoof { name: string; tilt: number | null; azimuth: number | null; /** x, y, x, y */ outline: number[]; /** x, y, w, h, turn of each module */ modules: number[] }
export interface Frozen {
  module: string; inverter: string; stringCable: string; acCable: string;
  roofs: Record<string, FrozenRoof>; keepouts: Record<string, { label: string; box: number[] }>;
  /** modules, inverter from 0, MPPT */
  strings: Record<string, [number, number, number]>; equipment: Record<string, [number, number]>;
  /** Everything else that is drawn: supports, rails, roof lines, earthing, site data. Records frozen before this have none. */
  other?: Record<string, { label: string; value: string }>;
}
export interface Change { key: string; subject: string; detail: string }
export interface Reason { detail: string; text: string; by: string; at: string; /** The field comment this came from; its photos belong to the change. */ note?: string }

/** The reason as a field comment gives it, for each of the changes chosen. */
export const reasonsFrom = (changes: Change[], text: string, stamp: { by: string; at: string }, note?: string): Record<string, Reason> =>
  Object.fromEntries(changes.map((c) => [c.key, { detail: c.detail, text, ...stamp, ...(note && { note }) }]));
export interface SitePhoto { key: string; by: string; at: string }
export interface Lock { by: string; at: string; changes: Change[]; reasons: Record<string, Reason>; photos: Record<string, SitePhoto> }
export interface AsBuilt { base: Frozen; rev: string; by: string; at: string; done?: { by: string; at: string; changes: Change[] } | null; /** Once set it stays: the record as it was signed off. */ locked?: Lock }

const map = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, any> : {});
export const asBuiltOf = (l: SavedLayout | null): AsBuilt | null => { const a = (l as any)?.asBuilt; return a?.base?.roofs ? a : null; };
export const reasonsOf = (l: SavedLayout | null): Record<string, Reason> => map((l as any)?.asBuiltReasons);
export const sitePhotosOf = (l: SavedLayout | null): Record<string, SitePhoto> => map((l as any)?.asBuiltPhotos);

const R = Math.round, deg = (v: unknown) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);

const MOUNTING = { railStockM: "Panjang batang rel (m)", wastePct: "Sisa potong (%)", supportSpacingM: "Jarak dudukan (m)", railKgPerM: "Berat rel (kg/m)", windMs: "Kecepatan angin (m/s)", heightM: "Tinggi bangunan (m)", exposure: "Kelas paparan angin", legs: "Jumlah tiang per rangka", postSpanM: "Jarak tiang (m)", clearanceM: "Jarak bebas ke tanah (m)", foundation: "Jenis fondasi" } as const;
function otherOf(layout: SavedLayout | null): NonNullable<Frozen["other"]> {
  const out: NonNullable<Frozen["other"]> = {}, put = (key: string, label: string, v: unknown) => { if (v !== null && v !== undefined && v !== "") out[key] = { label, value: typeof v === "number" ? num(v, Number.isInteger(v) ? 0 : 2) : String(v) }; };
  const m = mountingInputs(layout) as any, g = groundingInputs(layout), site = siteOf(layout) as any, kit = roofKitOf(layout) as any;
  for (const [k, label] of Object.entries(MOUNTING)) put(`m:${k}`, label, m[k]);
  put("g:soil", "Resistivitas tanah (Ω·m)", g.soilOhmM); put("g:rod", "Panjang batang bumi (m)", g.rodM); put("g:dia", "Diameter batang bumi (mm)", g.rodMm);
  for (const f of GROUPS.flatMap((x) => x.fields)) put(`s:${f.key}`, f.label, site[f.key]);
  for (const [k, v] of Object.entries(kit)) put(`k:${k}`, `Perlengkapan atap, ${k}`, v);
  const seen: Record<string, number> = {};
  for (const l of roofLinesOf(layout)) {
    const name = `${LINE_KINDS[l.kind].label} ${(seen[l.kind] = (seen[l.kind] ?? 0) + 1)}`;
    out[`l:${l.id}`] = { label: name, value: `${num(lengthM(l), 1)} m|${l.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(" ")}` };
  }
  return out;
}

export function freeze(d: StudioDesign, layout: SavedLayout | null, strings: PvString[]): Frozen {
  const s = d.solution, cable = (c: { sizeMm2: number; material: string }) => `${num(c.sizeMm2)} mm² ${c.material}`;
  const boxes = (kind: string, name: string, list: any[] | undefined) => (list ?? []).map((o, i) => [`${kind}-${o.id}`, { label: String(o.label || `${name} ${i + 1}`), box: [o.x, o.y, o.w, o.h].map(R) }] as const);
  return {
    other: otherOf(layout),
    module: d.module && d.moduleChosen ? `${d.module.manufacturer} ${d.module.model}` : `${num(d.moduleWatts)} Wp, ${num(d.moduleWidthMm)} × ${num(d.moduleHeightMm)} mm`,
    inverter: s ? [[s.inverterCount, s.inverter] as const, [s.secondaryInverterCount, s.secondaryInverter] as const, ...(s.others ?? []).map((o) => [o.count, o.inverter] as const)].flatMap(([n, i]) => (i && n > 0 ? [`${num(n)} × ${i.manufacturer} ${i.model}`] : [])).join(" + ") : "",
    stringCable: s ? cable(s.stringCable) : "", acCable: s ? cable(s.acCable) : "",
    roofs: Object.fromEntries((layout?.segments ?? []).map((g) => [g.id, {
      name: g.name, tilt: deg(g.tilt), azimuth: deg(g.azimuth), outline: g.polygon.flatMap((p) => [R(p.x), R(p.y)]), modules: g.panels.flatMap((p) => [R(p.x), R(p.y), R(p.w), R(p.h), R((p.rot ?? 0) * 10) / 10]),
    }])),
    keepouts: Object.fromEntries([...boxes("o", "Penghalang", layout?.obstacles), ...boxes("w", "Jalur jalan", layout?.walkways)]),
    strings: Object.fromEntries(strings.map((x) => [x.name, [x.at.length, x.inverter, x.mppt]])),
    equipment: s ? Object.fromEntries([...s.inverterPins, s.mdpPin].map((p): [string, [number, number]] => [p.label, [R(p.x), R(p.y)]])) : {},
  };
}

export interface Mod { x: number; y: number; w: number; h: number; rot: number }
const modsOf = (r?: FrozenRoof): Mod[] => { const m = r?.modules ?? []; return Array.from({ length: Math.floor(m.length / 5) }, (_, i) => ({ x: m[i * 5], y: m[i * 5 + 1], w: m[i * 5 + 2], h: m[i * 5 + 3], rot: m[i * 5 + 4] })); };
const mid = (m: Mod) => ({ x: m.x + m.w / 2, y: m.y + m.h / 2 });
const alike = (a: Mod, b: Mod) => Math.abs(a.w - b.w) <= 10 && Math.abs(a.h - b.h) <= 10 && Math.abs(a.rot - b.rot) <= 0.2;

/** Pairs each module of `a` with the nearest free one of `b` within `reach` mm. */
function pair(a: Mod[], b: Mod[], reach: number, ok: (a: Mod, b: Mod) => boolean) {
  const cells = new Map<string, number[]>(), used = new Set<number>(), pairs: Array<[Mod, Mod]> = [], left: Mod[] = [], at = (v: number) => Math.floor(v / reach);
  b.forEach((m, i) => { const c = mid(m), k = `${at(c.x)},${at(c.y)}`; cells.get(k)?.push(i) ?? cells.set(k, [i]); });
  for (const m of a) {
    const c = mid(m); let best = -1, near = reach;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of cells.get(`${at(c.x) + i},${at(c.y) + j}`) ?? []) {
      if (used.has(k) || !ok(m, b[k])) continue;
      const o = mid(b[k]), far = Math.hypot(o.x - c.x, o.y - c.y);
      if (far <= near) { near = far; best = k; }
    }
    if (best < 0) left.push(m); else { used.add(best); pairs.push([m, b[best]]); }
  }
  return { pairs, left, free: b.filter((_, i) => !used.has(i)) };
}
/** Below this a module has not moved; positions are kept in whole millimetres. */
const STILL_MM = 10;
export interface ModuleDiff { same: Mod[]; moved: Array<[Mod, Mod]>; gone: Mod[]; added: Mod[] }
export function compareModules(a: Mod[], b: Mod[]): ModuleDiff {
  const still = pair(a, b, STILL_MM, alike);
  if (!still.left.length || !still.free.length) return { same: still.pairs.map(([, m]) => m), moved: [], gone: still.left, added: still.free };
  // Further than half a module it is another place, not the same module moved.
  const half = Math.max(STILL_MM, Math.min(...[...still.left, ...still.free].map((m) => Math.min(m.w, m.h))) / 2), near = pair(still.left, still.free, half, () => true);
  return { same: still.pairs.map(([, m]) => m), moved: near.pairs, gone: near.left, added: near.free };
}
/** How much of two outlines' boxes is shared, 0 to 1. */
function overlap(a: number[], b: number[]): number {
  const box = (o: number[]) => { const x = o.filter((_, i) => !(i % 2)), y = o.filter((_, i) => i % 2); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  if (!a.length || !b.length) return 0;
  const p = box(a), q = box(b), size = (r: number[]) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const both = size([Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.min(p[2], q[2]), Math.min(p[3], q[3])]);
  return both / (size(p) + size(q) - both || 1);
}
/**
 * Every roof of both designs. Another layout variant gives the same roofs new ids, so a roof that only one side knows
 * by id is paired with the one that lies where it lay: what changed on it is reported, not one roof gone and one new.
 */
export const roofDiffs = (was: Frozen, now: Frozen) => {
  const free = Object.keys(was.roofs).filter((id) => !now.roofs[id]), from = new Map<string, string>();
  for (const id of Object.keys(now.roofs)) {
    if (was.roofs[id]) { from.set(id, id); continue; }
    const scored = free.map((old) => [old, overlap(was.roofs[old].outline, now.roofs[id].outline) + (was.roofs[old].name === now.roofs[id].name ? 0.01 : 0)] as const).sort((a, b) => b[1] - a[1])[0];
    if (scored && scored[1] > 0.5) { from.set(id, scored[0]); free.splice(free.indexOf(scored[0]), 1); }
  }
  const pairs = [...Object.keys(now.roofs).map((id) => [id, from.get(id), id] as const), ...free.map((id) => [id, id, undefined] as const)];
  return pairs.map(([id, a, b]) => { const x = a ? was.roofs[a] : undefined, y = b ? now.roofs[b] : undefined; return { id, was: x, now: y, ...compareModules(modsOf(x), modsOf(y)) }; });
};

const sameNums = (a: readonly number[], b: readonly number[], tol = STILL_MM) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const some = (names: string[]) => `${names.slice(0, 5).join(", ")}${names.length > 5 ? ` dan ${num(names.length - 5)} lainnya` : ""}`;

export function changesOf(was: Frozen, now: Frozen): Change[] {
  const out: Change[] = [], add = (key: string, subject: string, parts: string[]) => { if (parts.length) out.push({ key, subject, detail: parts.join("; ") }); };
  const swap = (key: string, subject: string, a: string, b: string) => add(key, subject, a === b ? [] : [`${a || "kosong"} menjadi ${b || "kosong"}`]);
  swap("modul", "Tipe modul", was.module, now.module);
  swap("inverter", "Inverter", was.inverter, now.inverter);
  swap("kabel-string", "Kabel string", was.stringCable, now.stringCable);
  swap("kabel-ac", "Kabel AC", was.acCable, now.acCable);
  for (const r of roofDiffs(was, now)) {
    const a = r.was, b = r.now, before = r.same.length + r.moved.length + r.gone.length, after = r.same.length + r.moved.length + r.added.length;
    // A roof nobody put a module on is a sketch.
    if (!before && !after) continue;
    const parts: string[] = [], turn = (label: string, x: number | null, y: number | null) => { if (x !== y) parts.push(`${label} ${x === null ? "kosong" : `${num(x, 1)}°`} menjadi ${y === null ? "kosong" : `${num(y, 1)}°`}`); };
    if (!a) parts.push(`atap baru, ${num(after)} modul`);
    else if (!b) parts.push(`atap dihapus, ${num(before)} modul`);
    else {
      const relaid = !r.same.length && !r.moved.length && before > 0 && after > 0;
      if (relaid) parts.push("semua modul disusun ulang");
      if (r.gone.length && !relaid) parts.push(`${num(r.gone.length)} modul dihapus`);
      if (r.added.length && !relaid) parts.push(`${num(r.added.length)} modul ditambah`);
      if (r.moved.length) {
        const far = Math.max(...r.moved.map(([x, y]) => Math.hypot(mid(x).x - mid(y).x, mid(x).y - mid(y).y)));
        parts.push(far > STILL_MM ? `${num(r.moved.length)} modul digeser, paling jauh ${num(far / 1000, 2)} m` : `${num(r.moved.length)} modul diputar atau ganti ukuran`);
      }
      if (before !== after) parts.push(`total ${num(before)} menjadi ${num(after)}`);
      turn("kemiringan", a.tilt, b.tilt); turn("azimut", a.azimuth, b.azimuth);
      if (!sameNums(a.outline, b.outline)) parts.push("batas atap berubah");
    }
    add(`atap:${r.id}`, (b ?? a)!.name, parts);
  }
  const names = Object.keys(now.strings), old = Object.keys(was.strings), kept = names.filter((n) => n in was.strings);
  const fresh = names.filter((n) => !(n in was.strings)), lost = old.filter((n) => !(n in now.strings)), length = kept.filter((n) => was.strings[n][0] !== now.strings[n][0]), input = kept.filter((n) => was.strings[n][1] !== now.strings[n][1] || was.strings[n][2] !== now.strings[n][2]);
  add("string", "String", [
    ...(fresh.length ? [`ditambah ${some(fresh)}`] : []), ...(lost.length ? [`dihapus ${some(lost)}`] : []),
    ...(length.length ? [`jumlah modul berubah: ${some(length.map((n) => `${n} dari ${was.strings[n][0]} ke ${now.strings[n][0]}`))}`] : []),
    ...(input.length ? [`pindah input: ${some(input)}`] : []),
  ]);
  for (const k of new Set([...Object.keys(was.equipment), ...Object.keys(now.equipment)])) {
    const a = was.equipment[k], b = now.equipment[k], far = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    add(`alat:${k}`, k, !a ? ["ditambah"] : !b ? ["dihapus"] : far > 100 ? [`dipindah ${num(far / 1000, 2)} m`] : []);
  }
  // The same walkway under a new id, as in another variant, is no change.
  const twin = new Set<string>();
  for (const [k, a] of Object.entries(was.keepouts)) {
    if (now.keepouts[k]) continue;
    const other = Object.keys(now.keepouts).find((n) => !was.keepouts[n] && !twin.has(n) && sameNums(a.box, now.keepouts[n].box));
    if (other) twin.add(other).add(k);
  }
  for (const k of new Set([...Object.keys(was.keepouts), ...Object.keys(now.keepouts)])) {
    if (twin.has(k)) continue;
    const a = was.keepouts[k], b = now.keepouts[k];
    add(`area:${k}`, b?.label ?? a.label, !a ? ["ditambah"] : !b ? ["dihapus"] : sameNums(a.box, b.box) ? [] : ["posisi atau ukurannya berubah"]);
  }
  // Both sides must know about these, or an old baseline would report every one of them as new.
  if (was.other && now.other) for (const k of new Set([...Object.keys(was.other), ...Object.keys(now.other)])) {
    const a = was.other[k], b = now.other[k], label = b?.label ?? a.label;
    if (a?.value === b?.value) continue;
    if (k.startsWith("l:")) add(k, label, !a ? [`ditambah, ${b.value.split("|")[0]}`] : !b ? ["dihapus"] : [a.value.split("|")[0] === b.value.split("|")[0] ? "jalurnya dipindah" : `jalurnya berubah, ${a.value.split("|")[0]} menjadi ${b.value.split("|")[0]}`]);
    else swap(k, label, a?.value ?? "", b?.value ?? "");
  }
  return out;
}

/** A reason was given for one exact change; when the change moves on, the reason no longer explains it. */
export const reasonFor = (c: Change, reasons: Record<string, Reason>): Reason | null => (reasons[c.key]?.detail === c.detail ? reasons[c.key] : null);
export const sameChanges = (a: Change[], b: Change[]) => a.length === b.length && a.every((c, i) => c.key === b[i].key && c.detail === b[i].detail);

/** Locks a finished as-built. Its reasons and photos are copied in, so later writes elsewhere cannot touch them. */
export function lockAsBuilt(doc: any, stamp: { by: string; at: string }): any {
  const a = doc?.asBuilt as AsBuilt | undefined;
  if (!a?.done || a.locked) return doc;
  return { ...doc, asBuilt: { ...a, locked: { ...stamp, changes: a.done.changes, reasons: { ...doc.asBuiltReasons }, photos: { ...doc.asBuiltPhotos } } } };
}
/** Every write of the as-built goes through this, so a locked record is not changed by a screen that was open before. */
export const unlessLocked = (f: (doc: any) => any) => (doc: any) => (doc?.asBuilt?.locked ? doc : f(doc));
