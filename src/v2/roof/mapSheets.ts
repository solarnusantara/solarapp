// The strength map and the fire access plan as sheets. Each appears once the project has data for it. They are
// read in black and white too: every class has its percentage or a mark, not only a fill.
import { spotKey } from "./model3d";
import type { SavedLayout } from "../../engine/layoutStore";
type Draft = { id: string; no: string; title: string; type: string; scale: number | null; missing: Gap[]; pen: Pen };
import { FRAME, type Sign } from "../cad/frame";
import { MIN_TEXT, Pen, tightW } from "../cad/pen";
import type { PlanKind } from "../cad/plan";
import type { StudioDesign } from "../design";
import { hatched, type Plan } from "../drawings";
import { num } from "../format";
import { PIN_KINDS } from "../pins";
import type { SheetTable } from "../sheets";
import type { Gap } from "../siteData";
import { zoneInputs } from "../roofZones.data";
import { NOT_APPROVAL, fireExtra, fireReport, type FireFinding, RULE_NAME, sourceOf } from "./fire";
import { strengthClass } from "./mapClass";
import { rulesOf } from "./rules";
import { COMBO, ZONE_NAME, percent, strength, type CheckKind } from "./strength";
import { signOff } from "./zoneCheck";

interface PlanSheet { id: string; no: string; title: string; kind: PlanKind; table?: SheetTable | null; signs: Sign[]; notes: string[]; missing: Gap[] }
interface Args { d: StudioDesign; layout: SavedLayout | null; plan: Plan; planSheet: (o: PlanSheet) => void; drafts: Draft[]; base: Sign[] }

/** Light to dark, so the classes still differ on a photocopy. */
const FILL = ["#e3f4e3", "#fdeea0", "#f7b977", "#f08080", "#ffffff"];
const penOf = (drafts: Draft[], id: string) => drafts.find((q) => q.id === id)!.pen;

export function mapSheets(a: Args) {
  if (a.d.ground || !a.layout) return;
  strengthSheet(a);
  fireSheet(a);
}

function strengthSheet({ d, layout, plan, planSheet, drafts, base }: Args) {
  const z = zoneInputs(layout);
  if (!(z.ballastKg || z.clampUpliftN !== null || Object.keys(z.coef).length)) return;
  const s = strength(d, layout), signed = signOff(d, layout);
  const cell = (r: (typeof s.rows)[number], k: CheckKind) => (r.worst[k] ? percent(r.worst[k]!.ratio) : "-");
  planSheet({
    id: "strength", no: "ST-003", title: "Peta kekuatan atap", kind: "load", signs: base,
    table: { title: "Pemakaian kapasitas terberat per zona", widths: [0.06, 0.09, 0.07, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.18], head: ["Blok", "Zona", "Modul", "Hisap klem", "Geser klem", "Pemberat", "Beban mati", "Angin tekan", "Gording", "Hasil"], notes: [],
      rows: s.rows.map((r) => [r.label, ZONE_NAME[r.zone], num(r.modules), cell(r, "uplift"), cell(r, "shear"), cell(r, "ballast"), cell(r, "dead"), cell(r, "down"), cell(r, "purlin"), r.over ? `${num(r.over)} lewat` : r.missing ? "data kurang" : s.rail.some((x) => x.startsWith(`Blok ${r.label}:`)) ? "rel gagal" : "di bawah kapasitas"]) },
    notes: [
      "Angka pada modul: pemakaian cek terberatnya (kebutuhan dibagi kapasitas). Di atas 100% diarsir silang. Tanda ? berarti data kurang, bukan lolos. Modul yang terlalu kecil untuk angka hanya diberi warna dan arsir; angka terberatnya ada di tabel.",
      `Kecepatan angin rancangan ${s.design === null ? "belum diisi" : `${num(s.design, 1)} m/s`}. Tekanan menurut SNI 1727:2020, koefisien dari: ${z.coefSource.trim() || "belum dicatat"}.`,
      z.clampBasis ? `Kapasitas klem ${z.clampBasis === "izin" ? "izin" : "tereduksi"}, dibandingkan dengan kombinasi ${COMBO[z.clampBasis].name}.` : "Jenis kapasitas klem belum dinyatakan.",
      ...s.notes,
      ...s.rail.map((x) => `GAGAL, susunan rel: ${x}`),
      signed?.valid ? `Disetujui ahli struktur ${signed.signed.name} (${signed.signed.reg}), ${signed.signed.date}.` : "Belum disetujui ahli struktur.",
    ],
    missing: s.gaps.map((g) => ({ text: g.text, to: g.to })),
  });
  const p = penOf(drafts, "strength"), at = new Map(d.panels.map((m, i) => [spotKey(m), plan.modules[i]]));
  s.modules.forEach((m) => {
    const b = at.get(spotKey(m.box));
    if (!b) return;
    const c = strengthClass(m);
    p.mBox("PV_MODUL", b, FILL[c]);
    if (c === 3) hatched(p, b);
    const wide = Math.abs(p.X(b.x + b.w) - p.X(b.x)), tall = Math.abs(p.Y(b.y + b.h) - p.Y(b.y)), label = m.state === "missing" || m.ratio === null ? "?" : percent(m.ratio);
    // Across the module, or up it when it is narrow. A number that fits neither way is left to the fill and the table.
    const need = tightW(label, MIN_TEXT), mx = p.X(b.x + b.w / 2), my = p.Y(b.y + b.h / 2), high = MIN_TEXT * 0.35;
    if (need <= wide && MIN_TEXT <= tall) p.text(mx, my + high, label, { a: "m", clear: c === 3 });
    else if (need <= tall && MIN_TEXT <= wide) p.text(mx + high, my, label, { a: "m", rot: -90, clear: c === 3 });
  });
}

