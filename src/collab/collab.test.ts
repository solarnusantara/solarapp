import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyOps, diff, read, same, type Doc, type Op } from "./ops";
import { OneEuro, Track } from "./motion";
import { LayoutSession, readAnswer } from "./session";

const panels = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, x: i, y: 0 }));
const base = (): Doc => ({
  settings: { gap: 20, watts: 580 },
  segments: [{ id: "a", tilt: 10, polygon: [{ x: 0, y: 0 }], panels: panels(3) }, { id: "b", tilt: 5, panels: panels(2, 50) }],
  obstacles: [{ id: 17, x: 0, w: 5 }],
  report: { keep: true },
});

describe("layout changes", () => {
  it("sends only what changed, addressed by id", () => {
    const next = base();
    next.segments[0].tilt = 15;
    next.segments[0].panels.splice(1, 1);
    next.obstacles.push({ id: 18, x: 9, w: 1 });
    delete next.report;
    expect(diff(base(), { ...next, savedAt: "10:00", panels: [] })).toEqual([
      { p: ["segments", "a", "tilt"], v: 15 },
      { p: ["segments", "a", "panels", "2"], d: true },
      { p: ["obstacles", "18"], v: { id: 18, x: 9, w: 1 } },
    ]);
  });

  it("two people's changes made from the same document both survive, in either order", () => {
    const mine = base(); mine.segments[0].tilt = 15; mine.segments[0].panels.shift();
    const theirs = base(); theirs.segments[0].name = "Utara"; theirs.segments[0].panels.pop(); theirs.segments.pop();
    const a = diff(base(), mine), b = diff(base(), theirs);
    const one = applyOps(applyOps(base(), a), b), two = applyOps(applyOps(base(), b), a);
    expect(same(one, two)).toBe(true);
    expect(one.segments).toEqual([{ id: "a", tilt: 15, name: "Utara", polygon: [{ x: 0, y: 0 }], panels: [{ id: 2, x: 1, y: 0 }] }]);
  });

  it("two people filling different fields of the same form both survive", () => {
    const base: Doc = { settings: { survey: { roofType: "Dak beton", notes: "" }, siteData: { lvmdpM: 20 } } };
    const mine = diff(base, { settings: { survey: { roofType: "Dak beton", notes: "catatan" }, siteData: { lvmdpM: 20, iscKa: 25 } } });
    const theirs = diff(base, { settings: { survey: { roofType: "Dak beton", notes: "", surveyor: "B" }, siteData: {} } });
    for (const d of [applyOps(applyOps(base, mine), theirs), applyOps(applyOps(base, theirs), mine)]) {
      expect(d.settings.survey).toEqual({ roofType: "Dak beton", notes: "catatan", surveyor: "B" });
      expect(d.settings.siteData).toEqual({ iscKa: 25 });
    }
  });

  it("replaces the module list in one go when an array is regenerated", () => {
    const next = base(); next.segments[0].panels = panels(900, 1000);
    const ops = diff(base(), next);
    expect(ops.map((o) => o.p)).toEqual([["segments", "a", "panels"]]);
    expect(applyOps(base(), ops).segments[0].panels).toHaveLength(900);
  });

  it("a deleted object stays deleted when someone else edits it", () => {
    const doc = applyOps(base(), [{ p: ["segments", "a"], d: true }, { p: ["segments", "a", "tilt"], v: 3 }]);
    expect(doc.segments.map((s: Doc) => s.id)).toEqual(["b"]);
  });

  it("starts from an empty project, keeps null, and does not touch the input", () => {
    const start: Doc = {};
    expect(applyOps(start, diff(start, { segments: [{ id: "x" }], electricalConfig: { mdpPin: null } }))).toEqual({ segments: [{ id: "x" }], electricalConfig: { mdpPin: null } });
    expect(start).toEqual({});
    const b = base(), n = applyOps(b, [{ p: ["segments", "a", "tilt"], v: 1 }]);
    expect(n.segments[1]).toBe(b.segments[1]);
    expect(b.segments[0].tilt).toBe(10);
  });

  it("an undefined field equals a missing one", () => {
    expect(diff({ segments: [{ id: "a" }] }, { segments: [{ id: "a", moduleId: undefined }] })).toEqual([]);
  });
});

/** Same rules as erpsonus src/epc/design_live.rs, in memory. */
function fakeServer(doc: Doc) {
  const s = { doc, log: [] as Array<{ by: string; p: string[] }>, epoch: "e1", down: false, posts: 0 };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (s.down) throw new Error("offline");
    const u = new URL(url, "http://x");
    if (init?.method === "POST") {
      s.posts++;
      const { cid, ops } = JSON.parse(String(init.body)) as { cid: string; ops: Op[] };
      s.doc = applyOps(s.doc, ops);
      ops.forEach((o) => s.log.push({ by: cid, p: o.p }));
      return Response.json({ ok: true });
    }
    const q = u.searchParams;
    if (q.get("epoch") !== s.epoch) return Response.json({ epoch: s.epoch, seq: s.log.length, doc: s.doc });
    const ops = s.log.slice(Number(q.get("since"))).filter((c) => c.by !== q.get("cid")).map(({ p }) => { const v = read(s.doc, p); return v === undefined ? { p, d: true } : { p, v }; });
    return Response.json({ epoch: s.epoch, seq: s.log.length, ops });
  });
  return s;
}

