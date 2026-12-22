// Calculators that need no project. Same components as before, gathered on one screen.
import { useState } from "react";
import BreakerSizing from "../BreakerSizing";
import CableSizing from "../CableSizing";
import InverterConfiguration from "../InverterConfiguration";
import ProtectionGrounding from "../ProtectionGrounding";
import StringCalculator from "../StringCalculator";
import TraySizing from "../TraySizing";

const TOOLS = [
  { id: "string", label: "String", el: StringCalculator },
  { id: "inverter", label: "Inverter", el: InverterConfiguration },
  { id: "cable", label: "Kabel", el: CableSizing },
  { id: "breaker", label: "Breaker", el: BreakerSizing },
  { id: "tray", label: "Cable tray", el: TraySizing },
  { id: "protection", label: "Proteksi dan grounding", el: ProtectionGrounding },
] as const;

export default function Tools({ lang }: { lang: "id" | "en" }) {
  const [id, setId] = useState<(typeof TOOLS)[number]["id"]>("string");
  const El = TOOLS.find((t) => t.id === id)!.el;
  return (
    <div className="s2-tools">
      <nav aria-label="Alat cepat">
        <p>Hitungan sekali pakai. Hasilnya tidak masuk ke proyek.</p>
        {TOOLS.map((t) => <button type="button" key={t.id} aria-current={t.id === id ? "page" : undefined} className={t.id === id ? "is-on" : undefined} onClick={() => setId(t.id)}>{t.label}</button>)}
      </nav>
      <div className="s2-legacy"><El lang={lang} /></div>
    </div>
  );
}
