import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import type { SavedLayout } from "../../engine/layoutStore";
import { changesOf, freeze } from "../asBuilt";
import { toDxf } from "../cad/dxfOut";
import { drawingSet } from "../cad/set";
import { deriveDesign } from "../design";
import { numbered, redlinesOf } from "../redline";
import { projectStrings } from "../stringTest";
import { GATED, blockerLines, blockersOf, mayOverride } from "./gate";
import { changedBoxes, compareSheets, diffEnts } from "./marks";
import { issuesOf, nextCode, replacedBy, standing, type IssueStatus } from "./model";
import { publish, withPublished } from "./publish";
import { commentsCsv, csv, nextRfi, rfiBall, rfiStatus, transmittalZip } from "./register";
import { commentsOn, stamped, withComments } from "./sheets";
import { PACK_MAX, decode, encode, packSheets, planIssue, reader } from "./store";

const PER = 200;
const roofs = (n: number, per = PER, turn = 0): any => {
  let id = 0;
  return { settings: { system: "Rooftop", areaWidth: 400000, areaHeight: 400000 }, ...(turn && { site: { rotationDeg: turn } }), segments: Array.from({ length: n }, (_, k) => {
    const x = (k % 6) * 60000, y = Math.floor(k / 6) * 110000, cols = Math.ceil(Math.sqrt(per * 2));
    return { id: `s${k}`, name: `Atap ${k + 1}`, tilt: 10, azimuth: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, polygon: [{ x: x - 500, y: y - 500 }, { x: x + 46700, y: y - 500 }, { x: x + 46700, y: y + 96600 }, { x: x - 500, y: y + 96600 }], panels: Array.from({ length: per }, (_, i) => ({ id: ++id, x: x + (i % cols) * 1154, y: y + Math.floor(i / cols) * 2402, w: 1134, h: 2382 })) };
  }) };
};
const draw = (layout: SavedLayout) => drawingSet({ design: deriveDesign(layout, null), layout, project: null });

/** A pretend project: the document and the files the server would hold. */
function office(layout: any) {
  const files = new Map<string, string>(), get = reader(async (id) => files.get(id)!);
  const o = {
    layout: layout as any, files, read: get,
    async issue(status: IssueStatus, at: string, reason = "uji", code?: string, extra: any = {}) {
      let clouds: any;
      const d = deriveDesign(o.layout, null);
      const made = await publish({ layout: o.layout, read: get, clouds: true, at, frozen: freeze(d, o.layout, projectStrings(d, o.layout)), draft: { status, code: code ?? nextCode(issuesOf(o.layout), status), by: "Ani", reason }, draw: (l) => { clouds = (l as any).revClouds; return draw(l); }, put: async (id, body) => { expect(id).toMatch(/^load-[a-z0-9-]{8,64}$/); expect(files.has(id)).toBe(false); expect(body.size).toBeLessThan(4 * 1024 * 1024); files.set(id, await body.text()); }, ...extra });
      o.layout = JSON.parse(JSON.stringify(withPublished(o.layout, made, clouds)));
      return issuesOf(o.layout).at(-1)!;
    },
    /** Moves a row of modules of the first roof. */
    move() { const next = JSON.parse(JSON.stringify(o.layout)); next.segments[0].panels.slice(0, 10).forEach((p: any) => (p.y += 30000)); o.layout = next; },
  };
  return o;
}
const texts = (ents: any[]) => ents.filter((e) => e.k === "text").map((e) => e.t as string);

