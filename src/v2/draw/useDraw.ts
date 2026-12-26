// The free drawing on the 2D canvas: what is selected, which command runs, and the commands by name.
// PVLayout owns the roof and the undo steps; it takes each change through `commit`.
import { useEffect, useMemo, useRef, useState } from "react";
import { displacement, type Command } from "../commands";
import { sheetScale, type SheetWish } from "./anno";
import { endEdit, startEdit, stamp } from "./blocks";
import { extentOf } from "./emit";
import { shift } from "./geom";
import { outlineOf, ringOf, stateOf } from "./items";
import { refKey, type Pattern, type Ref, type World, type Pt } from "./model";
import { erase, transform, type Change, type Generate } from "./ops";
import { Index, SNAPS, type SnapKind, type Under } from "./snap";
import { back, measureText, start, step, type Cmd, type Ctx, type Ev, type Out, type State } from "./tools";

export interface DrawArgs {
  world: World; generate: Generate;
  /** A tool of the layout screen itself is in use, so drawing commands stop. */
  otherTool: boolean;
  /** What the layout screen has selected: the keepout and segments picked together. */
  outer: Ref[];
  /** How many modules the layout screen has selected. */
  picked: number;
  /** `merge`: part of the command that made the last step. */
  commit: (c: Change, merge: boolean) => boolean;
  notify: (text: string) => void;
  /** Puts the layout screen back on its select tool and drops what it had selected. */
  quiet: () => void;
  /** Fills the screen with the part between two corners. */ zoomTo: (a: Pt, b: Pt) => void;
  /** Lines of the underlays, to snap to. */
  under?: Under;
  /** Selects modules of the roof, taken by a lasso or a crossing line. */ pickModules?: (ids: number[]) => void;
  /** Starts the last tool of the layout screen again. */ repeatTool?: () => void;
  /** Shows the side panel of the drawing tools. */ open?: () => void;
  /** Paper and chosen scale of the plan sheet, which set the size of writing. */ sheet?: SheetWish;
  /** The scale of the plan sheet itself, from the same calculation as the sheet; null while there is none. */ planScale?: () => number | null;
}

export const NAMES: Record<Cmd, string> = { line: "Garis", pline: "Garis sambung", rect: "Persegi", circle: "Lingkaran", arc: "Busur", text: "Teks", leader: "Penunjuk", dim: "Ukuran", hatch: "Arsir", insert: "Sisipkan simbol", move: "Geser", copy: "Salin", rotate: "Putar", mirror: "Cermin", array: "Deret", offset: "Offset", trim: "Potong", extend: "Panjangkan", fillet: "Fillet", join: "Sambung", explode: "Pecah", match: "Samakan", stretch: "Tarik sudut", block: "Jadikan blok", erase: "Hapus", area: "Luas dan panjang", zoom: "Perbesar bagian", scale: "Skala", align: "Luruskan 2 titik", break: "Putus", chamfer: "Chamfer", lengthen: "Ubah panjang", wipeout: "Penutup", table: "Tabel", schedule: "Daftar simbol", lasso: "Laso", fence: "Lewat garis" };

const store = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export interface GridSettings { show: boolean; snap: boolean; /** mm */ step: number }
/** How this person likes the grid; kept in the browser, not in the project. */
const readGrid = (raw: string | null): GridSettings => {
  try { const g = JSON.parse(raw ?? ""); if (g && g.step >= 10 && g.step <= 100000) return { show: !!g.show, snap: !!g.snap, step: g.step }; } catch { /* first time */ }
  return { show: false, snap: false, step: 500 };
};

