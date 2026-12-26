import { useMemo } from "react";
import type { CableList } from "./cad/cables";
import { num } from "./format";
import { conduitText, conduits, sourceText, trayProposal } from "./raceway";
import { Row } from "./ui";
import type { StudioData } from "./useStudioData";

/** What the fill limits ask for, under the tray stretches. */
export default function RacewayRows({ data, list }: { data: StudioData; list: CableList }) {
  const site = data.design.site, tray = useMemo(() => trayProposal(data.design, data.layout, list), [data.design, data.layout, list]), pipes = useMemo(() => conduits(site, list), [site, list]);
  return (
    <>
      {tray && <Row label="Lebar tray paling sedikit" value={`${num(tray.needMm)} mm${tray.pickMm !== null ? `, pakai ${num(tray.pickMm)} mm` : ""}`} />}
      {site.trayFillPct !== undefined && <p className="s2-note">Batas isi tray {num(site.trayFillPct)} %, {sourceText(site.trayFillSource)}.</p>}
      {pipes.map((c) => <p key={c.side} className="s2-note">{conduitText(c, site)}.</p>)}
      {site.conduitFillPct !== undefined && <p className="s2-note">Batas isi konduit {num(site.conduitFillPct)} %, {sourceText(site.conduitFillSource)}.</p>}
    </>
  );
}