describe("shared session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("WebSocket", undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const tick = (ms = 1600) => vi.advanceTimersByTimeAsync(ms);
  const edit = (s: LayoutSession, f: (d: Doc) => void) => { const next = structuredClone(s.doc!); f(next); return s.save(next, s.doc!).done; };

  it("both editors end with the same document as the server", async () => {
    const server = fakeServer(base());
    const a = new LayoutSession("p"), b = new LayoutSession("p");
    await a.open(); await b.open();
    const seen: Op[][] = [];
    b.onRemote((ops) => seen.push(ops));
    void edit(a, (d) => { d.segments[0].tilt = 22; });
    void edit(b, (d) => { d.segments[0].panels.shift(); d.obstacles[0].x = 4; });
    await tick(); await tick();
    expect(seen).toEqual([[{ p: ["segments", "a", "tilt"], v: 22 }]]);
    expect(same(a.doc, server.doc) && same(b.doc, server.doc)).toBe(true);
    expect(server.doc.segments[0]).toMatchObject({ tilt: 22, panels: [{ id: 2 }, { id: 3 }] });
    a.close(); b.close();
  });

  it("gives a screen that opens later the document as it is now", async () => {
    fakeServer(base());
    const a = new LayoutSession("p");
    await a.open();
    void edit(a, (d) => { d.segments[0].tilt = 33; });
    expect((await a.open())?.segments[0].tilt).toBe(33);
    await tick();
    a.close();
  });

  it("says so when somebody else replaces what was just typed, and can put it back", async () => {
    const server = fakeServer({ ...base(), settings: { survey: { notes: "", surveyor: "" } } });
    const a = new LayoutSession("p"), b = new LayoutSession("p");
    await a.open(); await b.open();
    await edit(a, (d) => { d.settings.survey.notes = "dari A"; });
    await tick();
    await edit(b, (d) => { d.settings.survey.surveyor = "B"; });
    await tick();
    expect(a.clash).toBeNull(); // a different field is nobody's loss
    await edit(b, (d) => { d.settings.survey.notes = "dari B"; });
    await tick();
    expect(a.clash).toMatchObject({ live: true, names: ["survey, Catatan"] });
    expect(b.clash).toBeNull();
    a.resolveClash(true);
    await tick();
    expect(server.doc.settings.survey).toEqual({ notes: "dari A", surveyor: "B" });
    a.close(); b.close();
  });

  it("does not send back what it received, even when saving with an older view", async () => {
    const server = fakeServer(base());
    const a = new LayoutSession("p"), b = new LayoutSession("p");
    await a.open(); await b.open();
    const old = b.doc!;
    await edit(a, (d) => { d.segments[0].tilt = 22; });
    await tick();
    const next = structuredClone(old); next.obstacles[0].x = 9;
    expect(b.save(next, old).ops).toEqual([{ p: ["obstacles", "17", "x"], v: 9 }]);
    await tick();
    expect(server.doc.segments[0].tilt).toBe(22);
    expect(server.doc.obstacles[0].x).toBe(9);
    a.close(); b.close();
  });

  it("keeps edits made offline and sends them when the server is back", async () => {
    const server = fakeServer(base());
    const a = new LayoutSession("p");
    await a.open();
    server.down = true;
    expect(await edit(a, (d) => { d.settings.gap = 30; })).toBe(false);
    expect(a.state).toBe("offline");
    server.doc = applyOps(server.doc, [{ p: ["settings", "watts"], v: 600 }]);
    server.epoch = "e2"; server.log = [];
    server.down = false;
    await tick(5000);
    expect(server.doc.settings).toEqual({ gap: 30, watts: 600 });
    expect(a.doc!.settings).toEqual({ gap: 30, watts: 600 });
    expect(a.state).toBe("saved");
    a.close();
  });

  it("keeps the newer work of others when an offline tab comes back, and can still put ours in", async () => {
    for (const restarted of [true, false]) for (const useMine of [true, false]) {
      const server = fakeServer(base());
      const a = new LayoutSession("p"), b = new LayoutSession("p");
      await a.open(); await b.open();
      server.down = true;
      void edit(a, (d) => { d.segments[0].tilt = 5; d.segments[0].panels = [{ id: 1 }]; d.obstacles[0].x = 7; });
      void edit(a, (d) => { d.segments[0].tilt = 6; });
      await tick(10);
      server.down = false;
      expect(await edit(b, (d) => { d.segments[0].tilt = 33; })).toBe(true);
      if (restarted) { server.epoch = "e2"; server.log = []; }
      const seen: Op[][] = []; a.onRemote((o) => seen.push(o));
      await tick(5000);
      // The whole segment is theirs, the obstacle nobody else touched is ours.
      expect(server.doc.segments[0]).toMatchObject({ tilt: 33, panels: base().segments[0].panels });
      expect(server.doc.obstacles[0].x).toBe(7);
      expect(same(a.doc, server.doc)).toBe(true);
      expect(seen.flat().map((o) => o.p[0])).toContain("segments");
      expect(a.clash?.names).toHaveLength(1);
      a.resolveClash(useMine);
      await tick(5000);
      expect(a.clash).toBeNull();
      expect(server.doc.segments[0].tilt).toBe(useMine ? 6 : 33);
      expect(same(a.doc, server.doc) && same(b.doc, server.doc)).toBe(true);
      a.close(); b.close();
    }
  });

  it("does not see a clash when only our answer was lost, or both made the same change", async () => {
    const server = fakeServer(base());
    const a = new LayoutSession("p");
    await a.open();
    server.down = true;
    void edit(a, (d) => { d.segments[0].tilt = 5; });
    await tick(10);
    server.doc = applyOps(server.doc, [{ p: ["segments", "a", "tilt"], v: 5 }]); server.epoch = "e2"; server.log = [];
    void edit(a, (d) => { d.segments[0].tilt = 6; });
    server.down = false;
    await tick(5000);
    expect(a.clash).toBeNull();
    expect(server.doc.segments[0].tilt).toBe(6);
    a.close();
  });

  it("a segment deleted by others stays deleted unless we ask for it back", async () => {
    const server = fakeServer(base());
    const a = new LayoutSession("p");
    await a.open();
    server.down = true;
    void edit(a, (d) => { d.segments[0].tilt = 5; });
    await tick(10);
    server.doc = applyOps(server.doc, [{ p: ["segments", "a"], d: true }]); server.log.push({ by: "x", p: ["segments", "a"] });
    server.down = false;
    await tick(5000);
    expect(server.doc.segments.some((s: Doc) => s.id === "a")).toBe(false);
    a.resolveClash(true);
    await tick(3000);
    expect(server.doc.segments.find((s: Doc) => s.id === "a").tilt).toBe(5);
    a.close();
  });

  it("never sends the remembered old values", async () => {
    const server = fakeServer(base()), a = new LayoutSession("p"), sent: string[] = [], real = fetch;
    await a.open();
    vi.stubGlobal("fetch", (u: string, i?: RequestInit) => { if (i?.body) sent.push(String(i.body)); return real(u, i); });
    await edit(a, (d) => { d.settings.gap = 8; });
    expect(sent).toHaveLength(1); expect(sent[0]).not.toContain("was"); expect(server.doc.settings.gap).toBe(8);
    a.close();
  });

  it("a change from a screen without its own copy reaches the editor", async () => {
    fakeServer(base());
    const a = new LayoutSession("p");
    await a.open();
    const got: Op[][] = [];
    a.onRemote((o) => got.push(o));
    expect(await a.patch((d) => ({ ...d, settings: { ...d.settings, gap: 5 } }))).toBe(true);
    expect(got).toEqual([[{ p: ["settings", "gap"], v: 5 }]]);
    a.close();
  });
});

