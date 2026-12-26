// Look closer at a drawing the CAD way: the wheel zooms where the pointer is, dragging moves the sheet.
import { useEffect, useRef, useState } from "react";

export type Frame = readonly [number, number, number, number];
/** `k` times as close, with the point under the pointer staying where it is. Never wider than the whole drawing. */
export function zoomAt(v: Frame, whole: Frame, at: { x: number; y: number }, k: number): Frame {
  const w = Math.min(whole[2], Math.max(whole[2] / 40, v[2] / k)), f = w / v[2];
  return w >= whole[2] ? whole : [at.x - (at.x - v[0]) * f, at.y - (at.y - v[1]) * f, w, v[3] * f];
}
export function useView(x: number, y: number, w: number, h: number) {
  const whole: Frame = [x, y, w, h], [own, setOwn] = useState<Frame | null>(null), ref = useRef<SVGSVGElement>(null), held = useRef<{ x: number; y: number; v: Frame; moved: boolean } | null>(null);
  const v = own ?? whole, now = useRef({ v, whole });
  now.current = { v, whole };
  useEffect(() => setOwn(null), [x, y, w, h]);
  useEffect(() => {
    const e = ref.current;
    if (!e) return;
    // React listens passively, which could not stop the panel from scrolling.
    const wheel = (ev: WheelEvent) => {
      const m = e.getScreenCTM();
      if (!m) return;
      ev.preventDefault();
      const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()), next = zoomAt(now.current.v, now.current.whole, p, Math.exp(-ev.deltaY / 400));
      setOwn(next === now.current.whole ? null : next);
    };
    e.addEventListener("wheel", wheel, { passive: false });
    return () => e.removeEventListener("wheel", wheel);
  }, []);
  return {
    closer: own !== null, reset: () => setOwn(null),
    props: {
      ref, viewBox: v.join(" "), style: own ? { cursor: "grab" } : undefined,
      onPointerDown: (e: React.PointerEvent) => { held.current = { x: e.clientX, y: e.clientY, v, moved: false }; },
      onPointerMove: (e: React.PointerEvent) => {
        const from = held.current, m = ref.current?.getScreenCTM();
        if (!from || !m || !own || !(e.buttons & 5)) return;
        const dx = e.clientX - from.x, dy = e.clientY - from.y;
        if (!from.moved && Math.hypot(dx, dy) < 4) return;
        if (!from.moved) { from.moved = true; ref.current!.setPointerCapture(e.pointerId); }
        setOwn([from.v[0] - dx / m.a, from.v[1] - dy / m.d, from.v[2], from.v[3]]);
      },
      // The click that ends a drag is not a choice.
      onClickCapture: (e: React.MouseEvent) => { if (held.current?.moved) e.stopPropagation(); held.current = null; },
      onDoubleClick: () => setOwn(null),
    },
  };
}
