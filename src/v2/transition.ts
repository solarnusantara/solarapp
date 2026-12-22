import { flushSync } from "react-dom";

/**
 * Runs a state change so that the old view eases out while the new one eases in.
 * Without browser support, or when the person asked for reduced motion, the change is immediate.
 */
export function withTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> } };
  if (!doc.startViewTransition || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { update(); return; }
  const t = doc.startViewTransition(() => flushSync(update));
  // A second click cuts the first animation short; that is not an error.
  t.ready.catch(() => undefined);
  t.finished.catch(() => undefined);
}
