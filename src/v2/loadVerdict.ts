// The one sentence on whether the roof takes the array, for Beban struktur and Struktur dan mounting alike.
// It reads the strength check and the dead load only, so it cannot disagree with their tables. Unknown is never a pass.
import type { SavedLayout } from "../engine/layoutStore";
import type { StudioDesign } from "./design";
import { num } from "./format";
import { roofFindings } from "./roof/deadLoad";
import { strength, type Gap } from "./roof/strength";

export interface LoadVerdict { tone: "ok" | "warn" | "error"; text: string; gaps: Gap[] }
/** What only the structural engineer or the maker of the part can give; the rest the user can fill in. */
const FROM_OTHERS = new Set(["coef", "coefOrder", "edgeSmall", "clamp", "clampBasis", "capacity", "capScope", "windDown", "capSource", "friction", "blockKg", "seismic"]);
export const splitGaps = (gaps: Gap[]) => [
  { title: "Dari ahli struktur atau pemasok", items: gaps.filter((g) => FROM_OTHERS.has(g.key)) },
  { title: "Bisa Anda isi", items: gaps.filter((g) => !FROM_OTHERS.has(g.key)) },
].filter((x) => x.items.length);

export function loadVerdict(d: StudioDesign, layout: SavedLayout | null): LoadVerdict {
  const found = strength(d, layout), findings = roofFindings(d, layout), gaps = found.gaps;
  const over = [
    ...(found.over ? [`${num(found.over)} modul melewati batas`] : []),
    ...(findings.some((f) => f.status === "fail") ? ["beban mati melewati kapasitas atap"] : []),
    ...(found.rail.length ? ["susunan rel gagal"] : []),
  ];
  const short = gaps.length ? `${num(gaps.length)} data kurang` : "";
  if (over.length) return { tone: "error", gaps, text: `Di luar batas: ${over.join(", ")}.${short ? ` Selain itu ${short}, jadi sisanya belum dinilai.` : ""}` };
  if (d.ground) return { tone: "warn", gaps, text: `Belum bisa dinilai: rangka, tiang dan fondasi belum diperiksa kekuatannya${short ? `, dan ${short}` : ""}.` };
  if (short || found.missing || !found.modules.length || findings.some((f) => f.status === "todo")) return { tone: "warn", gaps, text: short ? `Belum bisa dinilai: ${short}.` : "Belum bisa dinilai." };
  // Loose ballast on a slope or on sheet: within every number, and still not for the user to call strong enough.
  const doubt = findings.filter((f) => f.status === "warn");
  if (doubt.length) return { tone: "warn", gaps, text: `Belum boleh dianggap aman. ${doubt.map((f) => f.detail).join(" ")}` };
  return { tone: "ok", gaps, text: `Cukup kuat menurut pemeriksaan awal: ${num(found.modules.length)} modul di bawah batas, untuk beban dari PLTS.` };
}
