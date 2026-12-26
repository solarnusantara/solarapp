// Typing a letter on the drawing opens the command box, the way CAD takes commands. Letters that already
// pick a tool keep doing so; a second letter right after turns both into a command (R, then O: rotate).
const TAKEN = new Set(["p", "r", "k", "w", "m", "v", "h", "f"]);
const CHORD_MS = 600;
let last = { key: "", at: 0 };

/** The text the command box opens with, or null when the key is not for it. `idle` is the select tool. */
export function typedLetter(e: { key: string; repeat?: boolean; shiftKey?: boolean }, idle: boolean, now = Date.now()): string | null {
  const key = e.key.toLowerCase();
  if (!/^[a-z]$/.test(key) || e.repeat || e.shiftKey) { last = { key: "", at: 0 }; return null; }
  const before = now - last.at < CHORD_MS ? last.key : "";
  last = { key: TAKEN.has(key) && !before ? key : "", at: now };
  if (before) return before + key;
  return idle && !TAKEN.has(key) ? key : null;
}

/** Letters that take a number after them; a space there separates, it does not confirm yet. */
const OPTION: Record<string, RegExp> = { fillet: /^r$/i, insert: /^r$/i, chamfer: /^d$/i, circle: /^d$/i, pline: /^w$/i, lengthen: /^t$/i, array: /^[pj]( ?\d+)?$/i };
export const spaceJoins = (cmd: string, typed: string): boolean => !!OPTION[cmd]?.test(typed);