describe("terbitkan revisi", () => {
  const o = office(roofs(1));
  it("membekukan, tidak berubah oleh desain sesudahnya, dan hanya lembar yang berubah dapat huruf baru", async () => {
    const before = draw(o.layout)!;
    expect(draw(o.layout)!.sheets.every((s) => !s.ents.some((e) => e.l === "REVISI"))).toBe(true);
    const a = await o.issue("review", "2026-12-01T02:00:00Z", "Kirim ke klien");
    expect(a.code).toBe("A"); expect(a.sheets.length).toBe(before.sheets.length);
    const stored = JSON.stringify(await o.read.all(a)), files = [...o.files.values()].join();

    // Unchanged since: the working sheets carry revision A and its history.
    const same = draw(o.layout)!.sheets.find((s) => s.id === "load")!;
    expect(texts(same.ents)).toEqual(expect.arrayContaining(["Keterangan", "Kirim ke klien", "Untuk ditinjau"]));
    expect(planIssue(draw(o.layout)!.sheets, issuesOf(o.layout), "review").changed).toEqual([]);
    await expect(o.issue("review", "2026-12-01T03:00:00Z")).rejects.toThrow("Tidak ada yang berubah");
    await expect(o.issue("approval", "2026-12-01T03:00:00Z", "x", "A")).rejects.toThrow("sudah ada");

    o.move();
    const changed = planIssue(draw(o.layout)!.sheets, issuesOf(o.layout), "review").changed.map((s) => s.id);
    expect(changed).toContain("cover"); expect(changed).toContain("layout");
    expect(changed).not.toContain("system-test");
    expect(texts(draw(o.layout)!.sheets.find((s) => s.id === "layout")!.ents)).toContain("Draf, berubah");
    const b = await o.issue("review", "2026-12-08T02:00:00Z", "Geser baris");
    expect([...o.files.values()].join().startsWith(files)).toBe(true);
    expect(JSON.stringify(await reader(async (id) => o.files.get(id)!).all(a))).toBe(stored);
    const rev = (id: string) => b.sheets.find((s) => s.id === id)!.rev;
    expect([rev("layout"), rev("system-test")]).toEqual(["B", "A"]);

    const all = issuesOf(o.layout), pv = (await o.read.sheet(b, "layout"))!;
    // Two rows in the table of the title block, and a cloud tagged B on layer REVISI, also in DXF.
    expect(texts(pv.ents)).toEqual(expect.arrayContaining(["Kirim ke klien", "Geser baris"]));
    expect(pv.ents.some((e) => e.l === "REVISI" && e.k === "text" && e.t === "B")).toBe(true);
    expect(toDxf(pv.ents, pv.view)).toContain("\r\nREVISI\r\n");
    expect(replacedBy(all, a, "layout")).toBe("B"); expect(replacedBy(all, a, "system-test")).toBeNull();
    expect(standing(all, a)).toBe("sebagian"); expect(standing(all, b)).toBe("berlaku");
    const old = stamped({ ...(await o.read.sheet(a, "layout"))!, id: "layout" }, all, a);
    expect(texts(old.ents)).toContain("DIGANTIKAN revisi B");

    // For construction every sheet is issued again, numbered from 0.
    const c = await o.issue("construction", "2026-12-10T02:00:00Z", "Konstruksi");
    expect(c.code).toBe("0"); expect(c.sheets.every((s) => s.rev === "0" && s.changed)).toBe(true);
    expect(nextCode(issuesOf(o.layout), "asbuilt")).toBe("1"); expect(nextCode(issuesOf(o.layout), "approval")).toBe("C");
  }, 30000);

  it("menumpuk dua lembar dan menyebut perubahannya, termasuk jalur tray dan jarak dudukan", async () => {
    const [a, b] = issuesOf(o.layout), x = (await o.read.sheet(a, "layout"))!, y = (await o.read.sheet(b, "layout"))!;
    const d = diffEnts(x.ents.slice(0, x.body), y.ents.slice(0, y.body));
    expect(d.removed.length).toBeGreaterThan(5); expect(d.added.length).toBeGreaterThan(5); expect(d.same.length).toBeGreaterThan(20);
    expect(changedBoxes([...d.removed, ...d.added]).length).toBeGreaterThan(0);
    expect(diffEnts(x.ents, x.ents)).toMatchObject({ removed: [], added: [] });
    expect((await o.read.frozen(a))!.roofs.s0.name).toBe("Atap 1");

    const at = (l: any) => freeze(deriveDesign(l, null), l, []);
    const tray = { ...o.layout, roofLines: { t: { kind: "tray", points: [{ x: 0, y: 0 }, { x: 5000, y: 0 }] } } };
    const moved = { ...tray, roofLines: { t: { kind: "tray", points: [{ x: 0, y: 900 }, { x: 5000, y: 900 }] } }, settings: { ...o.layout.settings, mounting: { supportSpacingM: 1.4 } } };
    expect(changesOf(at(tray), at(moved)).map((c) => `${c.subject}: ${c.detail}`).sort()).toEqual(["Jarak dudukan (m): kosong menjadi 1,40", "Tray kabel 1: jalurnya dipindah"]);
    const { other: _old, ...before } = at(tray);
    expect(changesOf(before, at(moved))).toEqual([]);
  });
});

describe("awan setelah skala berubah", () => {
  it("hanya melingkupi modul yang pindah, bukan seluruh denah", async () => {
    const o = office(roofs(1)), a = await o.issue("review", "2026-12-01T02:00:00Z");
    const next = JSON.parse(JSON.stringify(o.layout));
    // One module far outside the old extent: the plan is drawn smaller and re-centred.
    next.segments[0].panels[PER - 1].y += 90000; next.segments[0].polygon[2].y += 90000; next.segments[0].polygon[3].y += 90000;
    const was = (await o.read.sheet(a, "layout"))!, now = draw(next)!.sheets.find((s) => s.id === "layout")!;
    expect(now.view.scale).not.toBe(was.view.scale);
    const d = compareSheets(was, now), on = (l: any[]) => l.filter((e) => e.l === "PV_MODUL").length;
    expect([on(d.removed), on(d.added)]).toEqual([1, 1]);
  });
});

