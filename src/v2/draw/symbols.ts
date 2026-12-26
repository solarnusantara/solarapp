// A few generic symbols that are always there. Office and project blocks are saved in the layout document.
import type { Block, Obj, Pt } from "./model";

const line = (pts: Pt[], closed = false): Obj => ({ id: "", layer: "0", t: "line", pts, closed });
const p = (x: number, y: number): Pt => ({ x, y });
const box = (w: number, h: number) => line([p(-w / 2, -h / 2), p(w / 2, -h / 2), p(w / 2, h / 2), p(-w / 2, h / 2)], true);
const circle = (r: number): Obj => ({ id: "", layer: "0", t: "circle", c: p(0, 0), r });

export const SYMBOLS: Block[] = [
  { id: "sym-arah", name: "Panah arah", objects: [line([p(0, 400), p(0, -400)]), line([p(-160, -100), p(0, -400), p(160, -100)])] },
  { id: "sym-titik", name: "Tanda titik", objects: [circle(200), line([p(-300, 0), p(300, 0)]), line([p(0, -300), p(0, 300)])] },
  { id: "sym-inverter", name: "Inverter", objects: [box(600, 400), line([p(-300, 200), p(300, -200)])] },
  { id: "sym-panel", name: "Panel listrik", objects: [box(600, 400), line([p(-300, -200), p(300, 200)]), line([p(-300, 200), p(300, -200)])] },
  { id: "sym-isolator", name: "Saklar pemutus", objects: [line([p(-350, 0), p(-150, 0), p(150, -200)]), line([p(150, 0), p(350, 0)])] },
  { id: "sym-bumi", name: "Pembumian", objects: [line([p(0, -300), p(0, 0)]), line([p(-250, 0), p(250, 0)]), line([p(-160, 100), p(160, 100)]), line([p(-70, 200), p(70, 200)])] },
  { id: "sym-tangga", name: "Tangga akses", objects: [box(500, 1600), ...[-500, -200, 100, 400].map((y) => line([p(-250, y), p(250, y)]))] },
];
export const symbolOf = (id: string): Block | null => SYMBOLS.find((s) => s.id === id) ?? null;
