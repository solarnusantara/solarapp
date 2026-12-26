// What was measured on each AC branch of a microinverter plant, and what that says.
import type { SavedLayout } from "../engine/layoutStore";
import type { Project } from "../api";
import { num } from "./format";
import type { Micro } from "./mlpe";
import { esc } from "./print";
import { MIN_INSULATION_MOHM, type State } from "./stringTest";
import { stateWord } from "./stringTestPrint";

export interface BranchReading { pe?: boolean; polarity?: boolean; /** Starts with the grid and stops without it. */ live?: boolean; vac?: number; ins?: number; /** Units the monitoring shows. */ seen?: number; /** Units on the branch when it was tested. */ n?: number; at?: string; by?: string }
export interface BranchResult { no: number; units: number; r: BranchReading; state: State; notes: string[] }

export function branchResults(micro: Micro, layout: SavedLayout | null): BranchResult[] {
  const saved: Record<string, BranchReading> = (layout as any)?.branchTests ?? {};
  return micro.branches.map((b) => {
    const r = saved[b.no] ?? {}, units = b.units.length, fail: string[] = [], check: string[] = [];
    const tested = [r.pe, r.polarity, r.live, r.vac, r.ins, r.seen].filter((v) => v !== undefined).length;
    if (r.pe === false) fail.push("Kontinuitas pembumian tidak lolos.");
    if (r.polarity === false) fail.push("Polaritas atau urutan fasa salah.");
    if (r.live === false) fail.push("Unit tidak padam atau tidak menyala sebagaimana mestinya.");
    if (r.ins !== undefined && r.ins < MIN_INSULATION_MOHM) fail.push(`Tahanan isolasi ${num(r.ins, 2)} MΩ, minimal ${MIN_INSULATION_MOHM} MΩ.`);
    if (r.seen !== undefined && r.seen < units) fail.push(`${num(units - r.seen)} unit belum tampil di monitoring.`);
    if (tested && tested < 6) check.push("Belum semua uji diisi.");
    if (tested && r.n !== undefined && r.n !== units) check.push(`Diuji saat isinya ${r.n} unit, sekarang ${units}. Uji ulang.`);
    return { no: b.no, units, r, state: !tested ? "todo" : fail.length ? "fail" : check.length ? "check" : "ok", notes: [...fail, ...check] };
  });
}

export function branchReportHtml(rows: BranchResult[], project: Project | null): string {
  const yn = (v?: boolean) => (v === undefined ? "-" : v ? "Lolos" : "Tidak"), v = (x: number | undefined, k: number) => (x === undefined ? "-" : num(x, k));
  return `<h1>Hasil uji cabang AC mikroinverter</h1><div>${esc(project?.name)}</div>
  <table><thead><tr>${["Cabang", "Unit", "Pembumian", "Polaritas", "Nyala/padam", "Tegangan V", "Isolasi MΩ", "Di monitoring", "Hasil"].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>
  ${rows.map((x) => `<tr><td>QB${x.no}</td><td class="r">${x.units}</td><td>${yn(x.r.pe)}</td><td>${yn(x.r.polarity)}</td><td>${yn(x.r.live)}</td><td class="r">${v(x.r.vac, 1)}</td><td class="r">${v(x.r.ins, 2)}</td><td class="r">${v(x.r.seen, 0)}</td><td>${esc(stateWord(x.state))}</td></tr>${x.notes.length ? `<tr class="note"><td colspan="9">${esc(x.notes.join(" "))}</td></tr>` : ""}`).join("")}</tbody></table>
  <p class="s">Sisi AC diuji menurut IEC 60364-6, seperti yang diminta IEC 62446-1. Batas tahanan isolasi ${MIN_INSULATION_MOHM} MΩ.</p>
  <div class="sign"><div>Penguji</div><div>Pengawas</div><div>Pemilik</div></div>`;
}
