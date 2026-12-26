// The building seen from two sides of the plan: walls, sloped roof, modules, parapet, ridge and gutter, from the
// same heights, slopes and azimuths the roof section uses.
import type { SavedLayout } from "../../engine/layoutStore";
import { corners } from "../../pv/turned";
import { sheet, source, strip, type Draft } from "../cad/details";
import { Detail, mmText } from "../cad/detailKit";
import { Pen } from "../cad/pen";
import type { StudioDesign } from "../design";
import { num } from "../format";
import type { Gap } from "../siteData";
import { surveyOf } from "../survey";
import { buildingOf, parapetMm } from "./building";
import { laddersOf } from "./ladder";

type Pt = { x: number; y: number };
/** One roof area as a solid: how high any point of it stands, and what stands on it. All in mm. */
export interface Solid { name: string; poly: Pt[]; up: Pt; tilt: number | null; lean: number; height: (q: Pt) => number; modules: Pt[][]; parapets: number[] }

export function solidsOf(d: StudioDesign, layout: SavedLayout | null, eaveMm: number): Solid[] {
  const north = Number((layout?.site as any)?.rotationDeg) || 0, flatDeck = surveyOf(layout).roofType === "Dak beton";
  return ((layout?.segments ?? []) as any[]).filter((s) => s.visible !== false && s.polygon?.length > 2).map((s, i) => {
    const poly = s.polygon as Pt[], entered = Number.isFinite(Number(s.tilt)) && s.tilt !== null && s.tilt !== "" ? Number(s.tilt) : null;
    const az = ((Number(s.azimuth) || 0) + north) * (Math.PI / 180), up = { x: -Math.sin(az), y: Math.cos(az) }, dot = (q: Pt) => q.x * up.x + q.y * up.y;
    // The same rule as the roof section: rows tilted on a flat roof lean on their own, the roof under them is level.
    const framed = entered !== null && entered > 3 && (flatDeck || (s.rowSpacing ?? 0) > 0);
    const tilt = framed ? 0 : entered, lean = framed ? entered! : 0, low = Math.min(...poly.map(dot)), slope = Math.tan(((tilt ?? 0) * Math.PI) / 180);
    const modules = ((s.panels ?? []) as any[]).map((p) => corners({ x: p.x, y: p.y, w: p.w || d.moduleWidthMm, h: p.h || d.moduleHeightMm, rot: p.rot }));
    return { name: s.name || String.fromCharCode(65 + i), poly, up, tilt, lean, height: (q) => eaveMm + Math.max(0, dot(q) - low) * slope, modules, parapets: poly.map((_, k) => parapetMm(s, k)) };
  });
}

/** Outline around points, so a wall with a gable and a module seen edge on come out as one shape. */
function hull(points: Array<[number, number]>): Array<[number, number]> {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Array<[number, number]>) => { const out: Array<[number, number]> = []; for (const p of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } return out.slice(0, -1); };
  return [...half(s), ...half([...s].reverse())];
}

