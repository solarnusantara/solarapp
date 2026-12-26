// The sheets of the roof extras. Each appears only when the project has the thing it draws.
import type { SavedLayout } from "../../engine/layoutStore";
import { sheet, source, strip, APPROVAL, type Draft } from "../cad/details";
import { Detail, mmText } from "../cad/detailKit";
import { Pen } from "../cad/pen";
import type { StudioDesign } from "../design";
import type { Plan } from "../drawings";
import { num } from "../format";
import type { Gap } from "../siteData";
import { ZONE_LABEL, ballastPlan, type BallastPlan, type Zone } from "./ballast";
import { LADDER_TYPES, climbM, ladderOf, laddersOf } from "./ladder";
import { FOOTING, MEMBERS, engineerOf, membersOf } from "./members";

const AREA = { x: 24, y: 14, w: 272, h: 222 };

function ballastSheet(plan: Plan, b: BallastPlan): Draft {
  // With a mat, the plan gives up the bottom of the sheet to the section through one base.
  const p = new Pen(), view = plan.view, k = Math.min(AREA.w / view.w, (b.pad ? AREA.h - 70 : AREA.h) / view.h);
  const at = (q: { x: number; y: number }) => ({ x: AREA.x + (q.x - view.x) * k, y: AREA.y + (q.y - view.y) * k });
  for (const block of plan.blocks) if (block.outline.length > 2) p.shape("SEGMEN", block.outline.map(at));
  for (const m of plan.modules) p.shape("PV_MODUL", [{ x: m.x, y: m.y }, { x: m.x + m.w, y: m.y }, { x: m.x + m.w, y: m.y + m.h }, { x: m.x, y: m.y + m.h }].map(at));
  // Numbers beside the bases only while they can be read; otherwise the zone is told by the mark and its number by the legend.
  const gap = b.bases.reduce((min, q, i) => (i ? Math.min(min, Math.hypot(q.x - b.bases[i - 1].x, q.y - b.bases[i - 1].y) || min) : min), Infinity) * k;
  const numbered = gap >= 3.5 && b.bases.length <= 600;
  for (const q of b.bases) {
    const { x, y } = at(q);
    if (q.zone === "corner") p.box("FONDASI", x - 0.8, y - 0.8, 1.6, 1.6, "#000");
    else if (q.zone === "edge") p.box("FONDASI", x - 0.8, y - 0.8, 1.6, 1.6, "#999");
    else p.circle("FONDASI", x, y, 0.7, "#fff");
    if (numbered) p.text(x + 1.1, y - 0.6, q.blocks === null ? "?" : String(q.blocks), { h: 1.6, l: "FONDASI" });
  }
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
  strip(p, [
    "Kotak hitam: alas di sudut atap. Kotak abu: di tepi. Lingkaran: di tengah." + (numbered ? " Angka: jumlah blok di alas itu." : ""),
    ...zones.map(({ z, own }) => `${ZONE_LABEL[z]}: ${num(own.length)} alas × ${own[0].blocks === null ? "belum ada" : num(own[0].blocks)} blok${own[0].blocks === null ? "" : ` = ${num(own.length * own[0].blocks)}`}.`),
    `Jumlah ${num(b.bases.length)} alas, ${b.blocks === null ? "jumlah blok belum lengkap" : `${num(b.blocks)} blok${b.kg ? `, ${num(b.blocks * b.kg)} kg` : ""}`}.`,
    ...(b.pad ? [`Di bawah tiap alas: ${b.pad}. Jangan menutup jalur air.`] : []),
    APPROVAL,
  ], missing);
  return sheet("ballast", "PV-008", "Denah pemberat", p, missing, "Gambar tata letak");
}

