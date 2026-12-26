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
  { id: "sym-modul", name: "Modul surya", objects: [box(600, 1000), line([p(-300, -500), p(0, -250), p(300, -500)])] },
  { id: "sym-gabung", name: "Kotak gabung string", objects: [box(600, 400), line([p(-450, -100), p(-300, -100)]), line([p(-450, 100), p(-300, 100)]), line([p(300, 0), p(450, 0)]), circle(60)] },
  { id: "sym-mcb", name: "Pemutus sirkuit", objects: [line([p(-350, 0), p(-150, 0), p(150, -200)]), line([p(150, 0), p(350, 0)]), line([p(90, -60), p(210, 60)]), line([p(90, 60), p(210, -60)])] },
  { id: "sym-sekring", name: "Sekring", objects: [box(400, 160), line([p(-350, 0), p(350, 0)])] },
  { id: "sym-arester", name: "Arester surja", objects: [box(300, 500), line([p(0, -400), p(0, -40)]), line([p(-80, -140), p(0, -40), p(80, -140)]), line([p(0, 250), p(0, 400)]), line([p(-120, 400), p(120, 400)])] },
  { id: "sym-meter", name: "Meter energi", objects: [box(500, 500), circle(160), line([p(0, 0), p(110, -110)])] },
  { id: "sym-trafo", name: "Trafo", objects: [{ ...circle(200), c: p(-130, 0) } as Obj, { ...circle(200), c: p(130, 0) } as Obj, line([p(-450, 0), p(-330, 0)]), line([p(330, 0), p(450, 0)])] },
  { id: "sym-baterai", name: "Baterai", objects: [line([p(-350, 0), p(-60, 0)]), line([p(-60, -220), p(-60, 220)]), line([p(60, -110), p(60, 110)]), line([p(60, 0), p(350, 0)])] },
  { id: "sym-genset", name: "Genset", objects: [circle(300), line([p(-170, 0), p(-120, -80), p(-70, -100), p(-20, -60), p(20, 60), p(70, 100), p(120, 80), p(170, 0)])] },
  { id: "sym-beban", name: "Beban", objects: [line([p(0, -350), p(0, -100)]), line([p(-250, -100), p(250, -100), p(0, 300)], true)] },
  { id: "sym-tangga", name: "Tangga akses", objects: [box(500, 1600), ...[-500, -200, 100, 400].map((y) => line([p(-250, y), p(250, y)]))] },
];
export const symbolOf = (id: string): Block | null => SYMBOLS.find((s) => s.id === id) ?? null;
