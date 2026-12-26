// Commands typed by name, the way a CAD draughtsman works. Names are the CAD ones next to the words on the buttons.
import type { Pt } from "./draft";

export interface Command { label: string; /** What can be typed for it; the first is shown. */ names: string[]; /** Example of what follows the name, when it takes something. */ takes?: string; /** It also works with nothing after the name, by asking on the canvas. */ bare?: boolean; /** Returns why it cannot be done. */ run: (rest: string) => string | void }

export const splitCommand = (text: string): { name: string; rest: string } => { const m = /^\s*(\S*)\s*(.*?)\s*$/.exec(text)!; return { name: m[1].toLowerCase(), rest: m[2] }; };

/** Exact name first, then names that begin with it, then words in the label. */
export function findCommands(list: Command[], text: string): Command[] {
  const { name } = splitCommand(text), all = text.trim().toLowerCase();
  if (!all) return list;
  const rank = (c: Command) => (c.names.includes(name) ? 0 : c.names.some((n) => n.startsWith(name)) ? 1 : c.label.toLowerCase().split(/\s+/).some((w) => w.startsWith(name)) || c.label.toLowerCase().includes(all) ? 2 : 3);
  return list.map((c) => ({ c, r: rank(c) })).filter((x) => x.r < 3).sort((a, b) => a.r - b.r).map((x) => x.c);
}

const NUM = "-?\\d+(?:[.,]\\d+)?", value = (s: string) => Number(s.replace(",", "."));
/** A length in metres and an angle, "12,5<30": counter-clockwise from east, up is north on the sheet. */
export function polar(text: string): { length: number; deg: number } | null {
  const m = new RegExp(`^\\s*(\\d+(?:[.,]\\d+)?)\\s*<\\s*(${NUM})\\s*$`).exec(text), length = m ? Math.round(value(m[1]) * 1000) : 0;
  return m && length > 0 ? { length, deg: value(m[2]) } : null;
}
export const polarFrom = (from: Pt, p: { length: number; deg: number }): Pt => { const a = (p.deg * Math.PI) / 180; return { x: Math.round(from.x + p.length * Math.cos(a)), y: Math.round(from.y - p.length * Math.sin(a)) + 0 }; };

/** How far to move, "2,5 0" (right, up) or "2,5<90", in millimetres on the canvas, where y goes down. */
export function displacement(text: string): Pt | null {
  const p = polar(text);
  if (p) return polarFrom({ x: 0, y: 0 }, p);
  const m = new RegExp(`^\\s*(${NUM})(?:\\s+|\\s*;\\s*)(${NUM})\\s*$`).exec(text);
  return m ? { x: Math.round(value(m[1]) * 1000), y: Math.round(-value(m[2]) * 1000) || 0 } : null;
}
export const oneNumber = (text: string): number | null => (new RegExp(`^\\s*${NUM}\\s*$`).test(text) ? value(text.trim()) : null);