function fireSheet({ d, layout, plan, planSheet, drafts, base }: Args) {
  const r = rulesOf(layout);
  if (!Object.keys(r).some((k) => k !== "waived")) return;
  const findings = fireReport(layout, d, fireExtra(d, plan));
  // Each number with its own source, numbered so one source is written once.
  const used = (Object.keys(RULE_NAME) as Array<keyof typeof RULE_NAME>).filter((k) => r[k] !== undefined), from = [...new Set(used.map((k) => sourceOf(r, k) ?? "belum ditulis"))];
  const pins = plan.pins.filter((q) => q.kind === "access" || q.kind === "isolator"), access = pins.filter((q) => q.kind === "access");
  const far = pins.filter((q) => q.kind === "isolator").map((q) => (access.length ? `Pemutus ${q.tag ?? ""} ${num(Math.min(...access.map((e) => Math.hypot(e.x - q.x, e.y - q.y))) / 1000, 1)} m dari akses naik.` : "Akses naik belum ditandai.")).slice(0, 6);
  planSheet({
    id: "fire", no: "PV-012", title: "Rencana akses pemadam", kind: "load",
    signs: [...base, { l: "JALUR_JALAN", as: "box", t: "Jalur jalan dan akses" }, { l: "PENGHALANG", as: "cross", t: "Modul dalam temuan" }, { l: "DINDING_API", t: "Dinding api atau sambungan muai" }],
    notes: [
      `Angka yang dipakai: ${used.map((k) => `${RULE_NAME[k]} ${num(r[k]!, 2)} ${k === "parapetSafeMm" ? "mm" : "m"} [${from.indexOf(sourceOf(r, k) ?? "belum ditulis") + 1}]`).join(", ") || "belum ada"}.`,
      ...from.map((x, i) => `Sumber [${i + 1}]: ${x}.`),
      ...far, ...Object.entries(r.waived ?? {}).map(([id, why]) => `Pengecualian ${layout!.segments?.find((s) => s.id === id)?.name ?? id}: ${why}.`),
      "Nomor pada denah sama dengan daftar temuan di lembar berikutnya.", NOT_APPROVAL,
    ],
    missing: findings.filter((f) => f.level === "missing").map((f) => ({ text: f.what, to: f.go?.to ?? "layout" })),
  });
  const p = penOf(drafts, "fire");
  for (const l of plan.kit) if (l.kind === "firewall") p.mLine("DINDING_API", l.points);
  const marks: Array<{ x: number; y: number }> = [];
  findings.forEach((f, n) => {
    if (!f.boxes.length) return;
    if (f.level === "fail") for (const b of f.boxes) { p.mBox("PENGHALANG", b); hatched(p, b); }
    // Two findings on the same module: the number moves to a free module of its own, or else beside the first one.
    const spots = f.boxes.map((b) => ({ x: p.X(b.x + b.w / 2), y: p.Y(b.y + b.h / 2) })), free = (q: { x: number; y: number }) => marks.every((m) => Math.hypot(m.x - q.x, m.y - q.y) > 4.6);
    let at = spots.find(free) ?? spots[0];
    while (!free(at)) at = { x: at.x + 4.7, y: at.y };
    marks.push(at);
    const { x, y } = at;
    p.circle("TEKS", x, y, 2.2, "#fff"); p.text(x, y + 0.7, String(n + 1), { h: 2, a: "m", b: true });
  });
  for (const q of pins) { const x = p.X(q.x), y = p.Y(q.y); p.box("INVERTER", x - 1.5, y - 1.5, 3, 3, "#fff"); p.text(x + 2.2, y + 0.7, `${PIN_KINDS[q.kind].label}${q.tag ? ` ${q.tag}` : ""}`, { h: 1.8, b: true, clear: true }); }
  findingPages(findings, drafts);
}

const LEVEL: Record<FireFinding["level"], string> = { fail: "LANGGAR", missing: "BELUM ADA DATA", info: "CATATAN" };
function findingPages(list: FireFinding[], drafts: Draft[]) {
  let p = new Pen(), y = 0, page = 1;
  const open = () => {
    p = new Pen(); page++;
    p.text(FRAME.x0 + 4, FRAME.y0 + 7, "DAFTAR TEMUAN KEBAKARAN", { h: 3, b: true });
    y = FRAME.y0 + 14;
    drafts.push({ id: `fire-${page}`, no: `PV-012-${page}`, title: "Temuan akses pemadam", type: "Daftar", scale: null, missing: [], pen: p });
  };
  open();
  list.forEach((f, i) => {
    if (y > 225) open();
    p.text(FRAME.x0 + 4, y, `${i + 1}. ${LEVEL[f.level]}`, { h: 2, b: true });
    y = p.lines(FRAME.x0 + 42, y, 330, f.what, 2);
    y = p.lines(FRAME.x0 + 42, y, 330, `${f.rule}. ${f.fix}`, 1.7) + 2;
  });
  p.text(FRAME.x0 + 4, y + 3, NOT_APPROVAL, { h: 2.2, b: true });
}