/** null while the eave height is unknown: a wall of a made-up height would be read as measured. */
export function elevationSheet(d: StudioDesign, layout: SavedLayout | null): Draft | null {
  const h = buildingOf(layout), eave = h.eaveM ?? surveyOf(layout).heightM;
  if (d.ground || !eave) return null;
  const H = eave * 1000, solids = solidsOf(d, layout, H);
  if (!solids.length) return null;
  const ridge = h.ridgeM ? h.ridgeM * 1000 : null, stand = d.site.standOffMm ?? 100, thick = d.module?.depthMm ?? 35, ladders = laddersOf(layout), p = new Pen();
  const sloped = solids.some((s) => (s.tilt ?? 0) > 0.5), peak = Math.max(...solids.flatMap((s) => s.poly.map(s.height)));
  const hasParapet = solids.some((s) => s.parapets.some(Boolean));
  const rowTop = (s: Solid, m: Pt[]) => { const low = Math.min(...m.map((q) => q.x * s.up.x + q.y * s.up.y)); return (q: Pt) => s.height(q) + stand + Math.max(0, q.x * s.up.x + q.y * s.up.y - low) * Math.tan((s.lean * Math.PI) / 180); };
  const top = Math.max(ridge ?? 0, ...solids.map((s) => Math.max(...s.poly.map((q, i) => s.height(q) + s.parapets[i]), ...s.modules.flatMap((m) => m.map((q) => rowTop(s, m)(q) + thick)))));
  // Seen from the bottom of the plan, and from its right side. `u` runs to the viewer's right, `near` towards the viewer.
  const views = [
    { title: "Tampak depan, dari sisi bawah denah", u: (q: Pt) => q.x, near: (q: Pt) => q.y, toward: { x: 0, y: 1 } },
    { title: "Tampak samping, dari sisi kanan denah", u: (q: Pt) => -q.y, near: (q: Pt) => q.x, toward: { x: 1, y: 0 } },
  ];
  views.forEach(({ title, u, near, toward }, view) => {
    const all = solids.flatMap((s) => s.poly.map(u)), lo = Math.min(...all), W = Math.max(...all) - lo;
    const det = new Detail(p, { x: 21, y: 11 + view * 115, w: 279, h: 113 }, title, { x: -W * 0.08, y: -600, w: W * 1.16, h: top + 1200 },
      ["Dinding bangunan", sloped ? "Atap" : "Atap datar", "Modul surya", ...(hasParapet ? ["Parapet"] : []), ...(ladders.length ? ["Tangga akses"] : [])], { dimsBelow: 2 });
    const at = (q: Pt, z: number): [number, number] => [u(q) - lo, z];
    det.line("TANAH", [-W * 0.08, 0], [W * 1.08, 0]);
    // Far areas first, so a near building covers what stands behind it.
    const depth = (s: Solid) => s.poly.reduce((a, q) => a + near(q), 0) / s.poly.length;
    for (const s of [...solids].sort((a, b) => depth(a) - depth(b))) {
      const parapet = (front: boolean) => s.poly.forEach((a, i) => {
        const b = s.poly[(i + 1) % s.poly.length], tall = s.parapets[i];
        if (!tall || ((near(a) + near(b)) / 2 >= depth(s)) !== front || Math.abs(u(b) - u(a)) < 1) return;
        det.poly("RANGKA", [at(a, s.height(a)), at(b, s.height(b)), at(b, s.height(b) + tall), at(a, s.height(a) + tall)], "#fff");
      });
      parapet(false);
      det.poly("RANGKA", hull(s.poly.flatMap((q) => [at(q, 0), at(q, s.height(q))])), "#fff");
      const lo2 = Math.min(...s.poly.map(u)) - lo, hi = Math.max(...s.poly.map(u)) - lo;
      det.line("SEGMEN", [lo2, H], [hi, H]);
      // A slope that runs away from the viewer is hidden behind its own ridge, and so are its modules.
      if (!((s.tilt ?? 0) > 0.5 && s.up.x * toward.x + s.up.y * toward.y > 0.05)) {
        for (const m of [...s.modules].sort((a, b) => near(a[0]) - near(b[0]))) { const z = rowTop(s, m); det.poly("PV_MODUL", hull(m.flatMap((q) => [at(q, z(q)), at(q, z(q) + thick)])), "#fff"); }
      }
      parapet(true);
    }
    // A ridge that does not follow from the slope is drawn where it was entered, dashed, and said in the notes.
    const differs = ridge !== null && Math.abs(ridge - peak) > 100;
    if (differs) { det.line("BELUM_ADA", [0, ridge!], [W, ridge!]); det.note(W / 2, ridge! + 100, `Nok diisi ${mmText(Math.round(ridge!))}`, "m"); }
    if (h.gutterM) { det.line("RANGKA", [0, h.gutterM * 1000], [W * 0.1, h.gutterM * 1000]); det.note(W * 0.11, h.gutterM * 1000 - 250, `Talang ${mmText(Math.round(h.gutterM * 1000))}`); }
    for (const q of ladders) { const x = u(q) - lo; for (const dx of [-200, 200]) det.line("RANGKA", [x + dx, 0], [x + dx, H + 1000]); for (let y = 300; y < H; y += 300) det.line("RANGKA", [x - 200, y], [x + 200, y]); }
    det.item(W * 0.5, H * 0.4); det.item(W * 0.8, sloped ? (H + peak) / 2 : H);
    const module = solids.flatMap((s) => s.modules.map((m) => ({ m, z: rowTop(s, m) })))[0];
    det.item(module ? u(module.m[0]) - lo : W * 0.6, module ? module.z(module.m[0]) : H);
    if (hasParapet) { const s = solids.find((x) => x.parapets.some(Boolean))!, i = s.parapets.findIndex(Boolean); det.item(u(s.poly[i]) - lo + 200, s.height(s.poly[i]) + s.parapets[i] / 2); }
    if (ladders.length) det.item(u(ladders[0]) - lo, H * 0.7);
    det.dimX(0, W, 0, num(Math.round(W)));
    det.dimY(0, H, 0, `tinggi lisplang ${mmText(Math.round(H))}`);
    if (peak - H > 100) det.dimY(0, peak, 0, `puncak ${mmText(Math.round(peak))}`, 1);
    det.end();
  });
  // A flat roof has no ridge, so its height is not asked for. A slope nobody entered is not drawn as flat without saying so.
  const unknown = solids.filter((s) => s.tilt === null).map((s) => s.name), flatButRidge = !sloped && ridge !== null && ridge - H > 100;
  const missing: Gap[] = [...(unknown.length ? [{ text: `Kemiringan atap ${unknown.join(", ")}`, to: "layout" as const }] : []), ...(flatButRidge ? [{ text: "Kemiringan atap: atap tercatat datar, padahal tinggi nok diisi", to: "layout" as const }] : [])];
  strip(p, [
    "Dinding digambar mengikuti garis atap di layout; jendela dan pintu tidak digambar.",
    ...(sloped ? ["Tiap bidang atap naik dari tinggi lisplang menurut kemiringan dan arahnya di layout."] : []),
    ...(unknown.length ? [`Kemiringan ${unknown.join(", ")} belum diisi, digambar datar. Jangan dipakai sebagai bentuk atap.`] : []),
    ...(ridge !== null && Math.abs(ridge - peak) > 100 ? [`Tinggi nok diisi ${mmText(Math.round(ridge))}; dari kemiringan atap ${mmText(Math.round(peak))}. Periksa salah satunya.`] : []),
    source("Sumber data", d.site.frameSource)], missing);
  return sheet("elevations", "PV-011", "Tampak bangunan", p, missing);
}
