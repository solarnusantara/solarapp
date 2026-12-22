// Saves that do not go through the shared layout (BoQ, economics, files). The header says "Tersimpan" for the
// whole project, so it has to know about these too, and closing the tab while one is under way asks first.
import { useSyncExternalStore } from "react";

let running = 0;
/** The last save did not reach the server. Cleared by the next one that does. */
let failed = false;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((f) => f());
const warn = (e: BeforeUnloadEvent) => e.preventDefault();

/** `job` resolves to false when it could not be stored. */
export async function whileSaving<T>(job: () => Promise<T>): Promise<T> {
  if (!running++) window.addEventListener("beforeunload", warn);
  tell();
  try {
    const r = await job();
    failed = r === false;
    return r;
  } catch (e) { failed = true; throw e; } finally {
    if (!--running) window.removeEventListener("beforeunload", warn);
    tell();
  }
}
export const useOtherSaves = (): "idle" | "saving" | "failed" =>
  useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => (running ? "saving" : failed ? "failed" : "idle"));
