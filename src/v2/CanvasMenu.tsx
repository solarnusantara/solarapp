import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** What was under the pointer when the menu was opened. */
export interface CanvasTarget {
  left: number; top: number; at: { x: number; y: number };
  keepout?: { kind: "walkway" | "obstacle"; id: string | number }; segment?: string; module?: number; corner?: number; edge?: { edge: number };
}

export function CanvasMenu({ at, items, onClose }: { at: CanvasTarget; items: Array<[string, () => void, string?] | null>; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState({ left: at.left, top: at.top });
  useLayoutEffect(() => {
    const el = ref.current, room = el?.parentElement;
    if (!el || !room) return;
    // Stays inside the canvas.
    setPos({ left: Math.max(4, Math.min(at.left, room.clientWidth - el.offsetWidth - 4)), top: Math.max(4, Math.min(at.top, room.clientHeight - el.offsetHeight - 4)) });
    el.querySelector("button")?.focus({ preventScroll: true });
  }, [at]);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = [...(ref.current?.querySelectorAll("button") ?? [])], i = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    };
    window.addEventListener("pointerdown", away, true); window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", key, true); };
  }, [onClose]);
  return (
    <div ref={ref} className="s2-ctx" role="menu" style={pos} onContextMenu={(e) => e.preventDefault()}>
      {items.map((x, i) => x ? <button type="button" role="menuitem" key={x[0]} onClick={() => { onClose(); x[1](); }}>{x[0]}{x[2] && <kbd>{x[2]}</kbd>}</button> : <hr key={i} />)}
    </div>
  );
}
