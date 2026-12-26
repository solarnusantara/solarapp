// One roof segment as a building part in 3D: a single slope that runs the way the segment faces.
// The energy is calculated with one tilt and one azimuth per segment, so a ridge here would show modules facing a way nobody calculated.
import * as THREE from "three";
import type { RoofPlane } from "./roofPlanes";

export interface Wing { id: string; cx: number; cz: number; w: number; h: number; pitch: number; /** Downhill, on the map: x to the right, z down. */ dx: number; dz: number; /** From the centre down to the eave, m, when the roof plane says where that is. */ reach?: number; /** Tilt of modules on frames above a level roof. */ lean?: number }
const RAD = Math.PI / 180;

/** `centre` is the map point, in mm, that becomes 0,0 in the model. `pitchDeg` replaces the tilt of the segment. */
export function wingOf(seg: any, centre: { x: number; y: number }, northDeg: number, pitchDeg?: number | null, plane?: RoofPlane): Wing {
  const xs = seg.polygon.map((p: any) => Number(p.x) || 0), ys = seg.polygon.map((p: any) => Number(p.y) || 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // Only a segment with a known plane has a sloping roof under it, unless somebody sets the pitch of the model by hand.
  const a = ((Number(seg.azimuth) || 0) + northDeg) * RAD, own = Math.max(0, Math.min(60, Number(seg.tilt) || 0)), tilt = pitchDeg || (plane ? own : 0);
  return {
    id: String(seg.id), cx: ((x0 + x1) / 2 - centre.x) / 1000, cz: ((y0 + y1) / 2 - centre.y) / 1000,
    w: Math.max(2, (x1 - x0) / 1000 + 1.2), h: Math.max(2, (y1 - y0) / 1000 + 1.2),
    pitch: Math.max(0, Math.min(60, tilt)) * RAD, dx: Math.sin(a), dz: -Math.cos(a),
    ...(!plane && !pitchDeg && own > 0 && { lean: own * RAD }),
    ...(plane && { reach: (((x0 + x1) / 2) * plane.ux + ((y0 + y1) / 2) * plane.uy - plane.eave) / 1000 }),
  };
}

/** Height of the roof above the top of the wall; zero at the eave, or at the lowest corner of a part with no plane. */
export function wingRise(w: Wing, x: number, z: number): number {
  const reach = w.reach ?? (Math.abs(w.dx) * w.w + Math.abs(w.dz) * w.h) / 2;
  const rise = Math.tan(w.pitch) * (reach - (x - w.cx) * w.dx - (z - w.cz) * w.dz);
  // A known plane runs on past its eave as an overhang: clamping there would tilt the drawn roof away from its modules.
  return w.reach === undefined ? Math.max(0, rise) : rise;
}

/** The turn that lays a flat module on this roof. */
export function wingTurn(w: Wing, q: THREE.Quaternion): THREE.Quaternion {
  return q.setFromAxisAngle(new THREE.Vector3(w.dz, 0, -w.dx), w.lean ?? w.pitch);
}

/** The wing a module belongs to; by place only when it does not say which segment it is in. */
export function wingFor(wings: Wing[], id: unknown, x: number, z: number): Wing | null {
  return wings.find((w) => w.id === String(id)) ?? wings.find((w) => Math.abs(x - w.cx) <= w.w / 2 + 0.5 && Math.abs(z - w.cz) <= w.h / 2 + 0.5) ?? wings[0] ?? null;
}

export function addWing(scene: THREE.Object3D, w: Wing, wallTop: number, mat: { wall: THREE.Material; roof: THREE.Material; side: THREE.Material }) {
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  };
  add(new THREE.BoxGeometry(w.w, wallTop, w.h), mat.wall, w.cx, wallTop / 2, w.cz);
  const roof = new THREE.PlaneGeometry(w.w + 0.4, w.h + 0.4, 1, 1);
  roof.rotateX(-Math.PI / 2);
  const p = roof.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, wingRise(w, w.cx + p.getX(i), w.cz + p.getZ(i)) + 0.03);
  roof.computeVertexNormals();
  add(roof, mat.roof, w.cx, wallTop, w.cz);
  // The wall between the box and the sloping roof, on all four sides.
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [w.cx + (i * w.w) / 2, w.cz + (j * w.h) / 2]);
  const v: number[] = [];
  c.forEach(([x, z], i) => {
    const [u, t] = c[(i + 1) % 4], a = wallTop + wingRise(w, x, z), b = wallTop + wingRise(w, u, t);
    v.push(x, wallTop, z, u, wallTop, t, u, b, t, x, wallTop, z, u, b, t, x, a, z);
  });
  const side = new THREE.BufferGeometry();
  side.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  side.computeVertexNormals();
  add(side, mat.side, 0, 0, 0);
}
