// One roof segment as a building part in 3D: a single slope that runs the way the segment faces.
// The energy is calculated with one tilt and one azimuth per segment, so a ridge here would show modules facing a way nobody calculated.
import * as THREE from "three";
import type { RoofPlane } from "./roofPlanes";

export interface Wing { id: string; cx: number; cz: number; w: number; h: number; pitch: number; /** Downhill, on the map: x to the right, z down. */ dx: number; dz: number; /** Exact footprint polygon in 3D world meters (x, z) so rotated buildings never distort into axis-aligned boxes. */ polygon?: Array<{ x: number; z: number }>; /** From the centre down to the eave, m, when the roof plane says where that is. */ reach?: number; /** Tilt of modules on frames above a level roof. */ lean?: number }
const RAD = Math.PI / 180;

/** `centre` is the map point, in mm, that becomes 0,0 in the model. `pitchDeg` replaces the tilt of the segment.
 * `level`: the roof under this segment is flat or of unknown slope, so only its modules lean. */
export function wingOf(seg: any, centre: { x: number; y: number }, northDeg: number, pitchDeg?: number | null, plane?: RoofPlane, level = false): Wing {
  const xs = seg.polygon.map((p: any) => Number(p.x) || 0), ys = seg.polygon.map((p: any) => Number(p.y) || 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const a = ((Number(seg.azimuth) || 0) + northDeg) * RAD, own = Math.max(0, Math.min(60, Number(seg.tilt) || 0)), tilt = pitchDeg || (level ? 0 : own);
  const rawPoly: Array<{ x: number; z: number }> = Array.isArray(seg.polygon) && seg.polygon.length >= 3
    ? seg.polygon.map((p: any) => ({ x: ((Number(p.x) || 0) - centre.x) / 1000, z: ((Number(p.y) || 0) - centre.y) / 1000 }))
    : [];
  // Offset polygon slightly outward (0.25 m) so roof parapet encloses modules cleanly
  const pcx = rawPoly.length ? rawPoly.reduce((s, p) => s + p.x, 0) / rawPoly.length : 0;
  const pcz = rawPoly.length ? rawPoly.reduce((s, p) => s + p.z, 0) / rawPoly.length : 0;
  const polygon = rawPoly.map((p) => {
    const vx = p.x - pcx, vz = p.z - pcz, len = Math.hypot(vx, vz) || 1;
    return { x: p.x + (vx / len) * 0.25, z: p.z + (vz / len) * 0.25 };
  });
  return {
    id: String(seg.id), cx: ((x0 + x1) / 2 - centre.x) / 1000, cz: ((y0 + y1) / 2 - centre.y) / 1000,
    w: Math.max(2, (x1 - x0) / 1000 + 1.2), h: Math.max(2, (y1 - y0) / 1000 + 1.2),
    pitch: Math.max(0, Math.min(60, tilt)) * RAD, dx: Math.sin(a), dz: -Math.cos(a),
    ...(polygon.length >= 3 && { polygon }),
    ...(level && !pitchDeg && own > 0 && { lean: own * RAD }),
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
  // Exact polygon extrusion: eliminates axis-aligned bounding-box skew on rotated buildings!
  if (w.polygon && w.polygon.length >= 3) {
    const pts = w.polygon;
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    const roofGeo = new THREE.ShapeGeometry(shape);
    roofGeo.rotateX(-Math.PI / 2);
    const rp = roofGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const rx = rp.getX(i), rz = rp.getZ(i);
      rp.setY(i, wallTop + wingRise(w, rx, rz) + 0.03);
    }
    roofGeo.computeVertexNormals();
    add(roofGeo, mat.roof, 0, 0, 0);

    // Side walls from ground (y = 0) straight up to the exact sloping roof edge
    const wallVerts: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const aPt = pts[i], bPt = pts[(i + 1) % pts.length];
      const topA = wallTop + wingRise(w, aPt.x, aPt.z);
      const topB = wallTop + wingRise(w, bPt.x, bPt.z);
      wallVerts.push(
        aPt.x, 0, aPt.z,
        bPt.x, 0, bPt.z,
        bPt.x, topB, bPt.z,
        aPt.x, 0, aPt.z,
        bPt.x, topB, bPt.z,
        aPt.x, topA, aPt.z,
      );
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallVerts, 3));
    wallGeo.computeVertexNormals();
    // Ensure DoubleSide so winding order of user-drawn polygons never hides a wall
    const wallMatDouble = mat.wall.clone();
    wallMatDouble.side = THREE.DoubleSide;
    add(wallGeo, wallMatDouble, 0, 0, 0);
    return;
  }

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