export function useDraw(a: DrawArgs) {
  const [state, setState] = useState<State | null>(null);
  const [sel, setSel] = useState<Ref[]>([]);
  const [current, setCurrentState] = useState(() => store("s2-draw-layer") ?? "0");
  const [snaps, setSnaps] = useState<ReadonlySet<SnapKind>>(() => new Set(SNAPS.map((s) => s[0])));
  const [snapOn, setSnapOn] = useState(true), [ortho, setOrtho] = useState(false);
  const [grid, setGridState] = useState<GridSettings>(() => readGrid(store("s2-draw-grid")));
  const setGrid = (g: GridSettings) => { setGridState(g); keep("s2-draw-grid", JSON.stringify(g)); };
  const [tracking, setTracking] = useState(true);
  const [textStyle, setTextStyle] = useState(""), [dimStyle, setDimStyle] = useState("");
  const [symbol, setSymbol] = useState("sym-arah"), [pattern, setPattern] = useState<Pattern>("miring"), [spacing, setSpacing] = useState(250), [textH, setTextH] = useState(2.5);
  const layer = a.world.drawLayers[current] || current === "0" ? current : "0";
  const setCurrent = (id: string) => { setCurrentState(id); keep("s2-draw-layer", id); };
  const committed = useRef(false), last = useRef<Cmd | null>(null);
  /** Millimetres of one screen pixel, kept by the canvas. */
  const px = useRef(10);

  const latest = useRef(a);
  latest.current = a;
  // Worked out only where something is written, since it lays the whole plan out.
  const written = useMemo(() => Object.values(a.world.drawObjects).some((o) => o.t === "text" || o.t === "leader" || o.t === "dim" || o.t === "table"), [a.world.drawObjects]);
  const anno = useMemo(() => (written ? a.planScale?.() : null) ?? sheetScale(a.world, a.sheet), [written, a.planScale, a.world.drawObjects, a.world.segments, a.world.obstacles, a.world.walkways, a.sheet?.paper, a.sheet?.scale]);
  const cache = useRef<{ world: World; index: Index } | null>(null);
  /** Built when the pointer first needs it, again only after the drawing or the roof changed. */
  const index = () => { const w = latest.current.world; if (cache.current?.world !== w) cache.current = { world: w, index: new Index(w) }; cache.current.index.under = latest.current.under; cache.current.index.anno = anno; return cache.current.index; };

  // What was selected and is gone, hidden or locked since is selected no longer.
  const chosen = useMemo(() => sel.filter((r) => { const s = stateOf(a.world, r); return s.shown && !s.locked; }), [sel, a.world]);
  // The properties of a drawn object stand in the drawing panel, so picking one brings it up.
  const drawnPicked = chosen.some((r) => r.k === "o");
  useEffect(() => { if (drawnPicked) latest.current.open?.(); }, [drawnPicked]);
  const ctx = (): Ctx => ({ world: latest.current.world, generate: latest.current.generate, layer, px: px.current, symbol, pattern, spacing, textH, dimMode: "aligned", textStyle: a.world.drawStyles[textStyle] ? textStyle : undefined, dimStyle: a.world.drawStyles[dimStyle] ? dimStyle : undefined });

  const apply = (out: Out) => {
    if (out.error) latest.current.notify(out.error);
    if (out.change) {
      const { select, modules, note, objects, blocks, layers, styles, segments, obstacles, walkways } = out.change;
      if (objects || blocks || layers || styles || segments || obstacles || walkways) { if (!latest.current.commit(stamp(latest.current.world, out.change), committed.current)) { setState(null); return; } committed.current = true; }
      if (select) setSel(select);
      if (modules?.length) latest.current.pickModules?.(modules);
      if (note) latest.current.notify(note);
      if (out.change.zoom) latest.current.zoomTo(...out.change.zoom);
    }
    setState(out.state);
  };
  const selection = (): Ref[] => { const have = new Set(chosen.map(refKey)); return [...chosen, ...latest.current.outer.filter((r) => !have.has(refKey(r)))]; };
  const run = (cmd: Cmd, o: { mode?: Ctx["dimMode"] } = {}) => {
    const list = selection();
    latest.current.quiet();
    latest.current.open?.();
    last.current = cmd;
    committed.current = false;
    setSel(list);
    apply(start(cmd, list, { ...ctx(), ...(o.mode && { dimMode: o.mode }) }));
  };
  /** Hangs a copy of these on the pointer by their top left corner. False when none of them is left. */
  const paste = (refs: Ref[]): boolean => {
    const w = latest.current.world, there = refs.filter((r) => stateOf(w, r).shown), pts = there.flatMap((r) => r.k === "o" ? [extentOf(w, [w.drawObjects[r.id]])].filter((b) => !!b) : outlineOf(w, r) ?? []);
    if (!pts.length) return false;
    latest.current.quiet();
    last.current = "copy"; committed.current = false; setSel(there);
    setState({ cmd: "copy", phase: "base", once: true, sel: there, pts: [{ x: Math.min(...pts.map((p) => p.x)), y: Math.min(...pts.map((p) => p.y)) }] });
    return true;
  };
  const send = (ev: Ev) => { if (state) apply(step(state, ev, ctx())); };
  const cancel = () => { setState(null); };
  /** Takes back the last point of the command in progress. False when ordinary undo should do it. */
  const undoPoint = (): boolean => { const before = state && back(state); if (before) setState(before); return !!before; };
  const commitChange = (c: Change) => { committed.current = false; apply({ state, change: c }); };

  /** Opens the symbol of one insert for drawing in it; `keep` null means open it. */
  const symbolEdit = (keep: boolean | null) => {
    const w = latest.current.world, one = chosen.length === 1 && chosen[0].k === "o" ? w.drawObjects[chosen[0].id] : undefined;
    const done = keep === null ? (one?.t === "insert" ? startEdit(w, one) : null) : endEdit(w, keep);
    if (!done) return latest.current.notify("Pilih satu simbol buatan sendiri lebih dulu.");
    if ("why" in done) return latest.current.notify(done.why);
    setState(null); committed.current = false;
    // Ending writes the symbol itself, so its pieces are not marked again.
    if (latest.current.commit(done, false) && done.select) setSel(done.select);
  };

  // A tool of the layout screen takes over.
  useEffect(() => { if (a.otherTool) { setState(null); last.current = null; } }, [a.otherTool]);

  // With modules picked, a box over a roof edge means those modules, not the whole segment.
  const acting = () => (latest.current.picked ? chosen.filter((r) => r.k !== "s") : chosen);
  /** False when there is nothing here to erase, so the layout screen handles the key. */
  const eraseSel = () => {
    const list = acting();
    if (!list.length) return false;
    committed.current = false;
    apply({ state: null, change: erase(latest.current.world, list, a.generate) });
    return true;
  };

  /** A box dragged on the canvas with the select tool: everything it takes joins the selection. */
  const box = (from: { x: number; y: number }, to: { x: number; y: number }, add: boolean) => {
    const refs = index().box(from, to, px.current);
    setSel((prev) => (add ? [...prev, ...refs.filter((r) => !prev.some((p) => refKey(p) === refKey(r)))] : refs));
  };

  /** Adds the drawing commands to the command box, and lets move, erase and hatch reach the selection. */
  const commands = (base: Command[]): Command[] => {
    const cmd = (c: Cmd, ...names: string[]): Command => ({ label: NAMES[c], names, run: () => run(c) });
    const dim = (label: string, mode: Ctx["dimMode"], ...names: string[]): Command => ({ label, names, run: () => run("dim", { mode }) });
    const old = (name: string) => base.find((c) => c.names.includes(name));
    const m = old("m"), e = old("e"), h = old("h"), co = old("co");
    const sc = old("sc"), al = old("al"), taken = new Set([m, e, h, co, sc, al]);
    // The CAD letters L, PL and REC draw plain lines; roof areas keep their names "area" and "kotak".
    const rest = base.filter((c) => !taken.has(c)).map((c) => ({ ...c, names: c.names.filter((n) => !["l", "line", "pl", "pline", "rec", "rectang"].includes(n)) })).filter((c) => c.names.length);
    return [
      cmd("line", "l", "line", "garis"), cmd("pline", "pl", "pline", "polyline"), cmd("rect", "rec", "rectang", "persegi"),
      cmd("circle", "c", "circle", "lingkaran"), cmd("arc", "a", "arc", "busur"), cmd("text", "t", "text", "mtext", "teks"), cmd("leader", "le", "leader", "penunjuk"),
      dim("Ukuran sejajar", "aligned", "dim", "dal"), dim("Ukuran datar atau tegak", "linear", "dli"), dim("Ukuran jari-jari", "radius", "dra"), dim("Ukuran sudut", "angle", "dan"),
      cmd("insert", "i", "insert", "simbol"), cmd("block", "b", "block", "blok"),
      { label: "Geser yang dipilih", names: m?.names ?? ["m"], takes: "2,5 0", bare: true, run: (text) => {
        if (!text) return run("move");
        const d = displacement(text), list = acting();
        if (!list.length || !d) return m?.run(text);
        const done = transform(latest.current.world, list, shift(d.x, d.y), false, a.generate);
        if ("why" in done) return done.why;
        commitChange(done);
      } },
      { ...cmd("copy", ...(co?.names ?? ["co"])) },
      cmd("rotate", "ro", "rotate", "putar"), cmd("mirror", "mi", "mirror", "cermin"), cmd("array", "ar", "array", "deret"),
      cmd("offset", "o", "offset"), cmd("trim", "tr", "trim", "potong"), cmd("extend", "ex", "extend", "panjangkan"), cmd("fillet", "f", "fillet"),
      cmd("join", "j", "join", "gabung"), cmd("explode", "x", "explode", "pecah"), cmd("match", "ma", "matchprop", "samakan"), cmd("stretch", "s", "stretch", "tarik"),
      cmd("area", "aa", "luas"), cmd("zoom", "zw", "perbesar"), cmd("hatch", "arsir", "bh"),
      cmd("break", "br", "break", "putus"), cmd("chamfer", "cha", "chamfer"), cmd("lengthen", "len", "lengthen", "panjang"), cmd("wipeout", "wipeout", "penutup", "mask"),
      { label: "Ubah isi simbol", names: ["refedit", "ubahisi"], run: () => symbolEdit(null) },
      { label: "Simpan isi simbol", names: ["refclose", "simpanisi"], run: () => symbolEdit(true) },
      cmd("table", "tb", "table", "tabel"), cmd("schedule", "eattext", "attext", "daftar"), cmd("lasso", "lasso", "laso", "wp"), cmd("fence", "fence", "pagar", "cp"),
      // With drawn objects chosen these letters mean the CAD command, else what the layout screen uses them for.
      { label: "Skala objek gambar, atau skala draft", names: ["sc", "scale", "skala"], run: (text) => (!chosen.length && sc ? sc.run(text) : run("scale")) },
      { label: "Luruskan 2 titik, atau sejajarkan modul", names: ["al", "align", "luruskan"], run: (text) => (!chosen.length && al ? al.run(text) : run("align")) },
      ...(h ? [{ ...h, label: "Arsir bentuk terpilih, atau isi dengan modul", run: (text: string) => (chosen.some((r) => r.k === "o" && ringOf(latest.current.world, r)) ? run("hatch") : h.run(text)) }] : []),
      ...(e ? [{ ...e, run: (text: string) => (eraseSel() ? undefined : e.run(text)) }] : []),
      ...rest,
    ];
  };

  return {
    state, anno, sel: chosen, setSel, symbolEdit, run, paste, send, cancel, undoPoint, apply: commitChange, eraseSel, box, commands, index, px, ctx,
    repeat: () => { if (!last.current) return false; run(last.current); return true; },
    repeatTool: () => latest.current.repeatTool?.(), notify: (t: string) => latest.current.notify(t),
    measure: (r: Ref) => measureText(ctx(), r),
    layer, setCurrent,
    snaps, setSnaps, snapOn, setSnapOn, ortho, setOrtho,
    grid, setGrid, tracking, setTracking, textStyle, setTextStyle, dimStyle, setDimStyle,
    symbol, setSymbol, pattern, setPattern, spacing, setSpacing, textH, setTextH,
    world: a.world,
  };
}
export type Draw = ReturnType<typeof useDraw>;
