// While something is being dragged on the drawing, the rest of the studio waits: the numbers of a half-finished move
// are of no use, and working them out would make the pointer lag.
let held = false;
const watchers = new Set<() => void>();
export const isHeld = (): boolean => held;
export function hold(on: boolean): void { if (held !== on) { held = on; if (!on) watchers.forEach((f) => f()); } }
export function onRelease(f: () => void): () => void { watchers.add(f); return () => { watchers.delete(f); }; }
