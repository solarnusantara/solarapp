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
  it("are not sent a day later, over what others have drawn since", async () => {
    keep(keyOf("p", "old"), [op(1)], 0);
    expect(await adopt("p", keyOf("p", "me"), MAX_AGE_MS)).toEqual([]);
  });
});
