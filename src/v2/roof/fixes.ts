// "Cari perbaikan": each option is a change to the design, judged by running the very same check again. Nothing is
// applied from here; `forth` and `back` go through the document's own history, so undo takes a fix back.
import type { Project } from "../../api";
import type { SavedLayout } from "../../engine/layoutStore";
import { deriveDesign } from "../design";
import { num } from "../format";
import { mountingInputs, type Zone } from "../mounting";
import { zoneInputs } from "../roofZones.data";
import { ballastOf } from "./ballast";
import { roofBlocks } from "./blocks";
import { deadLoad } from "./deadLoad";
import { omitModules, restoreModules } from "./omit";
import { edgeDistance, roofEdges } from "./rules";
import { CHECK_LABEL, ZONE_NAME, moduleKey, percent, strength, type CheckKind, type Strength } from "./strength";

export interface Fix {
  id: string; label: string; modules: number; kwp: number; removed: number;
  over: number; missing: number; worst: Strength["worst"]; /** What the engineer must look at before taking this one. */ note?: string;
  /** Broken rules of the rail layout afterwards: such an option does not pass. */ rail: string[];
  /** Checks this option leaves harder worked than they are now. */ worse: string[];
  forth: (doc: any) => any; back: (doc: any) => any;
}
export interface FixSearch { options: Fix[]; /** Why nothing passes, or why there is nothing to search. */ why: string | null }

type Keys = "mounting" | "roofZones" | "ballast";
interface Change { settings?: Partial<Record<Keys, Record<string, unknown>>>; /** By `moduleKey`. */ omit?: ReadonlySet<string> }
/** Module ids repeat between roofs, so switching off goes roof by roof. */
const perRoof = (segments: any[], keys: ReadonlySet<string>, run: typeof omitModules) =>
  segments.map((s) => run([s], new Set<number>([...s.panels, ...(s.omitted ?? [])].filter((p: any) => keys.has(moduleKey(s.id, p.id))).map((p: any) => p.id)))[0]);

const applied = (doc: any, c: Change) => ({
  ...doc,
  ...(c.omit?.size && { segments: perRoof(doc.segments, c.omit, omitModules) }),
  settings: { ...doc.settings, ...Object.fromEntries(Object.entries(c.settings ?? {}).map(([k, v]) => [k, { ...doc.settings?.[k], ...v }])) },
});
/** Puts back what each changed value was, and leaves everything else as it has become since. */
const undone = (doc: any, was: any, c: Change) => ({
  ...doc,
  ...(c.omit?.size && { segments: perRoof(doc.segments, c.omit, restoreModules as typeof omitModules) }),
  settings: { ...doc.settings, ...Object.fromEntries(Object.entries(c.settings ?? {}).map(([k, v]) => [k, { ...doc.settings?.[k], ...Object.fromEntries(Object.keys(v!).map((n) => [n, was.settings?.[k]?.[n] ?? null])) }])) },
});

const EXPOSED = "Mematikan modul membuka tepi array baru: modul tepi yang terbuka kena faktor tepi lebih besar (ASCE 7-16 29.4.4). Pastikan koefisien yang diisi mencakupnya.";

const clampRatio = (s: Strength) => Math.max(s.worst.uplift?.ratio ?? 0, s.worst.shear?.ratio ?? 0);
const clampOver = (s: Strength) => clampRatio(s) > 1;
const ballastOver = (s: Strength) => (s.worst.ballast?.ratio ?? 0) > 1;
const footRatio = (s: Strength, zone: Zone, cap: { uplift: number; shear: number }) =>
  s.feet.reduce((m, f) => (f.zone === zone ? Math.max(m, (f.uplift ?? 0) / cap.uplift, (f.shear ?? 0) / cap.shear) : m), 0);

