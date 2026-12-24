// Edits the server has not confirmed yet, kept in this browser as well, so closing the tab or a crash while
// offline does not lose a drawing. Each open tab owns one entry; an entry whose tab is gone is picked up by
// the next tab that opens the project.
import type { Op } from "./ops";

const PREFIX = "sonus-studio-unsent:";
/** Long enough for a week of measuring on a site without a signal. What others changed meanwhile is asked about, see clash.ts. */
export const MAX_AGE_MS = 7 * 24 * 3600_000;
export const keyOf = (project: string, tab: string) => `${PREFIX}${project}:${tab}`;

export function keep(key: string, ops: Op[], now = Date.now()): void {
  try {
    if (ops.length) localStorage.setItem(key, JSON.stringify({ at: now, ops }));
    else localStorage.removeItem(key);
  } catch { /* storage full or blocked: the copy in memory is still being sent */ }
}

/** Marks an entry as in use until the returned function is called or the tab is gone. */
export function hold(key: string): () => void {
  let release = () => {};
  const until = new Promise<void>((r) => { release = r; });
  void navigator.locks?.request(key, () => until).catch(() => undefined);
  return release;
}

/** Moves the edits of closed tabs into `own` and returns them, oldest first. */
export async function adopt(project: string, own: string, now = Date.now()): Promise<Op[]> {
  // Without locks there is no telling whether the other tab is still open, and sending its edits twice is worse.
  if (!navigator.locks) return [];
  const found: Array<{ at: number; ops: Op[] }> = [];
  let keys: string[] = [];
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(`${PREFIX}${project}:`) && k !== own); } catch { return []; }
  for (const key of keys) {
    await navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      try {
        const e = JSON.parse(localStorage.getItem(key) ?? "null");
        if (Array.isArray(e?.ops) && now - e.at < MAX_AGE_MS) found.push(e);
      } catch { /* unreadable entry */ }
      const all = found.sort((a, b) => a.at - b.at).flatMap((e) => e.ops);
      // Written under our own name first: a crash between the two lines keeps them twice, never zero times.
      if (all.length) keep(own, all, now);
      try { localStorage.removeItem(key); } catch { /* blocked */ }
    });
  }
  return found.sort((a, b) => a.at - b.at).flatMap((e) => e.ops);
}
