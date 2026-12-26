// On the String screen: whether the inverters have the free room their maker asks for, and where to say how much that is.
import { spacingProblems, spacingText } from "./cad/spacing";
import type { ModuleId } from "./steps";
import { Fold } from "./ui";
import type { StudioData } from "./useStudioData";

export default function InverterSpacing({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const d = data.design, tight = spacingProblems(d), known = d.site.invSideMm !== undefined;
  return (
    <Fold title="Ruang bebas inverter" alert={tight.length > 0} state={tight.length ? "terlalu dekat" : known ? "tidak bertumpuk" : "belum diisi"}>
      {tight.length ? <><p className="s2-note is-warn" role="status">{spacingText(tight)}.</p><button type="button" className="s2-btn is-wide" onClick={() => go("layout")}>Geser inverter di Layout</button></>
        : <p className="s2-note">{known ? "Tidak ada yang bertumpuk di denah. Tampak depannya di lembar CV-001." : "Isi ruang bebas dari manual inverter supaya jaraknya diperiksa."}</p>}
      <button type="button" className="s2-link" onClick={() => go("site")}>{known ? "Ubah ruang bebas" : "Isi ruang bebas"}</button>
    </Fold>
  );
}
