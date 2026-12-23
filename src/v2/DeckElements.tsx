// The building blocks of a slide: text, picture, box. Each has a fixed name, so a person's change can be laid over it.
import { Children, Fragment, createContext, isValidElement, useContext, type CSSProperties, type ReactNode } from "react";
import type { DeckEdits, DeckEdit, ElementInfo } from "./deckEdits";

export interface DeckView { edits: DeckEdits; fileSrc: (id: string) => string; editing: string | null; done: (key: string, text: string) => void }
export const DeckViewContext = createContext<DeckView>({ edits: {}, fileSrc: (id) => id, editing: null, done: () => undefined });
const SlideKey = createContext("");

type Box = [left: number, top: number, width: number, height?: number];
interface TextProps { id: string; at: Box; text: string; style?: CSSProperties; /** Bulleted; a line that starts with "- " is one level deeper. */ list?: boolean; /** Space above each top-level line, px. */ gap?: number; live?: boolean }
interface PicProps { id: string; at: Box; src: string; style?: CSSProperties; fit?: "cover" | "contain"; name?: string }
interface BoxProps { id: string; at: Box; style?: CSSProperties; name: string; children?: ReactNode }

const place = ([left, top, width, height]: Box, e: DeckEdit = {}): CSSProperties => ({ left: e.x ?? left, top: e.y ?? top, width: e.w ?? width, height: e.h ?? height });
/** `**bold**` inside a line. */
const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>));

export function T({ id, at, text, style, list, gap = 0 }: TextProps) {
  const key = `${useContext(SlideKey)}/${id}`, v = useContext(DeckViewContext), e = v.edits[key];
  if (e?.hidden) return null;
  const css: CSSProperties = { ...style, ...place(at, e),
    ...(e?.size && { fontSize: e.size }), ...(e?.color && { color: e.color }), ...(e?.align && { textAlign: e.align }),
    ...(e?.bold !== undefined && { fontWeight: e.bold ? 700 : 400 }), ...(e?.italic !== undefined && { fontStyle: e.italic ? "italic" : "normal" }) };
  const now = e?.text ?? text;
  if (v.editing === key) return (
    <textarea className="at t dk-typing" aria-label="Ubah teks" defaultValue={now} autoFocus style={css}
      ref={(el) => { if (el && !el.style.height) el.style.height = `${el.scrollHeight}px`; }}
      onInput={(x) => { const el = x.currentTarget; el.style.height = "0"; el.style.height = `${el.scrollHeight}px`; }}
      onBlur={(x) => v.done(key, x.currentTarget.value.replace(/\s+$/, ""))}
      onKeyDown={(x) => { x.stopPropagation(); if (x.key === "Escape") x.currentTarget.blur(); }} />
  );
  const lines = now.split("\n");
  return <div className={`at t${list ? " li" : ""}`} data-e={key} data-kind="text" style={css}>
    {lines.map((l, i) => { const deep = list && l.startsWith("- "); return <p key={i} className={deep ? "deep" : undefined} style={gap && i && !deep ? { marginTop: gap } : undefined}>{l ? inline(deep ? l.slice(2) : l) : <br />}</p>; })}
  </div>;
}

export function Pic({ id, at, src, style, fit = "cover" }: PicProps) {
  const key = `${useContext(SlideKey)}/${id}`, v = useContext(DeckViewContext), e = v.edits[key];
  if (e?.hidden) return null;
  return <img className="at" data-e={key} data-kind="pic" src={e?.src ? v.fileSrc(e.src) : src} alt="" draggable={false} style={{ objectFit: fit, ...style, ...place(at, e) }} />;
}

/** A drawing or panel: it can be moved, resized, hidden, or replaced by a picture; its content comes from the project. */
export function Box({ id, at, style, children }: BoxProps) {
  const key = `${useContext(SlideKey)}/${id}`, v = useContext(DeckViewContext), e = v.edits[key];
  if (e?.hidden) return null;
  return <div className="at" data-e={key} data-kind="box" style={{ overflow: "hidden", ...style, ...place(at, e) }}>{e?.src ? <img className="fill" src={v.fileSrc(e.src)} alt="" draggable={false} /> : children}</div>;
}

export const ADDED_TEXT = "Teks baru";
export function SlideView({ slide, children }: { slide: string; children: ReactNode }) {
  const { edits } = useContext(DeckViewContext);
  return <SlideKey.Provider value={slide}>{children}{Object.entries(edits).filter(([k, e]) => e.kind && k.startsWith(`${slide}/add-`)).map(([k, e]) => {
    const id = k.slice(slide.length + 1);
    return e.kind === "text" ? <T key={k} id={id} at={[520, 380, 400]} text={ADDED_TEXT} style={{ fontSize: 24 }} /> : e.src ? <Pic key={k} id={id} at={[520, 255, 400, 300]} src="" /> : null;
  })}</SlideKey.Provider>;
}

/** Every named element of the slides, read from the slide definitions themselves so no second list can drift. */
export function elementsOf(slides: Array<{ key: string; title: string; body: ReactNode }>): Map<string, ElementInfo> {
  const out = new Map<string, ElementInfo>();
  for (const s of slides) {
    const walk = (n: ReactNode): void => Children.forEach(n, (c) => {
      if (!isValidElement<any>(c)) return;
      const kind = c.type === T ? "text" : c.type === Pic ? "pic" : c.type === Box ? "box" : null, p = c.props;
      if (!kind) return walk(p.children);
      const key = `${s.key}/${p.id}`;
      if (out.has(key)) throw new Error(`Two slide elements are named ${key}`);
      out.set(key, { slide: s.key, title: s.title, kind, name: kind === "text" ? p.text.split("\n")[0].replace(/\*\*/g, "").slice(0, 40) : p.name ?? "Gambar", text: p.text, live: p.live });
    });
    walk(s.body);
  }
  return out;
}
