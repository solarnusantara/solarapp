import { afterEach, describe, expect, it, vi } from "vitest";
import { call, runsFullEngine, type Account } from "./account";
import { hookState, type Hook } from "./WebhookTab";

const account = (external: boolean, fullEngine?: boolean) => ({ user: { external }, fullEngine }) as Account;
const hook = (over: Partial<Hook>): Hook => ({ id: "h", url: "https://a.id", failures: 0, paused_at: null, last_delivered_at: null, last_error: null, ...over });
afterEach(() => vi.unstubAllGlobals());

describe("the full calculation", () => {
  it("is for staff, and for a company outside only when the server says so", () => {
    expect([account(false), account(true), account(true, false), account(true, true)].map((a) => runsFullEngine(a, a.user.external))).toEqual([true, false, false, true]);
    // Before the account is read.
    expect([runsFullEngine(null, true), runsFullEngine(null, false)]).toEqual([false, true]);
  });
});

describe("webhooks", () => {
  it("say what the person has to do", () => {
    expect(hookState(hook({})).text).toBe("Menunggu kejadian");
    expect(hookState(hook({ failures: 2 })).tone).toBe("warn");
    expect(hookState(hook({ failures: 15, paused_at: "2026-12-26T00:00:00Z" })).text).toContain("Dijeda");
  });

  it("are gone after an answer without a body", async () => {
    vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
    await expect(call("DELETE", "engine/webhooks/h")).resolves.toEqual({});
  });
});
