// The three maps of the roof, and how another screen asks the layout or the 3D view to open on one of them.
export type MapKind = "sun" | "strength" | "fire";
export const MAPS: ReadonlyArray<readonly [MapKind, string]> = [["sun", "Peta bayangan"], ["strength", "Kekuatan atap"], ["fire", "Risiko kebakaran"]];

let wanted: MapKind | null = null;
export const openMap = (kind: MapKind) => { wanted = kind; window.dispatchEvent(new CustomEvent("s2-map", { detail: kind })); };
/** The map somebody asked for before this screen was drawn; asked once. */
export const takeMap = (): MapKind | null => { const k = wanted; if (k) setTimeout(() => { wanted = null; }); return k; };
