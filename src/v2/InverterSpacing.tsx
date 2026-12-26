// On the String screen: whether the inverters have the free room their maker asks for, and where to say how much that is.
import { inverterPitchMm, tightInverters, tightText } from "./cad/spacing";
import type { ModuleId } from "./steps";
import { Section } from "./ui";
import type { StudioData } from "./useStudioData";

export default function InverterSpacing({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const d = data.design, tight = tightInverters(d), known = inverterPitchMm(d) !== null;
  return (
    <Section title="Ruang bebas inverter" end={<button type="button" className="s2-link" onClick={() => go("site")}>{known ? "Ubah" : "Isi"}</button>}>
      {tight.length ? <><p className="s2-note is-warn" role="status">{tightText(d, tight)}.</p><button type="button" className="s2-btn is-wide" onClick={() => go("layout")}>Geser inverter di Layout</button></>
        : <p className="s2-note">{known ? "Tidak ada yang bertumpuk di denah. Tampak depannya di lembar CV-001." : "Isi ruang bebas dari manual inverter supaya jaraknya diperiksa."}</p>}
    </Section>
  );
}
