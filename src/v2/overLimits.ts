// Everything a screen marks as past a limit, for the project's one list. It reads the same functions as those screens,
// so the red number at the bottom cannot say less than they do. One entry per screen; the entry names what is over.
import type { SavedLayout } from "../engine/layoutStore";
import { cableList, trayLegs } from "./cad/cables";
import type { StudioDesign } from "./design";
import { batteryFeeder, inverterRows, protection, type ProtectionRow } from "./electrical";
import { num } from "./format";
import { studyOf } from "./grid/study";
import { deadLoad, loadFindings } from "./roof/deadLoad";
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
    if (!said.size) add("mppt", "Isi MPPT", rows.filter((r) => r.mppt.some((m) => m.check === "error")).map((r) => `${r.label}: MPPT ${r.mppt.filter((m) => m.check === "error").map((m) => m.mppt).join(", ")}.`), { label: "Periksa string", to: "string" });
    const cable: string[] = [], legs = trayLegs(d, layout, cableList(d, rows)).filter((t) => t.dc + t.ac + t.pe > 0 && (t.check === "error" || t.check === "warn")), feeder = batteryFeeder(d, rows);
    for (const r of rows) {
      if (r.dcCheck === "error") cable.push(`Kabel string ke ${r.label}: arus melebihi KHA.`);
      else if (r.dcCheck === "warn" && !said.has("vdrop")) cable.push(`Kabel string ke ${r.label}: drop ${num(r.dcDropPct, 2)} %.`);
      if (r.acCheck === "error") cable.push(`Kabel AC ${r.label}: 1,25 × Ib melebihi KHA.`);
      else if (r.acCheck === "warn" && !said.has("vdrop")) cable.push(`Kabel AC ${r.label}: drop ${num(r.acDropPct, 2)} %.`);
    }
    if (feeder && !feeder.cable) cable.push("Baterai ke ACDB: belum ada kabel yang cukup.");
    cable.push(...legs.map((t) => `Tray ${t.name} terisi ${num(t.fillPct!)} %.`));
    add("cable", "Kabel", cable, { label: "Buka Kabel", to: "cable" });
    add("protection", "Proteksi", rows.flatMap((_, i) => { const p = protection(d, rows, i); return p ? [...p.dc, ...p.ac, ...p.earth].filter(rowOver).map((r) => `${r.item}: ${r.rule}.`) : []; }), { label: "Buka Proteksi", to: "protection" });
    const study = studyOf(d, layout);
    add("grid", "Kajian PLN", study ? [...study.findings.map((f) => `${f.text}.`), ...(study.harm?.over ? [`Harmonisa: ${num(study.harm.over)} nilai di atas batas.`] : [])] : [], { label: "Buka Kajian PLN", to: "kajian" });
  }
  if (d.modules) add("structure", "Kekuatan atap", [...loadFindings(deadLoad(d, layout)).filter((f) => f.status === "fail").map((f) => f.detail), ...strengthFails(strength(d, layout))], { label: "Buka Beban struktur", to: "structure" });
  return out;
}
