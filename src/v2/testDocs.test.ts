import { afterEach, expect, it, vi } from "vitest";
import { sendTestDoc } from "./testDocs";

afterEach(() => vi.unstubAllGlobals());
const server = (pdf: Response, stored: unknown = { ok: true, rev: 2 }) => { const f = vi.fn(async (url: string, _o?: RequestInit) => (url.endsWith("report/pdf") ? pdf : Response.json(stored))); vi.stubGlobal("fetch", f); return f; };
const typeless = (body: string) => new Response(body, { headers: { "content-type": "application/octet-stream" } });

it("sends a PDF that comes without its type", async () => {
  const f = server(typeless("%PDF-1.4 x"));
  expect(await sendTestDoc("p", "d", "<p>", "n")).toBe(2);
  expect(await (f.mock.calls[1][1]!.body as Blob).text()).toBe("%PDF-1.4 x");
});
it("sends nothing when no PDF was made", async () => {
  const f = server(typeless('{"ok":false}'));
  await expect(sendTestDoc("p", "d", "<p>", "n")).rejects.toThrow("Belum ada yang dikirim"); expect(f).toHaveBeenCalledTimes(1);
});
it("says why the ERP refused", async () => { server(typeless("%PDF-1.4"), { ok: false, code: "approved" }); await expect(sendTestDoc("p", "d", "<p>", "n")).rejects.toThrow("sudah disetujui"); });
