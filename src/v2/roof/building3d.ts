// Parapets as walls on their roof edges in the 3D view.
import * as THREE from "three";
import type { SavedLayout } from "../../engine/layoutStore";
import { parapetMm } from "./building";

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