export function searchFixes(layout: SavedLayout | null, project: Project | null): FixSearch {
  if (!layout) return { options: [], why: null };
  const d = deriveDesign(layout, project), now = strength(d, layout);
  if (!now.over) return { options: [], why: now.missing ? "Lengkapi dulu data yang kurang, supaya bisa dicari." : "Tidak ada yang lewat kapasitas." };
  const run = (c: Change) => { const next = applied(layout, c) as SavedLayout, design = deriveDesign(next, project); return { design, result: strength(design, next), next }; };
  const options: Fix[] = [];
  let note = "";
  const offer = (id: string, label: string, c: Change) => {
    const { design, result } = run(c);
    options.push({ id, label, modules: design.modules, kwp: (design.modules * design.moduleWatts) / 1000, removed: d.modules - design.modules, rail: result.rail, worse: (Object.keys(result.worst) as CheckKind[]).filter((k) => now.worst[k] && result.worst[k]!.ratio > now.worst[k]!.ratio + 0.005).map((k) => `${CHECK_LABEL[k]} naik dari ${percent(now.worst[k]!.ratio)} menjadi ${percent(result.worst[k]!.ratio)}`), over: result.over, missing: result.missing, worst: result.worst, ...(c.omit?.size && { note: EXPOSED }),
      forth: (doc) => applied(doc, c), back: (doc) => undone(doc, layout, c) });
  };
  const m = mountingInputs(layout), z = zoneInputs(layout);

  // Closer supports where the clamps are over: shorten by how far over each zone is, and look again.
  if (clampOver(now) && m.supportSpacingM && z.clampUpliftN && z.clampShearN) {
    const cap = { uplift: z.clampUpliftN, shear: z.clampShearN };
    let at: Record<Zone, number> = { interior: m.supportSpacingM, edge: z.edgeSpacingM ?? m.supportSpacingM, corner: z.cornerSpacingM ?? m.supportSpacingM }, result = now;
    // The spacings are no longer the span table's, so its credit goes with them.
    const change = (): Change => ({ settings: { mounting: { supportSpacingM: at.interior }, roofZones: { edgeSpacingM: at.edge, cornerSpacingM: at.corner, ...(z.spacingSource && { spacingSource: "" }) } } });
    for (let n = 0; n < 8 && clampOver(result); n++) {
      const next = { ...at };
      for (const zone of ["interior", "edge", "corner"] as const) {
        const r = footRatio(result, zone, cap);
        // After a few tries the others shrink too: a support can carry a corner module while spaced by the zone beside it.
        const over = r > 1 ? r : n >= 3 ? Math.max(result.worst.uplift?.ratio ?? 0, result.worst.shear?.ratio ?? 0) : 0;
        if (over > 1) next[zone] = Math.max(0.2, Math.floor((at[zone] * 0.97 * 20) / over) / 20);
      }
      if (next.interior === at.interior && next.edge === at.edge && next.corner === at.corner) break;
      at = next; result = run(change()).result;
    }
    // Supports sit on the purlins: a closer spacing that changes nothing is not an option.
    if (clampRatio(run(change()).result) < clampRatio(now) - 0.001) offer("spacing", `Dudukan lebih rapat: ${(["interior", "edge", "corner"] as const).map((k) => `${ZONE_NAME[k]} ${num(at[k], 2)} m`).join(", ")}`, change());
    else note = " Jarak dudukan lebih rapat tidak berpengaruh: dudukan hanya bisa di gording.";
  }

  // More blocks, as far as the numbers ask; whether the roof takes their weight is part of the same check.
  if (ballastOver(now) && z.ballastKg) {
    const plan = ballastOf(layout)?.per, fromPlan = !!plan && Object.keys(plan).length > 0;
    const own = roofBlocks(layout, d)?.perSeg ?? {};
    let per = { ...plan }, blocks = { ...z.blocks, ...own }, result = now;
    const change = (): Change => (fromPlan ? { settings: { ballast: { per } } } : { settings: { roofZones: { blocks } } });
    for (let n = 0; n < 5 && ballastOver(result); n++) {
      if (fromPlan) per = Object.fromEntries(Object.entries(per).map(([zone, count]) => {
        const r = result.feet.reduce((x, f) => (f.blocks === count && f.need !== null && f.need > f.blocks * z.ballastKg! ? Math.max(x, f.need / Math.max(1, f.blocks) / z.ballastKg!) : x), 0);
        return [zone, r > 1 ? Math.min(40, Math.max(count + 1, Math.ceil(count * r))) : count];
      }));
      else blocks = Object.fromEntries(Object.entries(blocks).map(([id, count]) => {
        const r = result.rows.reduce((x, row) => (row.seg === id ? Math.max(x, row.worst.ballast?.ratio ?? 0) : x), 0);
        return [id, r > 1 && count ? Math.ceil(count * r) : count];
      }));
      result = run(change()).result;
    }
    // Only where the roof can carry the weight.
    if ((result.worst.dead?.ratio ?? 0) <= 1) offer("blocks", fromPlan ? `Tambah pemberat: ${Object.entries(per).map(([k, v]) => `${ZONE_NAME[k as Zone]} ${v} blok`).join(", ")} per alas` : "Tambah blok pemberat", change());
  }

  // Take away what is over; the rails then end elsewhere, so look again until it holds.
  {
    const omit = new Set<string>();
    let result = now;
    for (let n = 0; n < 4 && result.over; n++) {
      const before = omit.size;
      for (const x of result.modules) if (x.state === "over" && x.items.some((i) => i.ratio > 1 && (i.check === "uplift" || i.check === "shear" || i.check === "ballast"))) omit.add(moduleKey(x.seg, x.id));
      if (omit.size === before || omit.size >= d.modules) break;
      result = run({ omit }).result;
    }
    if (omit.size && omit.size < d.modules) offer("remove", `Matikan ${num(omit.size)} modul di zona yang lewat`, { omit });
  }

  // A wider strip along the roof edge.
  const edges = roofEdges(layout);
  for (let far = 0.5; far <= 4 && edges.length; far += 0.5) {
    const omit = new Set<string>((layout.segments ?? []).flatMap((s: any) => (s.visible === false ? [] : s.panels.filter((p: any) => edgeDistance({ x: p.x + p.w / 2, y: p.y + p.h / 2 }, edges) < far * 1000 + Math.min(p.w, p.h) / 2).map((p: any) => moduleKey(s.id, p.id)))));
    if (!omit.size) continue;
    if (omit.size >= d.modules) break;
    const result = run({ omit }).result;
    if (!clampOver(result) && !ballastOver(result)) { offer("edge", `Jarak ${num(far, 1)} m dari tepi atap`, { omit }); break; }
  }

  let why: string | null = null;
  if (options.some((o) => !o.over) && !options.some((o) => !o.over && !o.rail.length)) why = "Tidak ada yang lolos: kapasitas bisa cukup, tetapi susunan rel masih melanggar aturannya. Perbaiki rel atau gording dulu.";
  if (!options.some((o) => !o.over)) {
    const dead = now.worst.dead;
    // Said first: no clamp or spacing takes weight off a roof.
    const load = dead && dead.ratio > 1 ? deadLoad(d, layout) : null, cap = load?.capacityKnM2 ?? 0;
    why = dead && load ? `Klem atau jarak dudukan apa pun tidak bisa mengatasi ini: beban mati ${num(dead.demand, 3)} kN/m² melebihi kapasitas atap ${num(dead.limit, 3)} kN/m² sebesar ${num(dead.demand - dead.limit, 3)} kN/m². ${load.parts.filter((p) => p.knownKnM2 > cap).map((p) => `${p.label}: atap hanya sanggup ${num((cap * 1000 * p.areaM2) / 9.80665, 0)} kg tambahan di ${num(p.areaM2, 0)} m² luas modul, sekarang ${num(p.knownKg, 0)} kg.`).join(" ")}`
      : (now.worst.purlin?.ratio ?? 0) > 1 ? `Tidak ada yang lolos: gording lewat batas (${now.worst.purlin!.formula}).`
      : (now.worst.down?.ratio ?? 0) > 1 ? `Tidak ada yang lolos: atap tidak sanggup beban mati ditambah angin tekan (${now.worst.down!.formula}).`
      : "Tidak ada perubahan di atas yang membuat semuanya lolos. Minta ahli struktur memilih klem atau rangka lain.";
    if (!load) why += note;
  }
  return { options, why };
}