function ladderSheet(layout: SavedLayout | null): Draft {
  const l = ladderOf(layout), climb = climbM(layout), H = climb ? climb * 1000 : 4000, w = l.widthMm ?? 450, rung = l.rungMm ?? 300, top = l.topMm ?? 1000, p = new Pen();
  const det = new Detail(p, { x: 21, y: 11, w: 189, h: 229 }, "Tampak depan tangga", { x: -700, y: -250, w: w + 1400, h: H + top + 500 },
    [`Tiang tangga, lebar bersih ${mmText(l.widthMm)}`, `Anak tangga, jarak ${mmText(l.rungMm)}`, l.type ? LADDER_TYPES[l.type] : "Jenis pengaman belum dipilih", "Tepi atap"], { dimsBelow: 2 });
  det.line("TANAH", [-700, 0], [w + 700, 0]); det.line("SEGMEN", [-700, H], [w + 700, H]);
  for (const x of [-40, w]) det.rect("RANGKA", x, 0, 40, H + top, "#fff");
  for (let y = rung; y <= H; y += rung) det.line("RANGKA", [0, y], [w, y]);
  if (l.type === "cage") { for (let y = 2200; y <= H + top; y += 900) det.line("SEGMEN", [-300, y], [w + 300, y]); for (const x of [-300, w / 2, w + 300]) det.line("SEGMEN", [x, Math.min(2200, H)], [x, H + top]); }
  if (l.type === "rail") det.rect("INVERTER", w / 2 - 15, 0, 30, H + top, "#fff");
  det.item(-20, H * 0.3); det.item(w / 2, rung * 3); det.item(w / 2, H * 0.7); det.item(w + 500, H);
  det.dimY(0, H, -450, `naik ${mmText(climb ? Math.round(H) : null)}`); det.dimY(H, H + top, -450, `di atas atap ${mmText(l.topMm)}`); det.dimX(0, w, -150, mmText(l.widthMm));
  det.end();
  const missing: Gap[] = [...(l.type ? [] : [{ text: "Jenis tangga", to: "layout" as const }]), ...(climb ? [] : [{ text: "Tinggi naik tangga atau tinggi lisplang, dari survey", to: "layout" as const }]), ...(l.widthMm && l.rungMm && l.topMm ? [] : [{ text: "Lebar, jarak anak tangga dan tinggi di atas atap, dari pembuat tangga", to: "layout" as const }])];
  strip(p, [`${num(laddersOf(layout).length)} tangga, letaknya di PV-001 bertanda TG.`, "Ukuran dan angkur mengikuti gambar pembuat tangga."], missing);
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
  let y = 172;
  for (const [k, label] of Object.entries(MEMBERS) as Array<[keyof typeof MEMBERS, string]>) { p.text(26, y, label, { h: 2.4, b: true }); p.text(80, y, m[k] ?? "belum ada", { h: 2.4 }); y += 6; }
  p.text(26, y + 2, `Ahli struktur: ${who.name || "nama belum diisi"}${who.no ? `, ${who.no}` : ""}`, { h: 2.8, b: true });
  const missing: Gap[] = [...(Object.keys(MEMBERS) as Array<keyof typeof MEMBERS>).filter((k) => !m[k] && (k !== "footing" && k !== "anchor" && k !== "column" ? d.ground : true)).map((k) => ({ text: `${MEMBERS[k]}, dari ahli struktur`, to: "mounting" as const })),
    ...(Object.keys(FOOTING) as Array<keyof typeof FOOTING>).filter((k) => !m[k]).map((k) => ({ text: `${FOOTING[k]}, dari ahli struktur`, to: "mounting" as const })), ...(who.name ? [] : [{ text: "Nama ahli struktur", to: "mounting" as const }])];
  strip(p, ["Profil, fondasi dan sambungan diisi dari hitungan ahli struktur; gambar ini tidak menghitungnya.", source("Sumber data", m.source), APPROVAL], missing);
  return sheet("members", "PV-010", "Rangka dan fondasi", p, missing);
}

export function extraSheets(d: StudioDesign, layout: SavedLayout | null, plan: Plan): Draft[] {
  const ballast = d.ground ? null : ballastPlan(layout, plan.supports);
  return [...(ballast ? [ballastSheet(plan, ballast)] : []), ...(laddersOf(layout).length ? [ladderSheet(layout)] : []), ...(membersOf(layout) ? [memberSheet(d, layout)] : [])];
}
