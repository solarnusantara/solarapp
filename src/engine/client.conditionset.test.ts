import { afterEach, describe, expect, it, vi } from "vitest";
import { putConditionSet, saveEngineResult } from "./client";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
afterEach(() => vi.unstubAllGlobals());

describe("putConditionSet", () => {
  it("sends helio's required name + current version (optimistic lock)", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json(200, { id: "cs", name: "Default", version: 3, params: {} }))
      .mockResolvedValueOnce(json(200, { id: "cs", name: "Default", version: 4, params: {} }));
    vi.stubGlobal("fetch", f);
    await putConditionSet("cs", { schema_version: 1 } as never);
    const init = f.mock.calls[1][1] as RequestInit;
    expect(String(f.mock.calls[1][0])).toBe("/api/design/engine/condition-sets/cs");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Default", version: 3, params: { schema_version: 1 } });
  });
});

describe("saveEngineResult", () => {
  it("tries again while the server restarts, not when it refuses", async () => {
    const f = vi.fn().mockResolvedValueOnce(json(503, {})).mockRejectedValueOnce(new TypeError("network")).mockResolvedValueOnce(json(200, { ok: true }));
    vi.stubGlobal("fetch", f);
    await saveEngineResult("p", {} as never, "1", [0, 0]);
    expect(f).toHaveBeenCalledTimes(3);
    const no = vi.fn().mockResolvedValue(json(403, {}));
    vi.stubGlobal("fetch", no);
    await expect(saveEngineResult("p", {} as never, "1", [0, 0])).rejects.toThrow();
    expect(no).toHaveBeenCalledTimes(1);
  });
});
