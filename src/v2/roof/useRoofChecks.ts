// What the roof canvas marks: rule breaks, and the ballast bases. Left alone while something is being dragged.
import { useMemo, useRef } from "react";
import type { SavedLayout } from "../../engine/layoutStore";
import { deriveDesign } from "../design";
import { planOf } from "../drawings";
import { ballastOf, ballastPlan, type Base } from "./ballast";
import { findings, rulesOf } from "./rules";

export function useRoofChecks(layout: SavedLayout, dragging: boolean) {
  const last = useRef<{ supports: Array<{ x: number; y: number }>; bases: Base[]; flagged: Array<{ x: number; y: number; w: number; h: number; rot?: number }> }>({ supports: [], bases: [], flagged: [] });
  const l = layout as any, ground = l.settings?.system === "Ground-mounted";
  return useMemo(() => {
    if (dragging) return last.current;
    const need = !ground && (ballastOf(layout) || rulesOf(layout).padEdgeM);
    const supports = need ? planOf(deriveDesign(layout, null), layout)?.supports ?? [] : [];
    const bases = ground ? [] : ballastPlan(layout, supports)?.bases ?? [];
    return (last.current = { supports, bases, flagged: findings(layout, supports).flatMap((f) => f.boxes) });
  }, [dragging, l.segments, l.walkways, l.roofLines, l.settings, ground]);
}
