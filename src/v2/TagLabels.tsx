// Labels and cable markers for every code on the single line diagram, printed or as a list for a label maker.
import { useMemo, useState } from "react";
import { Download, Tags } from "lucide-react";
import { cableList } from "./cad/cables";
import { TAG_CSS, tagLabelsHtml, tagList, tagsCsv } from "./cad/tags";
import { download } from "./download";
import type { InverterRow } from "./electrical";
import { num } from "./format";
import { printDocument } from "./print";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

export default function TagLabels({ data, rows }: { data: StudioData; rows: InverterRow[] }) {
  const tags = useMemo(() => tagList(data.design, rows, cableList(data.design, rows)), [data.design, rows]);
  const [what, setWhat] = useState<"all" | "device" | "cable">("all");
  const shown = tags.filter((t) => what === "all" || t.kind === what), count = shown.reduce((a, t) => a + t.copies, 0), name = data.project?.name ?? "Proyek";
  return (
    <Section title="Label dan penanda kabel">
      <label className="s2-field"><span>Yang dicetak</span><select className="s2-select" value={what} onChange={(e) => setWhat(e.target.value as typeof what)}>
        <option value="all">Semua kode</option><option value="device">Label alat saja</option><option value="cable">Penanda kabel saja</option></select></label>
      <button type="button" className="s2-btn is-wide" disabled={!count} onClick={() => printDocument(`Label ${name}`, TAG_CSS, tagLabelsHtml(shown, name))}><Tags size={14} aria-hidden="true" />Cetak {num(count)} label</button>
      <button type="button" className="s2-btn is-wide" disabled={!count} onClick={() => download(`Label-${name.replace(/[^\w-]+/g, "-")}.csv`, tagsCsv(shown), "text/csv;charset=utf-8")}><Download size={14} aria-hidden="true" />Daftar kode, CSV</button>
      <p className="s2-note">Stiker 70 × 37 mm, 24 per lembar A4, skala 100%. Penanda kabel dua per kabel. Label + dan − di konektor string ada di Uji string.</p>
    </Section>
  );
}