describe("komentar", () => {
  const raw = { a: { sheet: "layout", area: [10, 10, 60, 40], text: "=Geser tangki", by: "Ani", at: "2026-12-01T03:00:00Z", assignee: "Budi", due: "2026-12-05", replies: [{ by: "Budi", at: "x", text: "Siap" }, { by: "Budi", at: "y", text: "Sudah" }] }, b: { sheet: "load", area: [1, 1], text: "hapus", by: "Ani", at: "2026-12-01T04:00:00Z", deleted: { by: "Ani", at: "z" } } };
  const list = numbered(redlinesOf(raw));
  it("menyimpan balasan, tugas dan yang dihapus, dan menulis CSV yang aman", () => {
    expect(list[0]).toMatchObject({ n: 1, assignee: "Budi", due: "2026-12-05" }); expect(list[0].replies).toHaveLength(2); expect(list[1].deleted).toBeTruthy();
    const out = commentsCsv([list[0]], () => "PV-001");
    expect(out).toContain("1;PV-001;Draf;Dijawab, terbuka;'=Geser tangki"); expect(out).toContain("Budi: Siap | Budi: Sudah");
    expect(csv([['a;"b"\nc']])).toBe('\ufeff"a;""b""\nc"\r\n');
  });
  it("menahan terbit konstruksi selama terbuka", () => {
    const set = draw(roofs(1))!, block = blockersOf(set, list, [{ label: "Tegangan", status: "fail", detail: "lewat batas" }]);
    expect(block.comments.map((c) => c.n)).toEqual([1]);
    expect(blockerLines(block)[0]).toContain("Komentar 1 masih terbuka");
    expect(block.failed).toEqual(["Tegangan: lewat batas"]); expect(block.gaps.length).toBeGreaterThan(0);
    expect([GATED.has("construction"), GATED.has("asbuilt"), GATED.has("review")]).toEqual([true, true, false]);
    expect([mayOverride("owner"), mayOverride("admin"), mayOverride("engineer"), mayOverride("viewer")]).toEqual([true, true, false, false]);
  });
  it("ikut tercetak dengan nomor, awan dan daftarnya", () => {
    const set = draw(roofs(1))!, out = withComments(set.sheets, [list[0]]);
    const pv = out.find((s) => s.id === "layout")!;
    expect(pv.ents.filter((e) => e.l === "KOMENTAR")).toHaveLength(3);
    expect(toDxf(pv.ents, pv.view)).toContain("KOMENTAR");
    expect(texts(out.at(-1)!.ents)).toEqual(expect.arrayContaining(["DAFTAR KOMENTAR", "=Geser tangki", "Budi: Sudah"]));
    expect(withComments(set.sheets, [])).toHaveLength(set.sheets.length);
  });
  it("tetap pada revisi tempat ia dibuat dan terbawa selama masih terbuka", () => {
    const issue = (id: string) => ({ id, code: id, status: "review" as const, at: id, by: "", reason: "", sheets: [] });
    const all = [issue("A"), issue("B")];
    const c = (issueId: string | undefined, outcome?: "done") => ({ ...list[0], id: `${issueId}${outcome}`, issue: issueId, outcome });
    const some = [c("A"), c("A", "done"), c("B"), c(undefined)];
    expect(commentsOn(all, all[0], some).map((x) => x.id)).toEqual(["Aundefined", "Adone"]);
    expect(commentsOn(all, all[1], some).map((x) => x.id)).toEqual(["Aundefined", "Bundefined"]);
  });
});

describe("pertanyaan dan pengiriman", () => {
  it("menomori dan memindahkan giliran", () => {
    const r = { no: 2, subject: "", question: "q", sheet: "", to: "Konsultan", due: "", impact: "", by: "Ani", at: "" };
    expect(nextRfi([r])).toBe(3); expect([rfiStatus(r), rfiBall(r)]).toEqual(["open", "Konsultan"]);
    expect([rfiStatus({ ...r, answeredAt: "x" }), rfiBall({ ...r, answeredAt: "x" })]).toEqual(["answered", "Ani"]);
    expect(rfiBall({ ...r, closedAt: "x" })).toBe("");
  });
  it("memuat daftar dan lembar yang diterbitkan dalam ZIP", async () => {
    const o = office(roofs(1)), a = await o.issue("review", "2026-12-01T02:00:00Z");
    const zip = await transmittalZip({ no: 1, to: "PT Klien", attn: "", purpose: "Untuk ditinjau", note: "", by: "Ani", at: a.at, issue: a.id, code: a.code, sheets: a.sheets }, await o.read.all(a), "Gudang", () => {}, { pdf: async () => new Blob(["pdf"]), dwg: async () => new Blob(["dwg"]) });
    const files = unzipSync(new Uint8Array(await zip.zip.arrayBuffer())), manifest = JSON.parse(strFromU8(files["manifest.json"]));
    expect(manifest.sheets).toHaveLength(a.sheets.length);
    const pv = (await o.read.sheet(a, "layout"))!, name = manifest.sheets.find((s: any) => s.id === "layout").file;
    expect(strFromU8(files[name])).toBe(toDxf(pv.ents, pv.view));
  });
});

