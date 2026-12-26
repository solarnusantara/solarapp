// Changes to the drawing set and to composed sheets, one entry per key, each of them undoable.
import { useEffect, useRef, useState } from "react";
import type { StudioData } from "./useStudioData";

/** `id` empty means the whole value, such as the order of the sheets. */
export type Write = [key: "sheetSet" | "ownSheets" | "ownItems" | "sheetOrder" | "paper", id: string, value: unknown];

export const apply = (writes: Write[]) => (doc: any) => writes.reduce((d, [key, id, value]) => {
  if (!id) return { ...d, [key]: value ?? (key === "paper" ? "A3" : []) };
  const all = { ...d[key] };
  if (value === undefined) delete all[id]; else all[id] = value;
  return { ...d, [key]: all };
}, doc);
/** What puts back what `writes` is about to change. */
export const inverse = (doc: any, writes: Write[]): Write[] => writes.map(([key, id]): Write => [key, id, id ? doc?.[key]?.[id] : doc?.[key]]).reverse();

export function useSetEdits({ layout, session }: StudioData) {
  const stack = useRef<Write[][]>([]), now = useRef<any>(layout), [count, setCount] = useState(0), [failed, setFailed] = useState(false);
  now.current = layout;
  const send = async (writes: Write[]) => { const ok = (await session?.patch(apply(writes))) ?? false; setFailed(!ok); return ok; };
  const change = (writes: Write[]) => {
    if (!session || !writes.length) return;
    stack.current = [...stack.current.slice(-49), inverse(now.current, writes)];
    now.current = apply(writes)(now.current ?? {});
    setCount(stack.current.length);
    void send(writes);
  };
  const undo = () => { const back = stack.current.pop(); if (!back) return; setCount(stack.current.length); now.current = apply(back)(now.current ?? {}); void send(back); };
  const latest = useRef(undo);
  latest.current = undo;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // A text field has an undo of its own.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !(e.target as HTMLElement).closest("input,textarea,select")) { e.preventDefault(); latest.current(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return { canWrite: !!session, change, undo, canUndo: count > 0, failed };
}
export type SetEdits = ReturnType<typeof useSetEdits>;
