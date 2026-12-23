// What a person changed by hand on the proposal slides. Everything else on a slide keeps following the project.
import { isNum } from "./format";

/** One changed element, under `deckEdits["<slide>/<element>"]` of the layout document. Unset keys keep the slide's own look. */
export interface DeckEdit {
  /** Set only on elements a person added. */ kind?: "text" | "pic";
  text?: string;
  /** The automatic text that `text` replaced. When the automatic text changes later, the edit is out of date. */ from?: string;
  /** File id in this project. */ src?: string;
  x?: number; y?: number; w?: number; h?: number;
  size?: number; color?: string; bold?: boolean; italic?: boolean; align?: "left" | "center" | "right" | "justify"; hidden?: boolean;
}
export type DeckEdits = Record<string, DeckEdit>;

/** An element as the slide defines it. `live` text is worked out from the project. */
export interface ElementInfo { slide: string; title: string; kind: "text" | "pic" | "box"; name: string; text?: string; live?: boolean }

const within = (v: unknown, lo: number, hi: number) => (isNum(v) ? Math.min(hi, Math.max(lo, Math.round(v * 10) / 10)) : undefined);
const flag = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const oneOf = <T extends string>(v: unknown, all: readonly T[]) => (all.includes(v as T) ? (v as T) : undefined);
const FILE = /^photo-[a-z0-9-]{8,64}$/, KEY = /^[a-z0-9-]+\/[a-z0-9-]+$/;

/** The stored value is shared and hand-made, so only known keys in a sane range reach the slide. */
export function cleanEdit(raw: any): DeckEdit {
  const all: DeckEdit = {
    kind: oneOf(raw?.kind, ["text", "pic"]), text: typeof raw?.text === "string" ? raw.text.slice(0, 4000) : undefined, from: typeof raw?.from === "string" ? raw.from : undefined,
    src: typeof raw?.src === "string" && FILE.test(raw.src) ? raw.src : undefined,
    x: within(raw?.x, -1400, 1430), y: within(raw?.y, -800, 800), w: within(raw?.w, 10, 2880), h: within(raw?.h, 10, 1620), size: within(raw?.size, 6, 200),
    color: typeof raw?.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : undefined,
    bold: flag(raw?.bold), italic: flag(raw?.italic), hidden: flag(raw?.hidden), align: oneOf(raw?.align, ["left", "center", "right", "justify"]),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}
export function editsOf(raw: unknown): DeckEdits {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([k]) => KEY.test(k)).map(([k, v]) => [k, cleanEdit(v)]).filter(([, v]) => Object.keys(v as object).length)) as DeckEdits;
}

/** Lays a change over an element; typing the automatic text back removes the text edit. Null when nothing is left to keep. */
export function mergeEdit(now: DeckEdit | undefined, change: DeckEdit, auto?: string): DeckEdit | null {
  const next = { ...now, ...change };
  if (change.text !== undefined && auto !== undefined) {
    if (change.text === auto) { delete next.text; delete next.from; } else next.from = auto;
  }
  const kept = cleanEdit(next);
  return Object.keys(kept).length ? kept : null;
}

/** Hand-typed text whose automatic text has changed since: the project moved on, the slide did not. */
export const staleEdits = (edits: DeckEdits, elements: Map<string, ElementInfo>): string[] =>
  Object.entries(edits).filter(([k, e]) => { const el = elements.get(k); return !e.hidden && !!el?.live && e.text !== undefined && e.from !== el.text; }).map(([k]) => k);

/** The part of another project's edits that is design. Text about that project (client, capacity, price) stays behind. */
export function designOnly(edits: DeckEdits, elements: Map<string, ElementInfo>): DeckEdits {
  const out: DeckEdits = {};
  for (const [k, e] of Object.entries(edits)) {
    const el = elements.get(k);
    if (!el && !e.kind) continue;
    const { text, from, ...look } = e, kept = el?.live ? look : e;
    if (Object.keys(kept).length) out[k] = kept;
  }
  return out;
}
