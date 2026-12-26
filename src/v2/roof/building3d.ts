// Parapets, ladders and rails in the 3D view.
import * as THREE from "three";
import type { SavedLayout } from "../../engine/layoutStore";
import { onRoof } from "../../pv/slope";
import { runsOf } from "../ground";
import { mountingInputs, pointOn, railLayout, toPlan } from "../mounting";
import { parapetMm } from "./building";
import { laddersOf, ladderOf } from "./ladder";

/** How thick the wall is drawn; only the height is data. */
const DRAWN_M = 0.12;

export function addParapets(scene: THREE.Scene, layout: SavedLayout | null, map: (p: { x: number; y: number }) => { x: number; z: number }, surfaceY: (x: number, z: number) => number, color: number) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  for (const seg of (layout?.segments ?? []) as any[]) {
    if (seg.visible === false || !Array.isArray(seg.parapets)) continue;
    seg.polygon.forEach((p: any, i: number) => {
      const h = parapetMm(seg, i) / 1000;
      if (!h) return;
      const a = map(p), b = map(seg.polygon[(i + 1) % seg.polygon.length]), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z), h, DRAWN_M), material);
      wall.position.set(x, surfaceY(x, z) + h / 2, z);
      wall.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
      wall.castShadow = wall.receiveShadow = true;
      scene.add(wall);
    });
  }
}

type Map3 = (p: { x: number; y: number }) => { x: number; z: number };
/** Rails under the modules and the ladders against the wall. Cable trays are drawn with the rest of the roof equipment. */
export function addMountingParts(scene: THREE.Scene, layout: SavedLayout | null, map: Map3, surfaceY: (x: number, z: number) => number, color: number) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.4 });
  const bar = (a: THREE.Vector3, b: THREE.Vector3, thick: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thick, thick, a.distanceTo(b)), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.lookAt(b);
    scene.add(mesh);
  };
  const at = (q: { x: number; z: number }, up: number) => new THREE.Vector3(q.x, surfaceY(q.x, q.z) + up, q.z);
  const inputs = mountingInputs(layout);
  for (const seg of (layout?.segments ?? []) as any[]) {
    if (seg.visible === false || !seg.panels?.length) continue;
    for (const r of railLayout(runsOf(false, onRoof(seg.panels.map((p: object) => ({ ...p, seg: seg.id })), seg)), inputs).rails) bar(at(map(toPlan(r.roof, pointOn(r, r.s0), r.rot ?? 0)), 0.04), at(map(toPlan(r.roof, pointOn(r, r.s1), r.rot ?? 0)), 0.04), 0.05);
  }
  // Drawn width and overshoot only where the ladder has none entered; its height is where the roof is.
  const l = ladderOf(layout), half = (l.widthMm ?? 450) / 2000, over = (l.topMm ?? 1000) / 1000;
  for (const pin of laddersOf(layout)) {
    const q = map(pin), top = surfaceY(q.x, q.z) + over;
    for (const dx of [-half, half]) bar(new THREE.Vector3(q.x + dx, 0, q.z), new THREE.Vector3(q.x + dx, top, q.z), 0.05);
    for (let y = 0.3; y < top - over; y += 0.3) bar(new THREE.Vector3(q.x - half, y, q.z), new THREE.Vector3(q.x + half, y, q.z), 0.03);
  }
}
