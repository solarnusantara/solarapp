// Everything a screen marks as past a limit, for the project's one list. It reads the same functions as those screens,
// so the red number at the bottom cannot say less than they do. One entry per screen; the entry names what is over.
import type { SavedLayout } from "../engine/layoutStore";
import { cableList, trayLegs } from "./cad/cables";
import { tooClose } from "./cad/spacing";
import type { StudioDesign } from "./design";
import { batteryFeeder, inverterRows, protection, type ProtectionRow } from "./electrical";
import { num } from "./format";
import { takeoffOf } from "./ground";
import { requirements } from "./grid/require";
import { studyOf } from "./grid/study";
import { missingOf } from "./kajianMissing";
import { joinList } from "./joins";
import { lightning } from "./lightning";
import { loadOf } from "./load";
import { loadVerdict } from "./loadVerdict";
import { mountingInputs } from "./mounting";
import { roofFindings } from "./roof/deadLoad";
import { siteOf } from "./siteData";
import { strength, strengthFails } from "./roof/strength";
import { verdictLevel, type Warning } from "./warnings";

/** A protection row that is past its rule. "warn" there also means "not measured yet", which is not. */
export const rowOver = (r: ProtectionRow): boolean => r.check === "error" || (r.check === "warn" && (r.item.startsWith("SPD DC") || r.item === "Busbar LVMDP"));
const few = (l: string[], n = 4) => { const all = [...new Set(l)]; return all.slice(0, n).join(" ") + (all.length > n ? ` Dan ${num(all.length - n)} lainnya.` : ""); };

export function overLimits(d: StudioDesign, layout: SavedLayout | null): Warning[] {
  const out: Warning[] = [], rows = inverterRows(d);
  const add = (id: string, name: string, lines: string[], action: Warning["action"]) => { if (lines.length) out.push({ id: `over-${id}`, level: "limit", name, title: `${name} di luar batas`, body: few(lines), action }); };
  // String checks have an entry of their own each; what they already say is not said again.
  const said = new Set((d.solution?.validations ?? d.micro?.checks ?? []).filter((v) => v.status !== "pass" && verdictLevel(v) === "limit").map((v) => v.id));

  if (d.solution) {
    // Strings of unequal length on one MPPT have no check of their own; the other causes do, and are named here only when it is silent.
    const spoken = ["voc-cold", "vmp-mppt", "mppt-inputs"].some((id) => said.has(id)), uneven = (m: { longest: number; shortest: number }) => !d.solution!.optimiser && m.longest !== m.shortest;
    add("mppt", "Isi MPPT", rows.flatMap((r) => r.mppt.filter((m) => m.check === "error" && (uneven(m) || !spoken)).map((m) => `${r.label} MPPT ${m.mppt}: ${uneven(m) ? `panjang string tidak sama, ${m.shortest} dan ${m.longest} modul` : "tidak lolos"}.`)), { label: "Periksa string", to: "string" });
    add("spacing", "Ruang bebas inverter", tooClose(d).map((l) => `${l}.`), { label: "Buka String", to: "string", at: "Ruang bebas inverter" });
    const cable: string[] = [], legs = trayLegs(d, layout, cableList(d, rows)).filter((t) => t.dc + t.ac + t.pe > 0 && (t.check === "error" || t.check === "warn")), feeder = batteryFeeder(d, rows);
    for (const r of rows) {
      if (r.dcCheck === "error") cable.push(`Kabel string ke ${r.label}: arus melebihi KHA.`);
      else if (r.dcCheck === "warn" && !said.has("vdrop")) cable.push(`Kabel string ke ${r.label}: drop ${num(r.dcDropPct, 2)} %.`);
      if (r.acCheck === "error") cable.push(`Kabel AC ${r.label}: 1,25 × Ib melebihi KHA.`);
      else if (r.acCheck === "warn" && !said.has("vdrop")) cable.push(`Kabel AC ${r.label}: drop ${num(r.acDropPct, 2)} %.`);
    }
    if (feeder && !feeder.cable) cable.push("Baterai ke ACDB: belum ada kabel yang cukup.");
    cable.push(...joinList(d, rows).filter((j) => !j.out).map((j) => `${j.tag}: arus gabungan ${num(j.iscA, 1)} A melebihi satu kabel string.`));
    cable.push(...legs.map((t) => `Tray ${t.name} terisi ${num(t.fillPct!)} %.`));
    add("cable", "Kabel", cable, { label: "Buka Kabel", to: "cable" });
    add("protection", "Proteksi", rows.flatMap((_, i) => { const p = protection(d, rows, i); return p ? [...p.dc, ...p.ac, ...p.earth].filter(rowOver).map((r) => `${r.item}: ${r.rule}.`) : []; }), { label: "Buka Proteksi", to: "protection" });
    const study = studyOf(d, layout);
    add("grid", "Kajian PLN", study ? [...study.findings.map((f) => `${f.text}.`), ...(study.harm?.over ? [`Harmonisa: ${num(study.harm.over)} nilai di atas batas.`] : [])] : [], { label: "Buka Kajian PLN", to: "kajian" });
  }
  if (!d.modules) return out;
  const flash = lightning(d.site);
  if (flash.state === "close") add("lightning", "Jarak ke penangkal petir", flash.notes, { label: "Buka Proteksi", to: "protection" });
  const roof = roofFindings(d, layout), by = (status: string) => roof.filter((f) => f.status === status).map((f) => f.detail);
  add("structure", "Kekuatan atap", [...by("fail"), ...strengthFails(strength(d, layout))], { label: "Buka Beban struktur", to: "structure" });
  add("slide", "Pemberat di atap miring", by("warn"), { label: "Buka Beban struktur", to: "structure" });
  // The strength check leaves ground arrays out, the rails of their tables included.
  if (d.ground) add("rail", "Susunan gording", takeoffOf(true, d.roofPanels, mountingInputs(layout)).issues.filter((x) => x.level === "fail").map((x) => x.text), { label: "Buka Struktur dan mounting", to: "mounting" });
  return out;
}

/** What two screens still lack, as they count it, so that the project's total is not smaller than theirs. */
export function stillMissing(d: StudioDesign, layout: SavedLayout | null): Warning[] {
  const out: Warning[] = [];
  if (!d.modules) return out;
  const load = loadVerdict(d, layout).gaps.length;
  if (load) out.push({ id: "need-structure", level: "missing", n: load, title: `Beban struktur, ${num(load)} data kurang`, body: "Kekuatan atap belum bisa dinilai.", action: { label: "Buka Beban struktur", to: "structure" } });
  const study = d.solution ? studyOf(d, layout) : null, site = siteOf(layout), hasLoad = !!loadOf(layout);
  const grid = study ? missingOf(requirements(study, site, d.dcKwp ?? 0, hasLoad).filter((r) => r.asked), study, site, hasLoad).length : 0;
  if (grid) out.push({ id: "need-grid", level: "missing", n: grid, title: `Kajian PLN, ${num(grid)} isian kurang`, body: "Diminta PLN untuk kapasitas ini.", action: { label: "Buka Kajian PLN", to: "kajian" } });
  return out;
}
