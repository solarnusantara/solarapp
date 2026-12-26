// A large made-up plant for tests.
/** Halls of 1600 modules each. */
export const plant = (mw: number): any => {
  const per = 1600, n = Math.ceil((mw * 1e6) / 620 / per); let id = 0;
  return { settings: { system: "Rooftop", areaWidth: 400000, areaHeight: 400000 }, segments: Array.from({ length: n }, (_, k) => { const x = (k % 6) * 60000, y = Math.floor(k / 6) * 110000; return { id: `s${k}`, name: `s${k}`, tilt: 10, azimuth: 0, moduleWatts: 620, moduleWidth: 1134, moduleHeight: 2382, visible: true, polygon: [{ x: x - 500, y: y - 500 }, { x: x + 46700, y: y - 500 }, { x: x + 46700, y: y + 96600 }, { x: x - 500, y: y + 96600 }], panels: Array.from({ length: per }, (_, i) => ({ id: ++id, x: x + (i % 40) * 1154, y: y + Math.floor(i / 40) * 2402, w: 1134, h: 2382 })) }; }) };
};
