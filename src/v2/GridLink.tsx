// What the grid study says about the screen somebody is on, and the way there. Same calculation, nothing stored.
import { useMemo } from "react";
import { num } from "./format";
import { study } from "./grid/study";
import { worst } from "./grid/suggest";
import { V_MAX_PCT, V_MIN_PCT } from "./grid/limits";
import { VERDICT, atMost, within, worstOf } from "./grid/verdict";
import type { ModuleId } from "./steps";
import { Row, Section } from "./ui";
import type { StudioData } from "./useStudioData";

const tone = (v: keyof typeof VERDICT) => (v === "gagal" ? "error" as const : v === "belum" ? "muted" as const : undefined);

export default function GridLink({ data, go, about }: { data: StudioData; go: (m: ModuleId) => void; about: "flow" | "short" }) {
  const s = useMemo(() => study({ design: data.design, load: data.load }), [data.design, data.load]);
  if (!s) return null;
  const done = s.cases.every((c) => c.flow), w = done ? worst(s) : null;
  const icu = worstOf(s.net.nodes.filter((n) => n.kind === "main" || n.kind === "acdb").map((n) => atMost(s.sc?.get(n.id)?.ik3, n.icuKa, s.scComplete)));
  const panel = s.sc?.get("acdb-0")?.ik3;
  return (
    <Section title="Dari Kajian PLN">
      {about === "flow" ? <>
        <Row label="Tegangan" value={w ? `${num(w.vMin, 1)} sampai ${num(w.vMax, 1)} %` : VERDICT.belum} tone={tone(w ? within(w.vMax, V_MIN_PCT, V_MAX_PCT) : "belum")} />
        <Row label="Kabel terberat" value={w ? `${num(w.cable, 0)} %` : VERDICT.belum} tone={tone(atMost(w?.cable, 100))} />
      </> : <>
        <Row label="Hubung singkat di ACDB" value={panel ? `${s.scComplete ? "" : "≥ "}${num(panel, 1)} kA` : VERDICT.belum} tone={panel ? undefined : "muted"} />
        <Row label="Icu pemutus" value={VERDICT[icu]} tone={tone(icu)} />
      </>}
      <button type="button" className="s2-link" onClick={() => go("kajian")}>Buka Kajian PLN</button>
    </Section>
  );
}
