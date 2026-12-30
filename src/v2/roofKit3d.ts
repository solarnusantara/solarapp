import * as THREE from "three";
import type { SavedLayout } from "../engine/layoutStore";
import type { Pt } from "./draft";
import { Bars } from "./roof/parts3d";
import { ASSUMED, LINE_KINDS, roofKitOf, roofLinesOf } from "./roofKit";

const STEP_M = 1, POST_M = 0.5;
/** Safety line on its posts, washing pipe and cable tray, following the roof. Thin parts are drawn a little thicker, to be seen from afar. */
export function addRoofKit(scene: THREE.Scene, layout: SavedLayout, at: (p: Pt) => { x: number; z: number }, surface: (x: number, z: number) => number): void {
  const kit = roofKitOf(layout), trayW = (kit.trayMm ?? ASSUMED.trayMm) / 1000;
  const mat = Object.fromEntries(Object.entries(LINE_KINDS).map(([k, l]) => [k, new THREE.MeshStandardMaterial({ color: l.color, roughness: 0.6, metalness: 0.2 })])) as Record<keyof typeof LINE_KINDS, THREE.MeshStandardMaterial>;
  const up = (p: { x: number; z: number }, lift: number) => new THREE.Vector3(p.x, surface(p.x, p.z) + lift, p.z);
  const bars = new Bars(), round = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => bars.bar(a, b, r, r, m, "round");
  for (const l of roofLinesOf(layout)) for (let i = 1; i < l.points.length; i++) {
    const a = at(l.points[i - 1]), b = at(l.points[i]), len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.01) continue;
    const every = l.kind === "safety" ? kit.anchorM ?? ASSUMED.anchorM : STEP_M, n = Math.max(1, Math.ceil(len / every - 1e-9));
    const spots = Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n }));
    if (l.kind === "safety") for (const s of i > 1 ? spots.slice(1) : spots) round(up(s, 0), up(s, POST_M), 0.05, mat.safety);
    for (let k = 1; k < spots.length; k++) {
      if (l.kind === "safety") round(up(spots[k - 1], POST_M), up(spots[k], POST_M), 0.025, mat.safety);
      else if (l.kind === "pipe") round(up(spots[k - 1], 0.12), up(spots[k], 0.12), 0.05, mat.pipe);
      else bars.bar(up(spots[k - 1], 0.1), up(spots[k], 0.1), trayW, 0.1, mat.tray);
    }
  }
  bars.place(scene, { cast: true });
}
