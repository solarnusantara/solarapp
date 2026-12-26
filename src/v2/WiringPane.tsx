// What the roof plan adds to the electrical screens: where the inverters stand and how cold and hot the roof gets.
import type { ElectricalDesignConfig, ElectricalSolution } from "../electricalEngine";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { reveal } from "./reveal";
import type { ModuleId } from "./steps";
import { Row, Section } from "./ui";

export default function WiringPane({ solution: s, config, moved, onChange, onReset, onTray, go }: {
  solution: ElectricalSolution; config: ElectricalDesignConfig; /** Somebody placed an inverter or the panel by hand. */ moved: boolean;
  onChange: (p: Partial<ElectricalDesignConfig>) => void; onReset: () => void; onTray: () => void; go: (m: ModuleId) => void;
}) {
  const to = (m: ModuleId, at: string) => { go(m); void reveal({ at }); };
  return (
    <>
      <Section title="Inverter dan kabel">
        <Row label="Inverter" value={s.inverterSummaryLabel} />
        <Row label="Kabel string" value={s.stringCable.label} />
        <Row label="Kabel AC" value={s.acCable.label} />
        <button type="button" className="s2-btn is-wide" onClick={() => to("string", "Pilihan inverter")}>Ganti inverter</button>
        <button type="button" className="s2-btn is-wide" onClick={() => to("cable", "Penampang kabel string")}>Ganti kabel</button>
        <button type="button" className="s2-btn is-wide" onClick={onTray}>Gambar tray kabel</button>
      </Section>
      <Section title="Letak di atap">
        <p className="s2-note">Seret kotak INV dan ACDB di gambar. Panjang kabel dan drop tegangan ikut dihitung ulang.</p>
        {moved && <button type="button" className="s2-btn is-wide" onClick={onReset}>Kembalikan ke letak otomatis</button>}
      </Section>
      <Section title="Suhu untuk tegangan string">
        <NumberField label="Udara paling dingin" unit="°C" min={-20} max={40} value={s.tMinC} onCommit={(tMinC) => onChange({ tMinC })} />
        <NumberField label="Sel paling panas" unit="°C" min={40} max={95} value={config.tMaxCellC ?? 65} onCommit={(tMaxCellC) => onChange({ tMaxCellC })} />
        <p className="s2-note">Voc dihitung di suhu paling dingin: {num(s.stringVocColdV, 1)} V, batas inverter {num(s.inverter.maxDcVoltageV)} V.</p>
      </Section>
    </>
  );
}
