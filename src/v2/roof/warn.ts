// The checks of the roof screen in the project's list of things to fix.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { planOf } from "../drawings";
import type { Warning } from "../warnings";
import { findings, rulesOf } from "./rules";

export function ruleWarnings(layout: SavedLayout | null, d: StudioDesign): Warning[] {
  const supports = rulesOf(layout).padEdgeM ? planOf(d, layout)?.supports ?? [] : [];
  return findings(layout, supports).map((f) => ({ id: `rule-${f.code}`, level: "limit", name: "Jarak dan jalur atap", title: "Jalur dan jarak tepi", body: f.text, action: { label: "Buka Layout", to: "layout" } }));
}
