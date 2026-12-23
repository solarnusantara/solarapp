// Fixing the proposed places of inverters and AC panel, so they stay put when the layout changes.
import type { SavedLayout } from "../../engine/layoutStore";
import type { ElectricalDesignConfig } from "../../electricalEngine";
import type { StudioDesign } from "../design";

export type Pins = Pick<ElectricalDesignConfig, "inverterPins" | "mdpPin">;
export const proposePins = (d: StudioDesign): Pins | null => (d.solution && d.panels.length ? { inverterPins: d.solution.inverterPins.map((p) => ({ ...p, userDragged: true })), mdpPin: { ...d.solution.mdpPin, userDragged: true } } : null);
export const withPins = (layout: SavedLayout, pins: Pins): SavedLayout => ({ ...layout, electricalConfig: { ...(layout as any).electricalConfig, ...pins } } as SavedLayout);
/** Nobody placed all of it yet. */
export const unplaced = (d: StudioDesign): boolean => !!d.solution && !d.solution.placed;