describe("as-built", () => {
  it("menerbitkan semua lembar bercap As-built dengan daftar perubahannya", async () => {
    const o = office(roofs(1, PER, 27));
    await o.issue("construction", "2026-12-01T02:00:00Z"); o.move();
    const b = await o.issue("asbuilt", "2026-12-20T02:00:00Z", "Terpasang", undefined, { appendix: { title: "Daftar perubahan terpasang", project: "Gudang", client: "", capacity: "", rows: [{ subject: "Atap 1", detail: "10 modul digeser", reason: "Ada tangki" }] } });
    expect(b.sheets.map((s) => s.id)).toContain("asbuilt");
    const extra = (await o.read.sheet(b, "asbuilt"))!;
    expect(texts(extra.ents)).toEqual(expect.arrayContaining(["AB-001", "As-built", "Ada tangki"]));
    expect(texts((await o.read.sheet(b, "layout"))!.ents)).toContain("As-built");
    expect((await o.read.sheet(b, "layout"))!.ents.some((e) => e.l === "REVISI")).toBe(true);
  }, 30000);
  it("tidak membuat lembar untuk proyek kosong", () => { expect(draw({ settings: {}, segments: [] } as any)).toBeNull(); expect(issuesOf({ issues: { a: null, b: { code: "A" } } } as any)).toEqual([]); });
  it("juga jalan untuk array di tanah", async () => {
    const o = office({ ...roofs(1), settings: { system: "Ground Mount", areaWidth: 400000, areaHeight: 400000 } });
    const a = await o.issue("review", "2026-12-01T02:00:00Z");
    expect(a.sheets.length).toBeGreaterThan(3);
  });
});

describe("pembangkit besar", () => {
  it("dibekukan dan dibandingkan dengan cepat, dalam berkas di bawah batas server", async () => {
    const o = office(roofs(31, 1600));
    let t = performance.now();
    const set = draw(o.layout)!, drawMs = performance.now() - t;
    t = performance.now(); const packs = await packSheets(set.sheets); const packMs = performance.now() - t;
    t = performance.now(); const a = await o.issue("review", "2026-12-01T02:00:00Z"); const issueMs = performance.now() - t;
    o.move();
    t = performance.now(); const b = await o.issue("review", "2026-12-02T02:00:00Z"); const againMs = performance.now() - t;
    t = performance.now(); planIssue(draw(o.layout)!.sheets, issuesOf(o.layout), "review"); const compareMs = performance.now() - t - drawMs;
    console.log({ sheets: set.sheets.length, drawMs, packMs, issueMs, againMs, compareMs, files: o.files.size, kB: packs.reduce((n, p) => n + p.json.length, 0) / 1000, changed: b.sheets.filter((s) => s.changed).length, record: JSON.stringify(o.layout.issues).length });
    expect(set.sheets.length).toBeGreaterThan(100);
    expect(a.sheets.length).toBe(set.sheets.length);
    for (const p of packs) expect(p.json.length).toBeLessThan(PACK_MAX + 200_000);
    expect(o.files.size).toBeLessThan(30);
    expect(packMs).toBeLessThan(20000); expect(issueMs).toBeLessThan(40000);
  }, 120000);
});

describe("penyimpanan", () => {
  it("mengembalikan bentuk yang sama setelah dipadatkan", () => {
    const set = draw(roofs(1, PER, 33))!;
    for (const s of set.sheets) {
      const back = decode(JSON.parse(JSON.stringify(encode(s.ents))));
      const nums = (x: unknown): number[] => (typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(nums) : []);
      const a = nums(back), b = nums(s.ents);
      expect(a.length).toBe(b.length); expect(a.every((v, i) => Math.abs(v - b[i]) <= 0.0006)).toBe(true);
      const kinds = (e: typeof back) => toDxf(e, s.view).split("\r\n").filter((l) => /^(DIMENSION|INSERT|LINE|TEXT|HATCH|LWPOLYLINE|CIRCLE)$/.test(l)).join();
      expect(kinds(back)).toBe(kinds(s.ents));
      expect(diffEnts(back, s.ents)).toMatchObject({ added: [], removed: [] });
    }
  });
});
