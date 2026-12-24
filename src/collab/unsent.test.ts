import { keepCopy } from "./copies";
import { applyOps } from "./ops";
import { LayoutSession } from "./session";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_AGE_MS, adopt, hold, keep, keyOf } from "./unsent";

const op = (v: number) => ({ p: ["segments", "a", "tilt"], v });
/** Just enough of the Web Locks API: one holder per name. */
function locks() {
  const held = new Set<string>();
  return { request: async (name: string, a: any, b?: any) => {
    const fn = b ?? a;
    if (held.has(name)) { if (b && a.ifAvailable) return fn(null); throw new Error("would wait"); }
    held.add(name);
    try { return await fn({ name }); } finally { held.delete(name); }
  } };
}
describe("edits the server has not confirmed", () => {
  beforeEach(() => {
    const store: Record<string, string> = {};
    Object.defineProperties(store, {
      getItem: { value: (k: string) => store[k] ?? null }, removeItem: { value: (k: string) => { delete store[k]; } },
      setItem: { value: (k: string, v: string) => { store[k] = v; } },
    });
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("navigator", { locks: locks() });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("are taken over from a closed tab, oldest first, and kept until confirmed", async () => {
    keep(keyOf("p", "late"), [op(2)], 2000); keep(keyOf("p", "early"), [op(1)], 1000); keep(keyOf("other", "x"), [op(9)], 1000);
    expect(await adopt("p", keyOf("p", "me"), 3000)).toEqual([op(1), op(2)]);
    expect(Object.keys(localStorage).sort()).toEqual([keyOf("other", "x"), keyOf("p", "me")]);
    keep(keyOf("p", "me"), []);
    expect(await adopt("p", keyOf("p", "next"), 3000)).toEqual([]);
  });
  it("are left alone while the other tab is open, and taken once it lets go", async () => {
    const release = hold(keyOf("p", "a")); keep(keyOf("p", "a"), [op(1)], 1000);
    expect(await adopt("p", keyOf("p", "me"), 2000)).toEqual([]);
    release(); await new Promise((r) => setTimeout(r));
    expect(await adopt("p", keyOf("p", "me"), 2000)).toEqual([op(1)]);
  });
  it("are not sent a week later, over what others have drawn since", async () => {
    keep(keyOf("p", "old"), [op(1)], 0);
    expect(await adopt("p", keyOf("p", "me"), MAX_AGE_MS)).toEqual([]);
  });
});

describe("opening without a signal", () => {
  const store = new Map<string, string>();
  const cache = { match: async (k: string) => (store.has(k) ? new Response(store.get(k)) : undefined), put: async (k: string, r: Response) => void store.set(k, await r.text()), delete: async (k: string) => store.delete(k), keys: async () => [...store.keys()] };
  const json = (v: unknown) => ({ ok: true, status: 200, redirected: false, json: async () => v }) as Response;
  it("shows the kept drawing, keeps new edits, and sends them once there is a signal", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
    vi.stubGlobal("document", { hidden: false }); vi.stubGlobal("WebSocket", undefined); vi.stubGlobal("CustomEvent", class extends Event { constructor(t: string, readonly o?: unknown) { super(t); } });
    vi.stubGlobal("caches", { open: async () => cache });
    let on = false;
    const sent: any[] = [];
    let server: any = { name: "newer", stringTests: { "1.02": { voc: 2 } } };
    vi.stubGlobal("fetch", async (url: string, o?: RequestInit) => {
      if (!on) throw new TypeError("no signal");
      if (o?.method === "POST") { const { ops } = JSON.parse(String(o.body)); sent.push(...ops); server = applyOps(server, ops); return json({ ok: true }); }
      return json({ epoch: "e", seq: 9, doc: server });
    });
    await keepCopy("p1", { name: "kept" });
    const s = new LayoutSession("p1"), opened = s.open();
    await vi.advanceTimersByTimeAsync(100);
    expect((await opened)!.name).toBe("kept"); expect(s.state).toBe("offline");
    const saved = s.patch((d) => ({ ...d, stringTests: { ...d.stringTests, "1.01": { voc: 1 } } }));
    await vi.advanceTimersByTimeAsync(100);
    expect(await saved).toBe(false);
    on = true;
    await vi.advanceTimersByTimeAsync(10_000);
    // Another person's reading and ours are both there.
    expect(s.doc).toMatchObject({ name: "newer", stringTests: { "1.01": { voc: 1 }, "1.02": { voc: 2 } } });
    expect(sent.map((o) => o.p)).toContainEqual(["stringTests", "1.01"]); expect(s.state).toBe("saved"); expect(s.clash).toBeNull();
    s.close(); vi.useRealTimers(); vi.unstubAllGlobals();
  });
});
