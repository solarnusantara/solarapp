// Parapets, ladders and rails in the 3D view.
import * as THREE from "three";
import type { SavedLayout } from "../../engine/layoutStore";
import { onRoof } from "../../pv/slope";
import { runsOf } from "../ground";
import { mountingInputs, pointOn, railLayout, toPlan, type Rail } from "../mounting";
import { parapetMm } from "./building";
import { laddersOf, ladderOf } from "./ladder";
import { leanOf } from "../../pv/roofPlanes";
import { addParts, Bars, endClamp, farClamp, midClamp } from "./parts3d";

/** How thick the wall is drawn; only the height is data. */
const DRAWN_M = 0.12;

export function addParapets(scene: THREE.Scene, layout: SavedLayout | null, map: (p: { x: number; y: number }) => { x: number; z: number }, surfaceY: (x: number, z: number) => number, color: number) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 }), walls = new Bars();
  for (const seg of (layout?.segments ?? []) as any[]) {
    if (seg.visible === false || !Array.isArray(seg.parapets)) continue;
    seg.polygon.forEach((p: any, i: number) => {
      const h = parapetMm(seg, i) / 1000;
      if (!h) return;
      const a = map(p), b = map(seg.polygon[(i + 1) % seg.polygon.length]), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      walls.box(new THREE.Vector3(x, surfaceY(x, z) + h / 2, z), -Math.atan2(b.z - a.z, b.x - a.x), new THREE.Vector3(Math.hypot(b.x - a.x, b.z - a.z), h, DRAWN_M), material);
    });
  }
  walls.place(scene, { cast: true, receive: true });
}

type Map3 = (p: { x: number; y: number }) => { x: number; z: number };
/** Rails under the modules with their clamps, and the ladders against the wall. Clamps need the renderer. Cable trays are drawn with the rest of the roof equipment. */
export function addMountingParts(scene: THREE.Scene, layout: SavedLayout | null, map: Map3, /** Height of the roof; a segment may stand higher than its neighbours. */ surfaceY: (x: number, z: number, seg?: string) => number, color: number, renderer?: THREE.WebGLRenderer) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.4 }), bars = new Bars();
  const bar = (a: THREE.Vector3, b: THREE.Vector3, thick: number) => bars.bar(a, b, thick, thick, material);
  const mids: THREE.Matrix4[] = [], ends: THREE.Matrix4[] = [];
  /** Clamps where the mounting plan has them, upright on the roof. */
  const clamps = (r: Rail, a: THREE.Vector3, b: THREE.Vector3, seg: string) => {
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, d = 0.2, along = b.clone().sub(a).normalize();
    const up = new THREE.Vector3(surfaceY(x - d, z, seg) - surfaceY(x + d, z, seg), 2 * d, surfaceY(x, z - d, seg) - surfaceY(x, z + d, seg)).normalize(), side = up.clone().cross(along).normalize();
    up.copy(along).cross(side);
    const put = (list: THREE.Matrix4[], v: number, turn: 1 | -1) =>
      list.push(new THREE.Matrix4().makeBasis(side.clone().multiplyScalar(turn), up, along.clone().multiplyScalar(turn)).setPosition(a.clone().lerp(b, (v - r.s0) / (r.s1 - r.s0))));
    for (const v of r.mids) put(mids, v, 1);
    r.ends.forEach((v, i) => put(ends, v, i ? 1 : -1));
  };
  const at = (q: { x: number; z: number }, up: number, seg: string) => new THREE.Vector3(q.x, surfaceY(q.x, q.z, seg) + up, q.z);
  const inputs = mountingInputs(layout);
  for (const seg of (layout?.segments ?? []) as any[]) {
    if (seg.visible === false || !seg.panels?.length) continue;
    // On a frame the modules stand away from this rail line, so there is nothing for a clamp to hold.
    const flush = renderer && !leanOf(layout, seg);
    for (const r of railLayout(runsOf(false, onRoof(seg.panels.map((p: object) => ({ ...p, seg: seg.id })), seg)), inputs).rails) {
      const a = at(map(toPlan(r.roof, pointOn(r, r.s0), r.rot ?? 0)), 0.04, String(seg.id)), b = at(map(toPlan(r.roof, pointOn(r, r.s1), r.rot ?? 0)), 0.04, String(seg.id));
      bar(a, b, 0.05);
      if (flush && r.s1 > r.s0) clamps(r, a, b, String(seg.id));
    }
  }
  // Drawn width and overshoot only where the ladder has none entered; its height is where the roof is.
  const l = ladderOf(layout), half = (l.widthMm ?? 450) / 2000, over = (l.topMm ?? 1000) / 1000;
  for (const pin of laddersOf(layout)) {
    const q = map(pin), top = surfaceY(q.x, q.z) + over;
    for (const dx of [-half, half]) bar(new THREE.Vector3(q.x + dx, 0, q.z), new THREE.Vector3(q.x + dx, top, q.z), 0.05);
    for (let y = 0.3; y < top - over; y += 0.3) bar(new THREE.Vector3(q.x - half, y, q.z), new THREE.Vector3(q.x + half, y, q.z), 0.03);
  }
  bars.place(scene);
  if (renderer && ends.length) {
    const metal = new THREE.MeshStandardMaterial({ color: 0xd5dbe1, roughness: 0.4, metalness: 0.6 });
    if (mids.length) addParts(scene, renderer, midClamp(), farClamp(), metal, mids);
    addParts(scene, renderer, endClamp(), farClamp(), metal, ends);
  }
}