describe("what the server's answer means for an unsent edit", () => {
  const redirected = () => Object.defineProperty(new Response("<!doctype html>"), "redirected", { value: true });
  it.each([
    ["stored", Response.json({ ok: true }), "ok"],
    ["sign-in expired: login page with status 200", redirected(), "signedout"],
    ["200 that is not our answer", new Response("<html>"), "retry"],
    ["stale CSRF token", new Response("CSRF token tidak valid", { status: 403 }), "retry"],
    ["no access to the project", new Response('{"code":"forbidden"}', { status: 403 }), "refused"],
    ["server restarting", new Response("", { status: 502 }), "retry"],
  ])("%s", async (_name, res, want) => expect(await readAnswer(res)).toBe(want));
});

describe("cursor motion", () => {
  it("holds a resting cursor still and lets a fast one through", () => {
    const f = new OneEuro();
    let worst = 0;
    for (let i = 0; i < 60; i++) { const x = f.next(100 + (i % 2 ? 1 : -1), i * 16); if (i > 20) worst = Math.max(worst, Math.abs(x - 100)); }
    expect(worst).toBeLessThan(0.5);
    let x = 0;
    for (let i = 60; i < 80; i++) x = f.next(100 + (i - 60) * 60, i * 16);
    expect(1240 - x).toBeLessThan(60);
  });

  it("passes through samples without jumps, also after a pause", () => {
    const t = new Track();
    for (let i = 0; i <= 10; i++) t.push(i * 10, 0, 5000 + i * 33, i * 33 + 20);
    t.push(200, 0, 5000 + 3000, 3020);
    let prev = t.at(330)!.x;
    for (let now = 331; now < 2900; now += 16) { const x = t.at(now)!.x; expect(Math.abs(x - prev)).toBeLessThan(25); prev = x; }
    expect(prev).toBeCloseTo(100, 0);
    expect(t.at(4000)!.x).toBe(200);
  });
});
