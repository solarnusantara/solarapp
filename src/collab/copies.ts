// The last known drawing of each project, kept in this browser so a project opens without a signal.
// The service worker empties this store when the person signs out (public/sw.js).
import type { Doc } from "./ops";

const STORE = "studio-docs-1", MOST = 8;
const keyOf = (project: string) => `/design/__doc/${encodeURIComponent(project)}`;
const open = async () => (typeof caches === "undefined" ? null : caches.open(STORE).catch(() => null));

export async function keepCopy(project: string, doc: Doc): Promise<void> {
  try {
    const c = await open(), key = keyOf(project);
    if (!c) return;
    // Put last, so the first in the list is the one not used for longest.
    await c.delete(key);
    await c.put(key, new Response(JSON.stringify(doc), { headers: { "content-type": "application/json" } }));
    for (const old of (await c.keys()).slice(0, -MOST)) await c.delete(old);
  } catch { /* storage full or blocked */ }
}
export async function readCopy(project: string): Promise<Doc | null> {
  try { return ((await (await (await open())?.match(keyOf(project)))?.json()) as Doc | undefined) ?? null; } catch { return null; }
}
export async function dropCopy(project: string): Promise<void> { await (await open())?.delete(keyOf(project)).catch(() => undefined); }
